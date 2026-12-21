using System;
using System.Threading;
using System.Threading.Tasks;

namespace KB.SmartPrint {
    internal sealed class AgentWorkGate {
        private int running;
        public bool IsRunning { get { return Volatile.Read(ref running) != 0; } }
        public async Task<bool> TryRun(Func<Task> work) {
            if (Interlocked.CompareExchange(ref running, 1, 0) != 0) return false;
            try { await work(); return true; }
            finally { Volatile.Write(ref running, 0); }
        }
    }

    internal static class AgentWorkGateSelfTest {
        public static void Run() {
            var print = new AgentWorkGate();
            var heartbeat = new AgentWorkGate();
            var blocked = new TaskCompletionSource<bool>();
            var job = print.TryRun(() => blocked.Task);
            if (!print.IsRunning || job.IsCompleted) throw new Exception("Print fixture not active.");
            for (int n=0; n<5; n++) {
                if (!heartbeat.TryRun(() => Task.CompletedTask).GetAwaiter().GetResult())
                    throw new Exception("Heartbeat wrongly blocked by active print.");
                if (print.TryRun(() => Task.CompletedTask).GetAwaiter().GetResult())
                    throw new Exception("Second print claim allowed concurrently.");
            }
            blocked.SetResult(true);
            if (!job.GetAwaiter().GetResult() || print.IsRunning) throw new Exception("Print gate not released.");
            if (!print.TryRun(() => Task.CompletedTask).GetAwaiter().GetResult())
                throw new Exception("Subsequent queued order blocked.");
        }
    }
}
