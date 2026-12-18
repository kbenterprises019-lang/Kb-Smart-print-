using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;

namespace KB.SmartPrint {
    public sealed class BranchConfiguration {
        public string BranchId { get; set; }
        public string AgentKey { get; set; }
        public string CanonPrinter { get; set; }
        public string EpsonPrinter { get; set; }
        public string ServerUrl { get; set; }
        public bool UnattendedPrintingEnabled { get; set; }
        public static string ConfigPath {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                ReleaseProtocol.ProductionBuild ? "KB Smart Print" : "KB Smart Print Development", "branch.dat"); }
        }
        public void Validate() {
            if (String.IsNullOrWhiteSpace(BranchId) || String.IsNullOrWhiteSpace(AgentKey))
                throw new InvalidOperationException("Branch credentials required.");
            Uri uri;
            if (!Uri.TryCreate(ServerUrl, UriKind.Absolute, out uri) ||
                uri.Scheme != "https" || uri.Host != "kb-smart-print-api.kbenterprises019.workers.dev" ||
                !String.IsNullOrEmpty(uri.UserInfo) || !uri.IsDefaultPort)
                throw new InvalidOperationException("Invalid cloud server.");
            if (String.IsNullOrWhiteSpace(CanonPrinter) && String.IsNullOrWhiteSpace(EpsonPrinter))
                throw new InvalidOperationException("Select at least one printer.");
        }
        public void Save() {
            Validate();
            string path = ConfigPath;
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            byte[] plain = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(this));
            string temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try {
                byte[] encrypted = ProtectedData.Protect(plain, null, DataProtectionScope.CurrentUser);
                File.WriteAllBytes(temp, encrypted);
                if (File.Exists(path)) File.Replace(temp, path, null);
                else File.Move(temp, path);
            } finally {
                Array.Clear(plain, 0, plain.Length);
                if (File.Exists(temp)) File.Delete(temp);
            }
        }
        public static BranchConfiguration Load() {
            return LoadFrom(ConfigPath);
        }
        // Only the signed production application can reuse same-user development settings.
        // The old encrypted file is never moved or changed; cloud approval is still mandatory.
        public static BranchConfiguration LoadForStartup() {
            if (File.Exists(ConfigPath) || !ReleaseProtocol.ProductionBuild) return Load();
            var previous = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "KB Smart Print Development", "branch.dat");
            var config = LoadFrom(previous);
            config.UnattendedPrintingEnabled = true;
            return config;
        }
        private static BranchConfiguration LoadFrom(string path) {
            byte[] plain = ProtectedData.Unprotect(File.ReadAllBytes(path), null, DataProtectionScope.CurrentUser);
            try {
                var config = new JavaScriptSerializer().Deserialize<BranchConfiguration>(Encoding.UTF8.GetString(plain));
                if (config == null) throw new InvalidOperationException("Invalid configuration.");
                config.Validate();
                return config;
            } finally { Array.Clear(plain, 0, plain.Length); }
        }
    }
}
