using System;
using System.Threading;
using System.Threading.Tasks;

namespace KB.SmartPrint {
    internal static class BoundedProbeSelfTest {
        internal static void Run() {
            var probe = new BoundedProbe<string>();
            int calls = 0;
            var release = new TaskCompletionSource<bool>();
            var started = new TaskCompletionSource<bool>();
            Func<string> blocked = () => {
                Interlocked.Increment(ref calls);
                started.TrySetResult(true);
                release.Task.GetAwaiter().GetResult();
                return "old";
            };
            try {
                var first = probe.Read("old", blocked, "error", TimeSpan.FromMilliseconds(50));
                if (!started.Task.Wait(TimeSpan.FromSeconds(5))) throw new Exception("Printer probe did not start.");
                if (first.GetAwaiter().GetResult() != "error") throw new Exception("Blocked driver must report unavailable.");
                if (probe.Read("old", blocked, "error", TimeSpan.FromMilliseconds(50)).GetAwaiter().GetResult() != "error" || calls != 1)
                    throw new Exception("Blocked driver launched another probe.");
                if (probe.Read("new", () => "new", "error", TimeSpan.FromMilliseconds(50)).GetAwaiter().GetResult() != "error")
                    throw new Exception("Old printer observation leaked into new configuration.");
            } finally { release.TrySetResult(true); }
            var healthy = new BoundedProbe<string>();
            if (healthy.Read("ready", () => "online", "error", TimeSpan.FromSeconds(5)).GetAwaiter().GetResult() != "online")
                throw new Exception("Healthy printer status lost.");
        }
    }
}
