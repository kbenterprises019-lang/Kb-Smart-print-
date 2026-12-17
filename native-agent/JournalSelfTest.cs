using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace KB.SmartPrint {
    internal static class JournalSelfTest {
        public static void Run() {
            string root = Path.Combine(Path.GetTempPath(), "kb-journal-test-" + Guid.NewGuid().ToString("N"));
            try {
                var journal = new SubmissionJournal(root);
                if (journal.HasSubmission("branch-a", "order-a", "doc-a")) throw new Exception("Unexpected reservation.");
                int wins = 0;
                Parallel.For(0, 16, i => {
                    try { new SubmissionJournal(root).Reserve("branch-a", "order-a", "doc-a"); Interlocked.Increment(ref wins); }
                    catch (IOException) { }
                });
                if (wins != 1) throw new Exception("Duplicate reservation race failed.");
                var reopened = new SubmissionJournal(root);
                if (!reopened.HasSubmission("branch-a", "order-a", "doc-a")) throw new Exception("Reservation not persistent.");
                if (reopened.HasSubmission("branch-b", "order-a", "doc-a") ||
                    reopened.HasSubmission("branch-a", "order-b", "doc-a") ||
                    reopened.HasSubmission("branch-a", "order-a", "doc-b")) throw new Exception("Identity isolation failed.");
                reopened.Reserve("branch-b", "order-a", "doc-a");
            } finally { Directory.Delete(root, true); }
        }
    }
}
