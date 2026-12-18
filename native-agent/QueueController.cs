using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace KB.SmartPrint {
    public sealed class QueueController {
        private readonly CloudClient cloud;
        private readonly string engine, canon, epson, workRoot;
        private readonly SubmissionJournal journal;
        private readonly string branchId;
        private readonly SemaphoreSlim gate = new SemaphoreSlim(1, 1);
        public QueueController(CloudClient cloud, string engine, string canon, string epson, string workRoot, string branchId) {
            this.cloud = cloud; this.engine = engine; this.canon = canon; this.epson = epson;
            this.workRoot = Path.GetFullPath(workRoot);
            if (String.IsNullOrWhiteSpace(branchId)) throw new ArgumentException("Branch required.");
            this.branchId = branchId;
            journal = new SubmissionJournal(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "KB Smart Print", "submission-journal"));
        }
        public async Task ProcessOnce() {
            if (!await gate.WaitAsync(0).ConfigureAwait(false)) return;
            string folder = null, orderId = null, token = null;
            bool submitted = false, reporting = false, authorized = false;
            CancellationTokenSource renewalStop = null;
            Task renewalTask = null;
            try {
                if (!ReleaseProtocol.ProductionBuild) return;
                if (!ReleaseProtocol.IsApproved(await cloud.ReleaseStatus().ConfigureAwait(false), branchId)) return;
                string verifiedEngine = PdfEngineProvisioner.VerifiedPath(PdfEngineProvisioner.Root);
                if (String.IsNullOrEmpty(verifiedEngine) || !String.Equals(Path.GetFullPath(engine), Path.GetFullPath(verifiedEngine), StringComparison.OrdinalIgnoreCase))
                    throw new IOException("Verified PDF engine required.");
                var claim = await cloud.Claim().ConfigureAwait(false);
                object raw;
                if (claim == null || !claim.TryGetValue("order", out raw) || raw == null) return;
                var order = (IDictionary<string, object>)raw;
                orderId = OrderPlan.Field(order, "id"); token = OrderPlan.Field(claim, "claimToken");
                if (String.IsNullOrEmpty(orderId) || String.IsNullOrEmpty(token) ||
                    OrderPlan.Field(order, "paymentStatus") != "VERIFIED" || OrderPlan.Field(order, "printStatus") != "PRINTING" || OrderPlan.Field(order, "branchId") != branchId)
                    throw new InvalidOperationException("Invalid authorized claim.");
                authorized = true;
                await cloud.Renew(orderId, token).ConfigureAwait(false);
                renewalStop = new CancellationTokenSource();
                var stop = renewalStop.Token;
                renewalTask = Task.Run(async () => {
                    while (!stop.IsCancellationRequested) {
                        await Task.Delay(TimeSpan.FromSeconds(45), stop).ConfigureAwait(false);
                        await cloud.Renew(orderId, token).ConfigureAwait(false);
                    }
                });
                folder = Path.Combine(workRoot, Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(folder);
                var docs = OrderPlan.Parse(order, branchId, canon, epson, PrintEngine.InstalledPrinters());
                foreach (var doc in docs) {
                    doc.File = Path.Combine(folder, Guid.NewGuid().ToString("N") + ".pdf");
                    doc.SourceFile = doc.Extension == ".pdf" ? null : Path.Combine(folder, Guid.NewGuid().ToString("N") + doc.Extension);
                }
                foreach (var doc in docs) if (journal.HasSubmission(branchId, orderId, doc.Id)) {
                    submitted = true;
                    throw new InvalidOperationException("Prior submission requires reconciliation.");
                }
                foreach (var doc in docs) {
                    await cloud.Download(orderId, doc.Id, token, doc.SourceFile ?? doc.File, doc.SizeBytes).ConfigureAwait(false);
                    if (doc.SourceFile != null && String.Equals(Path.GetExtension(doc.SourceFile), ".docx", StringComparison.OrdinalIgnoreCase))
                        WordPreparation.Prepare(doc.SourceFile, doc.File);
                    else if (doc.SourceFile != null)
                        ImagePreparation.Prepare(new string[] { doc.SourceFile }, doc.File, 1, doc.Paper, doc.Landscape);
                    PdfLayoutPreparation.Prepare(doc);
                }
                // Preflight all documents before any irreversible print submission.
                foreach (var doc in docs)
                    PrintEngine.ValidateSettings(engine, doc.File, doc.Printer, doc.Copies, doc.Paper,
                        doc.Color, doc.Landscape, doc.Duplex, doc.ShortEdge, doc.Range);
                foreach (var doc in docs) {
                    if (renewalTask.IsFaulted) await renewalTask.ConfigureAwait(false);
                    await cloud.Renew(orderId, token).ConfigureAwait(false);
                    if (renewalTask.IsFaulted) await renewalTask.ConfigureAwait(false);
                    if (!ReleaseProtocol.IsApproved(await cloud.ReleaseStatus().ConfigureAwait(false), branchId))
                        throw new IOException("Live printing authorization withdrawn.");
                    if (!String.Equals(PdfEngineProvisioner.VerifiedPath(PdfEngineProvisioner.Root), engine, StringComparison.OrdinalIgnoreCase))
                        throw new IOException("PDF engine no longer verified.");
                    var before = SpoolerMonitor.ReadJobs(doc.Printer);
                    submitted = true;
                    journal.Reserve(branchId, orderId, doc.Id);
                    var evidence = new SpoolerMonitor.SubmissionEvidence(before, doc.File);
                    var print = Task.Run(() => PrintEngine.SubmitPdf(engine, doc.File, doc.Printer, doc.Copies, doc.Paper,
                        doc.Color, doc.Landscape, doc.Duplex, doc.ShortEdge, doc.Range));
                    try {
                        // Short jobs can finish while the engine is still running.
                        // Always await its exit, even on monitor failure or uncertainty.
                        while (!print.IsCompleted) {
                            evidence.Observe(SpoolerMonitor.ReadJobs(doc.Printer));
                            await Task.WhenAny(print, Task.Delay(250)).ConfigureAwait(false);
                        }
                        await print.ConfigureAwait(false);
                        var deadline = DateTime.UtcNow.AddMinutes(10);
                        do {
                            evidence.Observe(SpoolerMonitor.ReadJobs(doc.Printer));
                            if (evidence.Ambiguous || evidence.Confirmed) break;
                            if (renewalTask.IsFaulted) await renewalTask.ConfigureAwait(false);
                            await Task.Delay(500).ConfigureAwait(false);
                        } while (DateTime.UtcNow < deadline);
                        if (!evidence.Confirmed || evidence.Ambiguous)
                            throw new IOException("Spooler completion not confirmed; reconciliation required.");
                    } finally {
                        // Prevent cleanup of a file still being read by the PDF engine.
                        await print.ConfigureAwait(false);
                    }
                }
                renewalStop.Cancel();
                try { await renewalTask.ConfigureAwait(false); } catch (OperationCanceledException) { }
                reporting = true;
                await cloud.Report(orderId, token, true, "Windows spooler explicitly reported completion for all matched jobs; physical output not independently verified.").ConfigureAwait(false);
            } catch (Exception) {
                if (renewalStop != null) renewalStop.Cancel();
                if (renewalTask != null) { try { await renewalTask.ConfigureAwait(false); } catch { } }
                if (authorized && !reporting && !String.IsNullOrEmpty(orderId) && !String.IsNullOrEmpty(token)) {
                    try { await cloud.Report(orderId, token, false, submitted ?
                        "Print outcome uncertain. Inspect printer before reprint." :
                        "Preflight or download failed before print submission.").ConfigureAwait(false); } catch { }
                }
                throw;
            } finally {
                if (folder != null) { try { Directory.Delete(folder, true); } catch { } }
                if (renewalStop != null) renewalStop.Dispose();
                gate.Release();
            }
        }
    }
}

