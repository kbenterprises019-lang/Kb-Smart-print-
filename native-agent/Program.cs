using System;
using System.Windows.Forms;
using System.Threading;

namespace KB.SmartPrint {
    internal static class Program {
        [STAThread]
        private static void Main(string[] args) {
            bool acquired;
            using (Mutex mutex = StartupRegistration.AcquireInstanceLock(out acquired)) {
                if (!acquired) return;
                try {
                    Application.EnableVisualStyles();
                    Application.SetCompatibleTextRenderingDefault(false);
                    Application.Run(new AgentForm());
                } finally { mutex.ReleaseMutex(); }
            }
        }
    }
}
