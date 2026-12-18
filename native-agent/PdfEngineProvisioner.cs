using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;

namespace KB.SmartPrint {
    internal static class PdfEngineProvisioner {
        // Version-specific original distribution; downloaded directly from
        // its publisher to the user's PC, not redistributed in our installer.
        private const string Url = "https://www.sumatrapdfreader.org/dl/rel/3.6.1/SumatraPDF-3.6.1-64.zip";
        private const string ArchiveHash = "98b33a518d42986856d225064b0cd2d3643ecf78cbf84ab873d26cc51877a544";
        private const long Limit = 64L * 1024 * 1024;
        private static readonly SemaphoreSlim Gate = new SemaphoreSlim(1, 1);
        internal static string Root {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "KB Smart Print", "pdf-engine", "3.6.1"); }
        }
        private static string Hash(Stream stream) {
            using (var sha = SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
        }
        private static string HashFile(string path) {
            using (var stream = File.OpenRead(path)) return Hash(stream);
        }
        private static ZipArchiveEntry Entry(ZipArchive zip) {
            var all = zip.Entries.Where(e => e.Name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)).ToArray();
            if (all.Length != 1 || all[0].Length < 1024 || all[0].Length > Limit ||
                !all[0].Name.StartsWith("SumatraPDF", StringComparison.OrdinalIgnoreCase))
                throw new IOException("Unexpected PDF engine archive content.");
            return all[0];
        }
        internal static string VerifiedPath(string root) {
            var archive = Path.Combine(root, "original.zip");
            var exe = Path.Combine(root, "SumatraPDF.exe");
            if (!File.Exists(archive) || !File.Exists(exe)) return null;
            if (!String.Equals(HashFile(archive), ArchiveHash, StringComparison.OrdinalIgnoreCase))
                throw new IOException("PDF engine archive checksum mismatch.");
            using (var zip = ZipFile.OpenRead(archive))
            using (var stream = Entry(zip).Open())
                if (!String.Equals(Hash(stream), HashFile(exe), StringComparison.OrdinalIgnoreCase))
                    throw new IOException("PDF engine executable differs from publisher archive.");
            return exe;
        }
        internal static async Task<string> EnsureAsync(string root) {
            await Gate.WaitAsync().ConfigureAwait(false);
            string temp = null, tempExe = null;
            try {
                Directory.CreateDirectory(root);
                string ready = VerifiedPath(root);
                if (ready != null) return ready;
                var archive = Path.Combine(root, "original.zip");
                var exe = Path.Combine(root, "SumatraPDF.exe");
                if (File.Exists(exe) && !File.Exists(archive))
                    throw new IOException("Unverified existing managed PDF engine; no overwrite performed.");
                if (!File.Exists(archive)) {
                    temp = Path.Combine(root, Guid.NewGuid().ToString("N") + ".download");
                    ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
                    using (var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = true, UseCookies = false }))
                    using (var deadline = new CancellationTokenSource(TimeSpan.FromMinutes(3)))
                    using (var response = await client.GetAsync(Url, HttpCompletionOption.ResponseHeadersRead, deadline.Token).ConfigureAwait(false)) {
                        response.EnsureSuccessStatusCode();
                        if (response.RequestMessage.RequestUri.Scheme != Uri.UriSchemeHttps ||
                            response.Content.Headers.ContentLength.GetValueOrDefault() > Limit)
                            throw new IOException("Unsafe or oversized PDF engine download.");
                        using (deadline.Token.Register(() => response.Dispose()))
                        using (var input = await response.Content.ReadAsStreamAsync().ConfigureAwait(false))
                        using (var output = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                            byte[] buffer = new byte[65536]; long received = 0; int n;
                            while ((n = await input.ReadAsync(buffer, 0, buffer.Length, deadline.Token).ConfigureAwait(false)) > 0) {
                                received += n;
                                if (received > Limit) throw new IOException("PDF engine download exceeds limit.");
                                await output.WriteAsync(buffer, 0, n, deadline.Token).ConfigureAwait(false);
                            }
                        }
                    }
                    if (!String.Equals(HashFile(temp), ArchiveHash, StringComparison.OrdinalIgnoreCase))
                        throw new IOException("PDF engine publisher archive checksum mismatch.");
                    File.Move(temp, archive);
                }
                if (!String.Equals(HashFile(archive), ArchiveHash, StringComparison.OrdinalIgnoreCase))
                    throw new IOException("PDF engine archive integrity check failed.");
                if (!File.Exists(exe)) {
                    tempExe = Path.Combine(root, Guid.NewGuid().ToString("N") + ".tmp");
                    using (var zip = ZipFile.OpenRead(archive))
                    using (var input = Entry(zip).Open())
                    using (var output = new FileStream(tempExe, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                        input.CopyTo(output);
                    File.Move(tempExe, exe);
                }
                return VerifiedPath(root);
            } finally {
                if (temp != null && File.Exists(temp)) try { File.Delete(temp); } catch { }
                if (tempExe != null && File.Exists(tempExe)) try { File.Delete(tempExe); } catch { }
                Gate.Release();
            }
        }
    }
}
