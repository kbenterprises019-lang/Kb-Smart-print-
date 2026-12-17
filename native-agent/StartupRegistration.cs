using System;
using System.IO;
using Microsoft.Win32;
using System.Threading;

namespace KB.SmartPrint {
    public static class StartupRegistration {
        private const string RunPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string ValueName = "KB Smart Print";
        public static void Enable(string installedExecutable) {
            string full = Path.GetFullPath(installedExecutable);
            if (!File.Exists(full) || !String.Equals(Path.GetExtension(full), ".exe", StringComparison.OrdinalIgnoreCase))
                throw new IOException("Installed agent executable not found.");
            string expected = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "KB Smart Print", "KB-Smart-Print.exe");
            if (!String.Equals(full, expected, StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Unexpected installation path.");
            using (var key = Registry.CurrentUser.CreateSubKey(RunPath)) {
                if (key == null) throw new IOException("Windows startup registration unavailable.");
                key.SetValue(ValueName, "\"" + full + "\" --background", RegistryValueKind.String);
            }
        }
        public static void Disable() {
            using (var key = Registry.CurrentUser.OpenSubKey(RunPath, true)) {
                if (key != null) key.DeleteValue(ValueName, false);
            }
        }
        public static bool IsEnabled() {
            using (var key = Registry.CurrentUser.OpenSubKey(RunPath, false)) {
                return key != null && key.GetValue(ValueName) != null;
            }
        }
        // Keep this mutex alive for the entire application lifetime.
        public static Mutex AcquireInstanceLock(out bool acquired) {
            var mutex = new Mutex(false, @"Local\KB.SmartPrint.DevelopmentAgent");
            try { acquired = mutex.WaitOne(0); }
            catch (AbandonedMutexException) { acquired = true; }
            return mutex;
        }
    }
}
