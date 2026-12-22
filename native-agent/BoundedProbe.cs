using System;
using System.Threading.Tasks;

namespace KB.SmartPrint {
    // A Windows printer driver may block indefinitely. Keep at most one outstanding
    // probe per device, report unavailable after a deadline, and never wait on
    // the UI thread. A late result for an old configuration is discarded.
    internal sealed class BoundedProbe<T> {
        private readonly object sync = new object();
        private string key;
        private Task<T> pending;
        public async Task<T> Read(string identity, Func<T> read, T unavailable, TimeSpan deadline) {
            Task<T> task;
            lock (sync) {
                if (pending != null && pending.IsCompleted && key != identity) {
                    if (pending.IsFaulted) { var ignored = pending.Exception; }
                    pending = null;
                }
                if (pending == null) {
                    key = identity;
                    pending = Task.Run(read);
                }
                if (key != identity) return unavailable;
                task = pending;
            }
            if (await Task.WhenAny(task, Task.Delay(deadline)).ConfigureAwait(false) != task) return unavailable;
            try { return await task.ConfigureAwait(false); }
            catch { return unavailable; }
            finally {
                lock (sync) {
                    if (Object.ReferenceEquals(pending, task)) pending = null;
                }
            }
        }
    }
}
