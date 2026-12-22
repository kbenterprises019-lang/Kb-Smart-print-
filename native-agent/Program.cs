using System;
using System.Windows.Forms;
using System.Threading;

namespace KB.SmartPrint {
    internal static class Program {
        [STAThread]
        private static void Main(string[] args) {
#if !KB_TRUST_FIXTURE
            if (args.Length == 1 && (args[0] == "--register-background" || args[0] == "--unregister-background" || args[0] == "--background-registration-check")) {
                if (!ReleaseProtocol.ProductionBuild) { Environment.ExitCode = 1; return; }
                try {
                    string executable = System.Reflection.Assembly.GetExecutingAssembly().Location;
                    if (args[0] == "--background-registration-check") BackgroundRegistration.SelfCheck(executable);
                    else if (args[0] == "--register-background") BackgroundRegistration.InstallAndStart(executable);
                    else BackgroundRegistration.Uninstall();
                } catch { Environment.ExitCode = 1; }
                return;
            }
#endif
            if (args.Length == 1 && args[0] == "--release-check") {
                Environment.ExitCode = !ReleaseProtocol.IsProductionBinary ? 2 : (ReleaseProtocol.ProductionBuild ? 0 : 1);
                return;
            }
            if (args.Length == 1 && (args[0] == "--test-journal" || args[0] == "--self-check")) {
                try { if (args[0] == "--self-check") PcReadinessSelfTest.Run(); else JournalSelfTest.Run(); }
                catch { Environment.ExitCode = 1; }
                return;
            }
            if (args.Length == 2 && args[0] == "--provision-engine") {
                try {
                    var path = PdfEngineProvisioner.EnsureAsync(args[1]).GetAwaiter().GetResult();
                    if (String.IsNullOrEmpty(path)) Environment.ExitCode = 1;
                } catch { Environment.ExitCode = 1; }
                return;
            }
            if (args.Length > 0 && args[0] == "--prepare-pdf") {
                if (args.Length != 9 || (args[8] != "landscape" && args[8] != "portrait")) { Environment.ExitCode = 2; return; }
                try {
                    PdfLayoutPreparation.Run(args[1], args[2], Int32.Parse(args[3]), Int32.Parse(args[4]),
                        Int32.Parse(args[5]), args[6], args[7], args[8] == "landscape");
                } catch { Environment.ExitCode = 1; }
                return;
            }
            if (args.Length > 0 && args[0] == "--convert-docx") {
                if (args.Length != 3) { Environment.ExitCode = 2; return; }
                try { WordConverter.ConvertToPdf(args[1], args[2]); }
                catch { Environment.ExitCode = 1; }
                return;
            }
#if KB_TRUST_FIXTURE
            // Allow local PDF helper/self-check commands above; never open the GUI/cloud queue.
            Environment.ExitCode = 3;
            return;
#else
            bool background = Array.IndexOf(args, "--background") >= 0;
            if (ReleaseProtocol.IsProductionBinary && !ReleaseProtocol.ProductionBuild) {
                if (!background) MessageBox.Show("KB Smart Print cannot start because its approved publisher signature is invalid or unavailable. No orders were claimed.",
                    "KB Smart Print", MessageBoxButtons.OK, MessageBoxIcon.Error);
                Environment.ExitCode = 1;
                return;
            }
            bool acquired;
            using (Mutex mutex = StartupRegistration.AcquireInstanceLock(out acquired)) {
                if (!acquired) return;
                try {
                    Application.EnableVisualStyles();
                    Application.SetCompatibleTextRenderingDefault(false);
                    var form = new AgentForm();
                    if (background) {
                        // Start in the tray without a taskbar button, visible window, or startup dialog.
                        form.ShowInTaskbar = false;
                        form.Opacity = 0;
                        form.Shown += (sender, e) => {
                            form.Hide();
                            form.Opacity = 1;
                            form.ShowInTaskbar = true;
                        };
                    }
                    Application.Run(form);
                } finally { mutex.ReleaseMutex(); }
            }
#endif
        }
    }
}

