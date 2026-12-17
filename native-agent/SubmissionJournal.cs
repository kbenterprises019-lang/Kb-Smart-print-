using System;
using System.IO;
using System.Text;
using System.Security.Cryptography;

namespace KB.SmartPrint {
    public sealed class SubmissionJournal {
        private readonly string root;
        public SubmissionJournal(string root) {
            this.root = Path.GetFullPath(root);
            Directory.CreateDirectory(this.root);
        }
        private string Entry(string branch, string order, string document) {
            if (String.IsNullOrWhiteSpace(branch) || String.IsNullOrWhiteSpace(order) ||
                String.IsNullOrWhiteSpace(document)) throw new ArgumentException("Missing print identity.");
            using (var sha = SHA256.Create()) {
                var identity = branch.Length + ":" + branch + order.Length + ":" + order + document.Length + ":" + document;
                return Path.Combine(root, BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(identity))).Replace("-", "") + ".pending");
            }
        }
        // Must be called before any irreversible spool submission.
        // Existing entries intentionally block retries even after restart.
        public void Reserve(string branch, string order, string document) {
            string path = Entry(branch, order, document);
            using (var file = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None, 4096, FileOptions.WriteThrough)) {
                byte[] data = Encoding.UTF8.GetBytes(DateTime.UtcNow.ToString("o"));
                file.Write(data, 0, data.Length);
                file.Flush(true);
            }
        }
        public bool HasSubmission(string branch, string order, string document) {
            return File.Exists(Entry(branch, order, document));
        }
        // Do not automatically delete records. A separately authorized reprint
        // requires its own immutable print identity and reconciliation.
    }
}
