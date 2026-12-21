using System;
using System.Collections.Generic;
using System.Printing;

namespace KB.SmartPrint {
    public static class SpoolerMonitor {
        public sealed class JobSnapshot {
            public int Id;
            public string Name;
            public PrintJobStatus Status;
            public int PagesPrinted;
            public int TotalPages;
        }
        public static JobSnapshot[] ReadJobs(string printer) {
            var jobs = new List<JobSnapshot>();
            using (var server = new LocalPrintServer())
            using (var queue = server.GetPrintQueue(printer)) {
                queue.Refresh();
                foreach (var job in queue.GetPrintJobInfoCollection()) {
                    using (job) {
                        job.Refresh();
                        jobs.Add(new JobSnapshot {
                            Id = job.JobIdentifier, Name = job.Name, Status = job.JobStatus,
                            PagesPrinted = job.NumberOfPagesPrinted, TotalPages = job.NumberOfPages
                        });
                    }
                }
            }
            return jobs.ToArray();
        }
        public static string ReadPrinterStatus(string printer) {
            using (var server = new LocalPrintServer())
            using (var queue = server.GetPrintQueue(printer)) {
                queue.Refresh();
                if (queue.IsOffline || queue.IsNotAvailable) return "offline";
                if (queue.IsPaperJammed) return "paper_jam";
                if (queue.IsTonerLow || (queue.QueueStatus & PrintQueueStatus.NoToner) != 0) return "low_ink";
                if (queue.IsInError || queue.IsOutOfPaper || queue.IsDoorOpened || queue.IsPaused) return "error";
                if (queue.IsPrinting || queue.IsBusy) return "busy";
                return "online";
            }
        }
        // Correlate only a unique newly observed job with the randomized PDF filename.
        // Missing, disappearing or ambiguous jobs never imply success.
        public static JobSnapshot MatchNewJob(JobSnapshot[] before, JobSnapshot[] after, string pdfPath) {
            var previous = new HashSet<int>();
            foreach (var job in before) previous.Add(job.Id);
            string expected = System.IO.Path.GetFileName(pdfPath);
            string stem = System.IO.Path.GetFileNameWithoutExtension(pdfPath);
            JobSnapshot match = null;
            foreach (var job in after) {
                if (previous.Contains(job.Id) || String.IsNullOrEmpty(job.Name)) continue;
                string name = System.IO.Path.GetFileName(job.Name);
                if (!String.Equals(name, expected, StringComparison.OrdinalIgnoreCase) &&
                    !String.Equals(name, stem, StringComparison.OrdinalIgnoreCase)) continue;
                if (match != null) return null;
                match = job;
            }
            return match;
        }
        // Accumulate evidence while the PDF engine is still submitting. A second
        // matching job is permanently ambiguous, including when observed later.
        internal sealed class SubmissionEvidence {
            private readonly HashSet<int> previous = new HashSet<int>();
            private readonly HashSet<int> observed = new HashSet<int>();
            private readonly string filename, stem;
            private bool completed;
            public SubmissionEvidence(JobSnapshot[] before, string path) {
                foreach (var item in before) previous.Add(item.Id);
                filename = System.IO.Path.GetFileName(path);
                stem = System.IO.Path.GetFileNameWithoutExtension(path);
            }
            public void Observe(JobSnapshot[] after) {
                foreach (var job in after) {
                    if (previous.Contains(job.Id) || String.IsNullOrWhiteSpace(job.Name)) continue;
                    string name = System.IO.Path.GetFileName(job.Name);
                    if (!String.Equals(name, filename, StringComparison.OrdinalIgnoreCase) &&
                        !String.Equals(name, stem, StringComparison.OrdinalIgnoreCase)) continue;
                    observed.Add(job.Id);
                    completed = HasReportedCompletion(job);
                }
            }
            public bool Ambiguous { get { return observed.Count > 1; } }
            public bool Confirmed { get { return observed.Count == 1 && completed; } }
        }
        // Accept explicit positive Windows evidence: terminal job flags or a stopped
        // job whose driver explicitly reports every page printed. Never infer success
        // from a missing job, successful process exit, or zero-page counter.
        public static bool HasReportedCompletion(JobSnapshot job) {
            var bad = PrintJobStatus.Error | PrintJobStatus.Deleted | PrintJobStatus.Deleting |
                PrintJobStatus.Offline | PrintJobStatus.PaperOut | PrintJobStatus.UserIntervention;
            if ((job.Status & bad) != 0) return false;
            if ((job.Status & (PrintJobStatus.Printed | PrintJobStatus.Completed)) != 0) return true;
            var active = PrintJobStatus.Printing | PrintJobStatus.Spooling | PrintJobStatus.Paused;
            return (job.Status & active) == 0 && job.TotalPages > 0 && job.PagesPrinted >= job.TotalPages;
        }
    }
}
