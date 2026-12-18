using System;
using System.Net;
using System.Net.Http;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Collections.Generic;

namespace KB.SmartPrint {
    public sealed class CloudClient : IDisposable {
        private readonly HttpClient client;
        private readonly System.Threading.SemaphoreSlim renewGate = new System.Threading.SemaphoreSlim(1, 1);
        public CloudClient(string server, string branch, string key) {
            Uri uri;
            if (!Uri.TryCreate(server, UriKind.Absolute, out uri) ||
                uri.Scheme != Uri.UriSchemeHttps || !String.IsNullOrEmpty(uri.UserInfo) ||
                uri.Host != "kb-smart-print-api.kbenterprises019.workers.dev")
                throw new ArgumentException("Invalid KB cloud server.");
            if (String.IsNullOrWhiteSpace(branch) || String.IsNullOrWhiteSpace(key))
                throw new ArgumentException("Branch activation required.");
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
            client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false });
            client.BaseAddress = new Uri(uri.GetLeftPart(UriPartial.Authority));
            client.Timeout = TimeSpan.FromSeconds(60);
            client.DefaultRequestHeaders.Add("X-Agent-Key", key);
            client.DefaultRequestHeaders.Add("X-Branch-Id", branch);
        }
        private async Task<Dictionary<string, object>> Post(string route, object body) {
            using (var content = new StringContent(new JavaScriptSerializer { MaxJsonLength = 8 * 1024 * 1024 }.Serialize(body), Encoding.UTF8, "application/json"))
            using (var response = await client.PostAsync(route, content).ConfigureAwait(false)) {
                if (response.StatusCode == HttpStatusCode.NoContent) return null;
                response.EnsureSuccessStatusCode();
                var text = await response.Content.ReadAsStringAsync().ConfigureAwait(false);
                return String.IsNullOrWhiteSpace(text) ? null : new JavaScriptSerializer { MaxJsonLength = 8 * 1024 * 1024 }.Deserialize<Dictionary<string, object>>(text);
            }
        }
        public Task<Dictionary<string, object>> Heartbeat(object[] printers) {
            return Post("/api/agent/heartbeat", new { agentVersion = "2.0.0-dev", hostname = Environment.MachineName, platform = "win32", printers = printers });
        }
        public Task<Dictionary<string, object>> Claim() {
            return Post("/api/agent/jobs/claim", new { });
        }
        public async Task Download(string orderId, string documentId, string claimToken, string destination) {
            var route = "/api/agent/files/" + Uri.EscapeDataString(orderId) + "/" + Uri.EscapeDataString(documentId) + "?claimToken=" + Uri.EscapeDataString(claimToken);
            using (var response = await client.GetAsync(route, HttpCompletionOption.ResponseHeadersRead).ConfigureAwait(false)) {
                response.EnsureSuccessStatusCode();
                using (var input = await response.Content.ReadAsStreamAsync().ConfigureAwait(false))
                using (var output = new FileStream(destination, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                    var buffer = new byte[65536];
                    long total = 0;
                    int count;
                    while ((count = await input.ReadAsync(buffer, 0, buffer.Length).ConfigureAwait(false)) > 0) {
                        total += count;
                        if (total > 1073741824L) throw new IOException("Document exceeds supported size.");
                        await output.WriteAsync(buffer, 0, count).ConfigureAwait(false);
                    }
                }
            }
        }
        public async Task Renew(string orderId, string claimToken) {
            await renewGate.WaitAsync().ConfigureAwait(false);
            try {
                var result = await Post("/api/agent/jobs/" + Uri.EscapeDataString(orderId) + "/renew",
                    new { claimToken = claimToken }).ConfigureAwait(false);
                object ok;
                if (result == null || !result.TryGetValue("ok", out ok) || !Object.Equals(ok, true))
                    throw new IOException("Print lease renewal not confirmed.");
            } finally { renewGate.Release(); }
        }
        public Task<Dictionary<string, object>> Report(string orderId, string claimToken, bool completed, string message) {
            return Post("/api/agent/jobs/" + Uri.EscapeDataString(orderId) + "/status",
                new { claimToken = claimToken, status = completed ? "COMPLETED" : "FAILED", message = message });
        }
        public void Dispose() { client.Dispose(); }
    }
}

