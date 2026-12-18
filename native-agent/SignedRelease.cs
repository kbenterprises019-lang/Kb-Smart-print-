using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.RegularExpressions;

namespace KB.SmartPrint {
    // Authenticode verifies the integrity and Windows trust of the exact running image.
    // The signed build embeds the SHA-256 of its authorized signing certificate.
    internal static class SignedRelease {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct FileInfoNative {
            internal uint cbStruct;
            [MarshalAs(UnmanagedType.LPWStr)] internal string path;
            internal IntPtr file, knownSubject;
        }
        [StructLayout(LayoutKind.Sequential)]
        private struct TrustData {
            internal uint cbStruct;
            internal IntPtr policyCallback, sipClient;
            internal uint uiChoice, revocationChecks, unionChoice;
            internal IntPtr fileInfo;
            internal uint stateAction;
            internal IntPtr stateData, urlReference;
            internal uint providerFlags, uiContext;
            internal IntPtr signatureSettings;
        }
        [DllImport("wintrust.dll", ExactSpelling = true, PreserveSig = true)]
        private static extern int WinVerifyTrust(IntPtr hwnd, ref Guid action, ref TrustData data);
        internal static bool IsApproved() {
            try {
                var assembly = Assembly.GetExecutingAssembly();
                var pins = assembly.GetCustomAttributes<AssemblyMetadataAttribute>()
                    .Where(a => a.Key == "KBPublisherSha256").Select(a => a.Value).ToArray();
                if (pins.Length != 1 || !Regex.IsMatch(pins[0] ?? "", "^[a-fA-F0-9]{64}$")) return false;
                string path = assembly.Location;
                if (!File.Exists(path) || !IsTrusted(path)) return false;
                using (var original = X509Certificate.CreateFromSignedFile(path))
                using (var certificate = new X509Certificate2(original))
                using (var sha = SHA256.Create()) {
                    var hash = BitConverter.ToString(sha.ComputeHash(certificate.RawData)).Replace("-", "");
                    return String.Equals(hash, pins[0], StringComparison.OrdinalIgnoreCase);
                }
            } catch { return false; }
        }
        private static bool IsTrusted(string path) {
            var file = new FileInfoNative { cbStruct = (uint)Marshal.SizeOf(typeof(FileInfoNative)), path = path };
            IntPtr ptr = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(FileInfoNative)));
            bool marshalled = false;
            try {
                Marshal.StructureToPtr(file, ptr, false); marshalled = true;
                var action = new Guid("00AAC56B-CD44-11d0-8CC2-00C04FC295EE"); // WINTRUST_ACTION_GENERIC_VERIFY_V2
                var data = new TrustData {
                    cbStruct = (uint)Marshal.SizeOf(typeof(TrustData)),
                    uiChoice = 2, revocationChecks = 1, unionChoice = 1,
                    fileInfo = ptr, stateAction = 1, providerFlags = 0x00000080
                };
                try { return WinVerifyTrust(new IntPtr(-1), ref action, ref data) == 0; }
                finally {
                    data.stateAction = 2;
                    WinVerifyTrust(new IntPtr(-1), ref action, ref data);
                }
            } finally {
                if (marshalled) Marshal.DestroyStructure(ptr, typeof(FileInfoNative));
                Marshal.FreeHGlobal(ptr);
            }
        }
    }
}
