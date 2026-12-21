using System;
using System.Printing;

namespace KB.SmartPrint {
    internal static class SpoolerEvidenceSelfTest {
        private static SpoolerMonitor.JobSnapshot Job(int id, string name, PrintJobStatus status, int pages = 0, int total = 0) {
            return new SpoolerMonitor.JobSnapshot { Id = id, Name = name, Status = status, PagesPrinted = pages, TotalPages = total };
        }
        private static void Require(bool condition, string message) {
            if (!condition) throw new Exception(message);
        }
        public static void Run() {
            const string file = "kb-unique.pdf";
            var before = new[] { Job(1, file, PrintJobStatus.Printed) };
            var evidence = new SpoolerMonitor.SubmissionEvidence(before, file);
            evidence.Observe(before);
            evidence.Observe(new[] { Job(2, "different.pdf", PrintJobStatus.Printed) });
            Require(!evidence.Confirmed, "Old/unrelated job must not complete.");
            evidence.Observe(new[] { Job(3, file, PrintJobStatus.Printing, 2, 2) });
            Require(!evidence.Confirmed, "In-progress page count is not completion.");
            evidence.Observe(new SpoolerMonitor.JobSnapshot[0]);
            Require(!evidence.Confirmed, "A disappeared job is not completion.");
            evidence.Observe(new[] { Job(3, file, PrintJobStatus.None, 2, 2) });
            Require(evidence.Confirmed, "Explicit all-pages driver counter must complete.");
            evidence.Observe(new[] { Job(4, file, PrintJobStatus.Printed) });
            Require(evidence.Ambiguous && !evidence.Confirmed, "Multiple matching jobs must fail closed.");
            Require(!SpoolerMonitor.HasReportedCompletion(Job(5, file, PrintJobStatus.Error | PrintJobStatus.Printed, 2, 2)), "Error overrides completion.");
            Require(!SpoolerMonitor.HasReportedCompletion(Job(6, file, PrintJobStatus.None)), "Zero counters are not proof.");
            Require(SpoolerMonitor.HasReportedCompletion(Job(7, file, PrintJobStatus.Completed)), "Explicit completion event must be accepted.");
        }
    }
}
