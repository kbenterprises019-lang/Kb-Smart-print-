using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics.Eventing.Reader;
using System.Globalization;
using System.Printing;
using System.Text.RegularExpressions;
using System.Xml;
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
        // The queue can remove fast completed jobs before the next poll. Read the
        // existing Windows completion log (when available) without changing logging
        // settings, retaining spool files, or accepting a mere process exit as proof.
        private static SpoolerMonitor.JobSnapshot[] ReadCompletedEvents(string printer, string file, DateTime since) {
            var result = new List<SpoolerMonitor.JobSnapshot>();
            string expected = Path.GetFileName(file);
            string stem = Path.GetFileNameWithoutExtension(file);
            try {
                string time = since.ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffffffZ", CultureInfo.InvariantCulture);
                var query = new EventLogQuery("Microsoft-Windows-PrintService/Operational", PathType.LogName,
                    "*[System[(EventID=307) and TimeCreated[@SystemTime >= '" + time + "']]]") { ReverseDirection = true };
                using (var reader = new EventLogReader(query)) {
                    // Never scan the user's unrelated historical documents.
                    for (int count = 0; count < 256; count++) {
                        using (var record = reader.ReadEvent()) {
                            if (record == null) break;
                            if (!record.TimeCreated.HasValue || record.TimeCreated.Value.ToUniversalTime() < since) continue;
                            var xml = new XmlDocument { XmlResolver = null };
                            xml.LoadXml(record.ToXml());
                            var payload = xml.SelectSingleNode("/*[local-name()='Event']/*[local-name()='UserData']/*[local-name()='DocumentPrinted']");
                            if (payload == null) continue;
                            var idNode = payload.SelectSingleNode("*[local-name()='Param1']");
                            var nameNode = payload.SelectSingleNode("*[local-name()='Param2']");
                            var printerNode = payload.SelectSingleNode("*[local-name()='Param5']");
                            int id;
                            if (idNode == null || nameNode == null || printerNode == null ||
                                !Int32.TryParse(idNode.InnerText, NumberStyles.None, CultureInfo.InvariantCulture, out id) || id <= 0 ||
                                !String.Equals(printerNode.InnerText, printer, StringComparison.OrdinalIgnoreCase)) continue;
                            string name = nameNode.InnerText;
                            if (!String.Equals(name, expected, StringComparison.OrdinalIgnoreCase) &&
                                !String.Equals(name, stem, StringComparison.OrdinalIgnoreCase) &&
                                !String.Equals(name, file, StringComparison.OrdinalIgnoreCase)) continue;
                            result.Add(new SpoolerMonitor.JobSnapshot {
                                Id = id, Name = expected, Status = PrintJobStatus.Printed
                            });
                        }
                    }
                }
            } catch (EventLogException) { /* Disabled or unavailable channel: queue evidence still required. */ }
              catch (UnauthorizedAccessException) { /* No elevation or permission changes. */ }
              catch (System.Security.SecurityException) { /* No elevation or permission changes. */ }
              catch (XmlException) { /* Unreadable completion event: fail closed. */ }
            return result.ToArray();
        }
        public async Task ProcessOnce() {
            if (!await gate.WaitAsync(0).ConfigureAwait(false)) return;
            string folder = null, orderId = null, token = null;
            bool submitted = false, reporting = false, authorized = false;
            string phase = "claim and preflight";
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
                    phase = "prior submission recorded";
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
                    phase = "read Windows queue before submission";
                    var before = SpoolerMonitor.ReadJobs(doc.Printer);
                    phase = "reserve duplicate-print journal";
                    submitted = true;
                    journal.Reserve(branchId, orderId, doc.Id);
                    DateTime submissionStart = DateTime.UtcNow;
                    phase = "PDF engine submission";
                    var evidence = new SpoolerMonitor.SubmissionEvidence(before, doc.File);
                    var print = Task.Run(() => PrintEngine.SubmitPdf(engine, doc.File, doc.Printer, doc.Copies, doc.Paper,
                        doc.Color, doc.Landscape, doc.Duplex, doc.ShortEdge, doc.Range));
                    try {
                        // Short jobs can finish while the engine is still running.
                        // Always await its exit, even on monitor failure or uncertainty.
                        while (!print.IsCompleted) {
                            try { evidence.Observe(SpoolerMonitor.ReadJobs(doc.Printer)); }
                            catch (PrintSystemException) { /* Recheck; absence of queue evidence is not success. */ }
                            catch (UnauthorizedAccessException) { /* Existing completion log may still be readable. */ }
                            await Task.WhenAny(print, Task.Delay(250)).ConfigureAwait(false);
                        }
                        await print.ConfigureAwait(false);
                        phase = "Windows queue completion monitoring";
                        var deadline = DateTime.UtcNow.AddMinutes(10);
                        var nextEventRead = DateTime.MinValue;
                        do {
                            try { evidence.Observe(SpoolerMonitor.ReadJobs(doc.Printer)); }
                            catch (PrintSystemException) { /* Recheck; absence of queue evidence is not success. */ }
                            catch (UnauthorizedAccessException) { /* Existing completion log may still be readable. */ }
                            if (DateTime.UtcNow >= nextEventRead || evidence.Confirmed) {
                                evidence.Observe(ReadCompletedEvents(doc.Printer, doc.File, submissionStart));
                                nextEventRead = DateTime.UtcNow.AddSeconds(2);
                            }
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
                await cloud.Report(orderId, token, true, "Windows queue or PrintService completion record confirmed all matched jobs; physical output not independently verified.").ConfigureAwait(false);
            } catch (Exception ex) {
                if (renewalStop != null) renewalStop.Cancel();
                if (renewalTask != null) { try { await renewalTask.ConfigureAwait(false); } catch { } }
                if (authorized && !reporting && !String.IsNullOrEmpty(orderId) && !String.IsNullOrEmpty(token)) {
                    // Report bounded, non-sensitive diagnostics without document names, paths,
                    // activation secrets, or raw untrusted exception messages.
                    var code = Regex.Match(ex.Message ?? "", @"^PDF engine returned (-?[0-9]+);");
                    string detail = " Stage: " + phase + (code.Success ? "; PDF engine exit " + code.Groups[1].Value : "") + ".";
                    try { await cloud.Report(orderId, token, false, (submitted ?
                        "Print outcome uncertain. Inspect printer before reprint." :
                        "Preflight or download failed before print submission.") + detail).ConfigureAwait(false); } catch { }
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

