using System;
using System.Windows.Forms;
using System.Threading;

namespace KB.SmartPrint {
    internal static class Program {
        [STAThread]
        private static void Main(string[] args) {
            if (args.Length == 1 && (args[0] == "--test-journal" || args[0] == "--self-check")) {
                try { if (args[0] == "--self-check") PcReadinessSelfTest.Run(); else JournalSelfTest.Run(); }
                catch { Environment.ExitCode = 1; }
                return;
            }
            if (args.Length > 0 && args[0] == "--convert-docx") {
                if (args.Length != 3) { Environment.ExitCode = 2; return; }
                try { WordConverter.ConvertToPdf(args[1], args[2]); }
                catch { Environment.ExitCode = 1; }
                return;
            }
            bool acquired;
            using (Mutex mutex = StartupRegistration.AcquireInstanceLock(out acquired)) {
                if (!acquired) return;
                try {
                    Application.EnableVisualStyles();
                    Application.SetCompatibleTextRenderingDefault(false);
                    var form = new AgentForm();
                    if (Array.IndexOf(args, "--background") >= 0) {
                        form.ShowInTaskbar = false;
                        form.Shown += (sender, e) => { form.Hide(); form.ShowInTaskbar = true; };
                    }
                    Application.Run(form);
                } finally { mutex.ReleaseMutex(); }
            }
        }
    }
}

