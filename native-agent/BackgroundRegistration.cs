using System;
using System.IO;
using System.Security.Principal;
using System.Globalization;
using System.Xml;
using Microsoft.Win32;

namespace KB.SmartPrint {
    // Run only as the signed current-user application. No service, administrator,
    // passwords, policy exclusions, or security settings are required.
    internal static class BackgroundRegistration {
        private const int CreateOrUpdate = 6, InteractiveToken = 3, Logon = 9, Time = 1, Execute = 0;
        private const int IgnoreNew = 2;
        private static string TaskName(string sid) { return "KB Smart Print Background - " + sid; }
        private static string InstalledPath() {
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "KB Smart Print", "Application", "KB-Smart-Print.exe");
        }
        private static dynamic Connect() {
            var type = Type.GetTypeFromProgID("Schedule.Service");
            if (type == null) throw new InvalidOperationException("Task Scheduler unavailable.");
            dynamic service = Activator.CreateInstance(type);
            service.Connect();
            return service;
        }
        private static dynamic Register(dynamic service, string name, string account, string executable, bool fixture) {
            dynamic def = service.NewTask(0);
            def.RegistrationInfo.Description = "KB Smart Print: starts at Windows sign-in and relaunches after unexpected exit.";
            def.Principal.UserId = account;
            def.Principal.LogonType = InteractiveToken;
            def.Principal.RunLevel = 0; // least privilege
            def.Settings.Enabled = !fixture;
            def.Settings.Hidden = false; // visible in Windows Task Scheduler
            def.Settings.MultipleInstances = IgnoreNew;
            def.Settings.ExecutionTimeLimit = "PT0S";
            def.Settings.DisallowStartIfOnBatteries = false;
            def.Settings.StopIfGoingOnBatteries = false;
            def.Settings.StartWhenAvailable = true;
            def.Settings.RunOnlyIfIdle = false;
            def.Settings.RunOnlyIfNetworkAvailable = false;
            dynamic logon = def.Triggers.Create(Logon);
            logon.UserId = account;
            dynamic periodic = def.Triggers.Create(Time);
            periodic.StartBoundary = DateTime.Now.AddMinutes(1).ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture);
            periodic.Repetition.Interval = "PT5M"; // indefinite, no restart of a running instance
            periodic.Repetition.StopAtDurationEnd = false;
            dynamic action = def.Actions.Create(Execute);
            action.Path = executable;
            action.Arguments = fixture ? "--self-check" : "--background";
            action.WorkingDirectory = Path.GetDirectoryName(executable);
            dynamic folder = service.GetFolder("\\");
            return folder.RegisterTaskDefinition(name, def, CreateOrUpdate, account, null, InteractiveToken, null);
        }
        private static void Verify(dynamic task, string executable, bool fixture) {
            dynamic def = task.Definition;
            var xml = new XmlDocument { XmlResolver = null };
            xml.LoadXml((string)def.XmlText);
            var ns = new XmlNamespaceManager(xml.NameTable);
            ns.AddNamespace("t", "http://schemas.microsoft.com/windows/2004/02/mit/task");
            Func<string, string> read = xpath => { var node = xml.SelectSingleNode(xpath, ns); return node == null ? "" : node.InnerText; };
            if ((int)def.Principal.LogonType != InteractiveToken || (int)def.Principal.RunLevel != 0 ||
                (int)def.Settings.MultipleInstances != IgnoreNew || (bool)def.Settings.Enabled == fixture ||
                !String.Equals((string)def.Settings.ExecutionTimeLimit, "PT0S", StringComparison.OrdinalIgnoreCase) ||
                xml.SelectNodes("/t:Task/t:Triggers/*", ns).Count != 2 || xml.SelectNodes("/t:Task/t:Actions/*", ns).Count != 1 ||
                !String.Equals(read("/t:Task/t:Actions/t:Exec/t:Command"), executable, StringComparison.OrdinalIgnoreCase) ||
                !String.Equals(read("/t:Task/t:Actions/t:Exec/t:Arguments"), fixture ? "--self-check" : "--background", StringComparison.Ordinal) ||
                !String.Equals(read("/t:Task/t:Triggers/t:TimeTrigger/t:Repetition/t:Interval"), "PT5M", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Background task verification failed.");
        }
        internal static void InstallAndStart(string executable) {
            if (!ReleaseProtocol.ProductionBuild || !String.Equals(Path.GetFullPath(executable), InstalledPath(), StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Only the trusted installed application can enable background startup.");
            using (var identity = WindowsIdentity.GetCurrent()) {
                if (identity.User == null) throw new InvalidOperationException("Windows user unavailable.");
                dynamic service = Connect();
                dynamic registered = Register(service, TaskName(identity.User.Value), identity.Name, executable, false);
                Verify(registered, executable, false);
                registered.Run(null);
                // The installer creates a fallback shortcut. Remove it only after
                // the scheduler has successfully registered and started the task.
                string shortcut = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Startup), "KB Smart Print.lnk");
                try { if (File.Exists(shortcut)) File.Delete(shortcut); } catch { /* Mutex prevents duplicate execution. */ }
                // Remove only this application's known obsolete current-user Run entry.
                try {
                    using (var run = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true)) {
                        if (run != null) {
                            string old = Convert.ToString(run.GetValue("KB Smart Print"));
                            string prior = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "KB Smart Print", "KB-Smart-Print.exe");
                            if (String.Equals(old, "\"" + prior + "\" --background", StringComparison.OrdinalIgnoreCase) ||
                                String.Equals(old, "\"" + executable + "\" --background", StringComparison.OrdinalIgnoreCase))
                                run.DeleteValue("KB Smart Print", false);
                        }
                    }
                } catch { /* Keep fallback; process mutex still protects against duplicates. */ }
            }
        }
        internal static void Uninstall() {
            using (var identity = WindowsIdentity.GetCurrent()) {
                if (identity.User == null) return;
                dynamic service = Connect();
                dynamic folder = service.GetFolder("\\");
                string name = TaskName(identity.User.Value);
                try { folder.DeleteTask(name, 0); }
                catch (System.Runtime.InteropServices.COMException ex) {
                    // ERROR_FILE_NOT_FOUND: a fallback-only installation is fine.
                    if ((uint)ex.ErrorCode != 0x80070002u) throw;
                }
            }
        }
        // Isolated Windows build validation: disabled task, cannot claim live
        // jobs, never started, and always removed before returning.
        internal static void SelfCheck(string executable) {
            using (var identity = WindowsIdentity.GetCurrent()) {
                dynamic service = Connect();
                dynamic folder = service.GetFolder("\\");
                string name = "KB Smart Print CI Background Check " + Guid.NewGuid().ToString("N");
                bool registered = false;
                try {
                    dynamic task = Register(service, name, identity.Name, executable, true);
                    registered = true;
                    Verify(task, executable, true);
                } finally { if (registered) folder.DeleteTask(name, 0); }
            }
        }
    }
}
