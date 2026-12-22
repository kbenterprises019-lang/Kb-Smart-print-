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
            ServicePointManager.FindServicePoint(uri).ConnectionLimit = 8;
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
            return Post("/api/agent/heartbeat", new { agentVersion = ReleaseProtocol.ProductionBuild ? "2.0.4" : "2.0.4-dev", hostname = Environment.MachineName, platform = "win32", printers = printers });
        }
        public Task<Dictionary<string, object>> ReleaseStatus() {
            return Post("/api/agent/release-status", new { protocolVersion = ReleaseProtocol.Version });
        }
        public Task<Dictionary<string, object>> Claim() {
            return Post("/api/agent/jobs/claim", new { protocolVersion = ReleaseProtocol.Version });
        }
        public async Task Download(string orderId, string documentId, string claimToken, string destination, long expectedBytes) {
            if (expectedBytes < 1 || expectedBytes > 1073741824L) throw new IOException("Invalid quoted file size.");
            var route = "/api/agent/files/" + Uri.EscapeDataString(orderId) + "/" + Uri.EscapeDataString(documentId) + "?claimToken=" + Uri.EscapeDataString(claimToken);
            using (var deadline = new System.Threading.CancellationTokenSource(TimeSpan.FromMinutes(20)))
            using (var response = await client.GetAsync(route, HttpCompletionOption.ResponseHeadersRead, deadline.Token).ConfigureAwait(false)) {
                response.EnsureSuccessStatusCode();
                long? advertised = response.Content.Headers.ContentLength;
                if (advertised.HasValue && advertised.Value != expectedBytes)
                    throw new IOException("Downloaded file length differs from order.");
                // ResponseHeadersRead otherwise has no body deadline. Disposal
                // also interrupts network streams that ignore cancellation.
                using (deadline.Token.Register(() => response.Dispose()))
                using (var input = await response.Content.ReadAsStreamAsync().ConfigureAwait(false))
                using (var output = new FileStream(destination, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                    var buffer = new byte[65536];
                    long total = 0;
                    int count;
                    while ((count = await input.ReadAsync(buffer, 0, buffer.Length, deadline.Token).ConfigureAwait(false)) > 0) {
                        total += count;
                        if (total > expectedBytes) throw new IOException("Downloaded file larger than order.");
                        await output.WriteAsync(buffer, 0, count, deadline.Token).ConfigureAwait(false);
                    }
                    deadline.Token.ThrowIfCancellationRequested();
                    if (total != expectedBytes) throw new IOException("Downloaded file incomplete.");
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
        public async Task Report(string orderId, string claimToken, bool completed, string message) {
            string status = completed ? "COMPLETED" : "FAILED";
            var result = await Post("/api/agent/jobs/" + Uri.EscapeDataString(orderId) + "/status",
                new { claimToken = claimToken, status = status, message = message }).ConfigureAwait(false);
            object ok, actual;
            if (result == null || !result.TryGetValue("ok", out ok) || !Object.Equals(ok, true) ||
                !result.TryGetValue("printStatus", out actual) || !Object.Equals(actual, status))
                throw new IOException("Cloud print status acknowledgement not confirmed.");
        }
        public void Dispose() { client.Dispose(); }
    }
}

