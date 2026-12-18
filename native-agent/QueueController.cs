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
        private static string Field(IDictionary<string, object> data, string key) {
            object value; return data.TryGetValue(key, out value) ? Convert.ToString(value) : "";
        }
        private sealed class Document {
            public string Id, File, Printer, Paper, Range, SourceFile;
            public int Slots;
            public int Copies;
            public bool Color, Landscape, Duplex, ShortEdge;
        }
        public async Task ProcessOnce() {
            if (!await gate.WaitAsync(0).ConfigureAwait(false)) return;
            string folder = null, orderId = null, token = null;
            bool submitted = false, reporting = false;
            CancellationTokenSource renewalStop = null;
            Task renewalTask = null;
            try {
                if (!File.Exists(engine)) throw new IOException("PDF engine missing.");
                var claim = await cloud.Claim().ConfigureAwait(false);
                object raw;
                if (claim == null || !claim.TryGetValue("order", out raw) || raw == null) return;
                var order = (IDictionary<string, object>)raw;
                orderId = Field(order, "id"); token = Field(claim, "claimToken");
                if (String.IsNullOrEmpty(orderId) || String.IsNullOrEmpty(token) ||
                    Field(order, "paymentStatus") != "VERIFIED" || Field(order, "printStatus") != "PRINTING")
                    throw new InvalidOperationException("Invalid authorized claim.");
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
                var docs = new List<Document>();
                var installed = new HashSet<string>(PrintEngine.InstalledPrinters(), StringComparer.OrdinalIgnoreCase);
                foreach (IDictionary<string, object> doc in (IEnumerable)order["documents"]) {
                    var settings = (IDictionary<string, object>)doc["settings"];
                    var route = Field(doc, "routedPrinterId");
                    var printer = route == "canon-ir-6575" ? canon : route == "epson-l3110" ? epson : "";
                    if (!installed.Contains(printer)) throw new InvalidOperationException("Assigned printer unavailable.");
                    string ext = Path.GetExtension(Field(doc, "originalName")).ToLowerInvariant();
                    bool image = ext == ".jpg" || ext == ".jpeg" || ext == ".png";
                    bool word = ext == ".docx";
                    if (ext != ".pdf" && !image && !word)
                        throw new InvalidOperationException("Document conversion required before printing.");
                    int slots = Convert.ToInt32(settings["pagesPerSheet"]);
                    if (slots != 1)
                        throw new InvalidOperationException("Multi-up grouping requires validated order layout integration.");
                    var item = new Document {
                        Id = Field(doc, "id"), File = Path.Combine(folder, Guid.NewGuid().ToString("N") + ".pdf"),
                        SourceFile = (image || word) ? Path.Combine(folder, Guid.NewGuid().ToString("N") + ext) : null,
                        Slots = slots, Printer = printer, Paper = Field(settings, "paperSize"), Range = Field(settings, "pageRange").Trim(),
                        Copies = Convert.ToInt32(settings["copies"]), Color = Field(settings, "colorMode") != "bw",
                        Landscape = Field(doc, "resolvedOrientation") == "landscape", Duplex = Field(settings, "sides") == "double",
                        ShortEdge = Field(doc, "resolvedDuplexEdge") == "short-edge"
                    };
                    if (String.Equals(item.Range, "all", StringComparison.OrdinalIgnoreCase)) item.Range = "";
                    else item.Range = System.Text.RegularExpressions.Regex.Replace(item.Range, @"\s+", "");
                    if (Field(settings, "colorMode") != "bw" && Field(settings, "colorMode") != "color")
                        throw new InvalidOperationException("Unknown color mode.");
                    if (Field(settings, "sides") != "single" && Field(settings, "sides") != "double")
                        throw new InvalidOperationException("Unknown duplex mode.");
                    if (Field(doc, "resolvedOrientation") != "portrait" && Field(doc, "resolvedOrientation") != "landscape")
                        throw new InvalidOperationException("Unknown orientation.");
                    if (item.Duplex && Field(doc, "resolvedDuplexEdge") != "short-edge" && Field(doc, "resolvedDuplexEdge") != "long-edge")
                        throw new InvalidOperationException("Unknown duplex edge.");
                    docs.Add(item);
                }
                if (docs.Count == 0) throw new InvalidOperationException("Empty order.");
                if (Field(order, "branchId") != branchId) throw new InvalidOperationException("Wrong branch claim.");
                foreach (var doc in docs) if (journal.HasSubmission(branchId, orderId, doc.Id)) {
                    submitted = true;
                    throw new InvalidOperationException("Prior submission requires reconciliation.");
                }
                foreach (var doc in docs) {
                    await cloud.Download(orderId, doc.Id, token, doc.SourceFile ?? doc.File).ConfigureAwait(false);
                    if (doc.SourceFile != null && String.Equals(Path.GetExtension(doc.SourceFile), ".docx", StringComparison.OrdinalIgnoreCase))
                        WordPreparation.Prepare(doc.SourceFile, doc.File);
                    else if (doc.SourceFile != null)
                        ImagePreparation.Prepare(new string[] { doc.SourceFile }, doc.File, doc.Slots, doc.Paper, doc.Landscape);
                }
                // Preflight all documents before any irreversible print submission.
                foreach (var doc in docs)
                    PrintEngine.ValidateSettings(engine, doc.File, doc.Printer, doc.Copies, doc.Paper,
                        doc.Color, doc.Landscape, doc.Duplex, doc.ShortEdge, doc.Range);
                foreach (var doc in docs) {
                    if (renewalTask.IsFaulted) await renewalTask.ConfigureAwait(false);
                    await cloud.Renew(orderId, token).ConfigureAwait(false);
                    if (renewalTask.IsFaulted) await renewalTask.ConfigureAwait(false);
                    var before = SpoolerMonitor.ReadJobs(doc.Printer);
                    submitted = true;
                    journal.Reserve(branchId, orderId, doc.Id);
                    PrintEngine.SubmitPdf(engine, doc.File, doc.Printer, doc.Copies, doc.Paper,
                        doc.Color, doc.Landscape, doc.Duplex, doc.ShortEdge, doc.Range);
                    var deadline = DateTime.UtcNow.AddSeconds(30);
                    bool confirmed = false;
                    int? matchedId = null;
                    while (DateTime.UtcNow < deadline) {
                        var match = SpoolerMonitor.MatchNewJob(before, SpoolerMonitor.ReadJobs(doc.Printer), doc.File);
                        if (match != null) {
                            if (matchedId.HasValue && matchedId.Value != match.Id) break;
                            matchedId = match.Id;
                            if (SpoolerMonitor.HasReportedCompletion(match)) { confirmed = true; break; }
                        }
                        await Task.Delay(500).ConfigureAwait(false);
                    }
                    if (!confirmed) throw new IOException("Spooler completion not confirmed; reconciliation required.");
                }
                renewalStop.Cancel();
                try { await renewalTask.ConfigureAwait(false); } catch (OperationCanceledException) { }
                reporting = true;
                await cloud.Report(orderId, token, true, "Windows spooler explicitly reported completion for all matched jobs; physical output not independently verified.").ConfigureAwait(false);
            } catch (Exception) {
                if (renewalStop != null) renewalStop.Cancel();
                if (renewalTask != null) { try { await renewalTask.ConfigureAwait(false); } catch { } }
                if (!reporting && !String.IsNullOrEmpty(orderId) && !String.IsNullOrEmpty(token)) {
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

