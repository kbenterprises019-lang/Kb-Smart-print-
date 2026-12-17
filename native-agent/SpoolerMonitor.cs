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
        // Only explicit positive spooler status is evidence of completion.
        // A disappearing job is ambiguous, and driver status is not proof of physical output.
        public static bool HasReportedCompletion(JobSnapshot job) {
            var bad = PrintJobStatus.Error | PrintJobStatus.Deleted | PrintJobStatus.Deleting |
                PrintJobStatus.Offline | PrintJobStatus.PaperOut | PrintJobStatus.UserIntervention;
            return (job.Status & bad) == 0 &&
                (job.Status & (PrintJobStatus.Printed | PrintJobStatus.Completed)) != 0;
        }
    }
}
