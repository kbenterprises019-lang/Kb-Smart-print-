using System;
using System.Drawing;
using System.Windows.Forms;
using System.Threading.Tasks;

namespace KB.SmartPrint {
    public sealed class AgentForm : Form {
        private readonly TextBox branch = new TextBox(), key = new TextBox();
        private readonly ComboBox canon = new ComboBox(), epson = new ComboBox();
        private readonly Label status = new Label(), readiness = new Label();
        private bool checkingReadiness;
        private readonly Button activate = new Button();
        private readonly Timer timer = new Timer();
        private readonly Timer queueTimer = new Timer();
        private readonly AgentWorkGate heartbeatGate = new AgentWorkGate(), queueGate = new AgentWorkGate();
        private readonly NotifyIcon tray = new NotifyIcon();
        private CloudClient cloud;
        private BranchConfiguration config;
        private QueueController queue;
        // Development builds cannot claim live orders until release validation.
        private static readonly bool ProductionPrintingEnabled = ReleaseProtocol.ProductionBuild;
        private string managedEngine;
        private bool busy, exiting;
        public AgentForm() {
            Text = ProductionPrintingEnabled ? "KB Smart Print - Automatic Printing" : "KB Smart Print - PC Readiness";
            ClientSize = new Size(660, 650);
            MinimumSize = new Size(640, 600);
            var panel = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, Padding = new Padding(16), AutoScroll = true };
            panel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 35));
            panel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 65));
            Controls.Add(panel);
            key.UseSystemPasswordChar = true;
            canon.DropDownStyle = epson.DropDownStyle = ComboBoxStyle.DropDownList;
            canon.Items.Add(""); epson.Items.Add("");
            
            AddField(panel, "Branch ID", branch);
            AddField(panel, "Activation key", key);
            AddField(panel, "Canon queue", canon);
            AddField(panel, "Epson queue", epson);
            var detect = new Button { Text = "Detect local printers", AutoSize = true };
            panel.Controls.Add(detect); panel.SetColumnSpan(detect, 2);
            detect.Click += async (s,e) => {
                RefreshPrinterChoices();
                await RefreshReadiness();
            };
            readiness.AutoSize = true;
            readiness.MaximumSize = new Size(570, 0);
            panel.Controls.Add(readiness); panel.SetColumnSpan(readiness, 2);
            // Production does not prompt the shop keeper to perform test prints.
            if (!ProductionPrintingEnabled) {
            var testMode = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList };
            testMode.Items.AddRange(new object[] { "Canon A4 B&W simplex", "Canon A4 portrait duplex", "Canon A4 landscape duplex", "Epson A4 colour simplex" });
            testMode.SelectedIndex = 0;
            AddField(panel, "Local test mode", testMode);
            var testPath = new TextBox();
            AddField(panel, "Local PDF full path", testPath);
            var testPdf = new Button { Text = "Print selected local PDF (optional)", AutoSize = true };
            panel.Controls.Add(testPdf); panel.SetColumnSpan(testPdf, 2);
            testPdf.Click += async (s,e) => {
                if (busy) return;
                int mode = testMode.SelectedIndex;
                bool color = mode == 3, duplex = mode == 1 || mode == 2, landscape = mode == 2;
                string selected = Convert.ToString(color ? epson.SelectedItem : canon.SelectedItem);
                if (String.IsNullOrEmpty(selected)) { status.Text = "Select the required printer queue first."; return; }
                string range = duplex ? "1-2" : "1";
                string file = testPath.Text.Trim().Trim('"');
                if (!System.IO.Path.IsPathRooted(file) || !System.IO.File.Exists(file) ||
                    !String.Equals(System.IO.Path.GetExtension(file), ".pdf", StringComparison.OrdinalIgnoreCase)) {
                    status.Text = "Enter the full path of an existing local PDF."; return;
                }
                if (MessageBox.Show(this, "Print pages " + range + ", one copy, " + testMode.Text + ", on " + selected + "?", "Confirm local test", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
                busy = true; testPdf.Enabled = false; activate.Enabled = false;
                try {
                    await Task.Run(() => PrintEngine.SubmitPdf(FindPdfEngine(), file, selected, 1, "A4", color, landscape, duplex, landscape && duplex, range));
                    status.Text = "Test submitted. Check physical output. No cloud order changed.";
                } catch (Exception ex) { status.Text = "Test not confirmed: " + ex.Message + " Do not retry until spooler checked."; }
                finally { busy = false; testPdf.Enabled = true; activate.Enabled = true; }
            };
            }
            activate.Text = ProductionPrintingEnabled ? "Activate automatic printing" : "Validate and save"; activate.AutoSize = true;
            panel.Controls.Add(activate); panel.SetColumnSpan(activate, 2);
            status.AutoSize = true; status.MaximumSize = new Size(450, 0);
            panel.Controls.Add(status); panel.SetColumnSpan(status, 2);
            activate.Click += async (s,e) => await ActivateBranchAsync();
            tray.Icon = SystemIcons.Application; tray.Text = "KB Smart Print";
            var menu = new ContextMenuStrip();
            menu.Items.Add("Open setup", null, (s,e) => { Show(); WindowState = FormWindowState.Normal; ActivateWindow(); });
            menu.Items.Add("Exit", null, (s,e) => { exiting = true; Close(); });
            tray.ContextMenuStrip = menu; tray.Visible = true;
            tray.DoubleClick += (s,e) => { Show(); WindowState = FormWindowState.Normal; ActivateWindow(); };
            timer.Interval = 30000;
            timer.Tick += async (s,e) => { await Heartbeat(); await RefreshReadiness(); };
            queueTimer.Interval = 5000;
            queueTimer.Tick += async (s,e) => await PollQueue();
            FormClosing += (s,e) => {
                if (!exiting && e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Hide(); }
            };
            FormClosed += (s,e) => { timer.Stop(); queueTimer.Stop(); tray.Dispose(); if (cloud != null) cloud.Dispose(); };
            Shown += async (s,e) => {
                try {
                    config = BranchConfiguration.LoadForStartup();
                    branch.Text = config.BranchId; key.Text = config.AgentKey;
                } catch { /* Local readiness does not require activation. */ }
                RefreshPrinterChoices();
                await RefreshReadiness();
                await PrepareEngineAsync();
                if (config != null && config.UnattendedPrintingEnabled && ProductionPrintingEnabled) await ActivateBranchAsync(true);
                else if (!String.IsNullOrEmpty(managedEngine) || System.IO.File.Exists(FindPdfEngine()))
                    status.Text = ProductionPrintingEnabled
                        ? "Enter your branch activation details once to connect automatic printing."
                        : "Local monitoring active. Live cloud printing is not enabled.";
                await RefreshReadiness();
                timer.Start();
                queueTimer.Start();
            };
        }
        private void RefreshPrinterChoices() {
            try {
                var names = PrintEngine.InstalledPrinters();
                string oldCanon = Convert.ToString(canon.SelectedItem);
                string oldEpson = Convert.ToString(epson.SelectedItem);
                if (String.IsNullOrEmpty(oldCanon) && config != null) oldCanon = config.CanonPrinter;
                if (String.IsNullOrEmpty(oldEpson) && config != null) oldEpson = config.EpsonPrinter;
                canon.Items.Clear(); epson.Items.Clear();
                canon.Items.Add(""); epson.Items.Add("");
                foreach (var name in names) { canon.Items.Add(name); epson.Items.Add(name); }
                canon.SelectedItem = PcReadiness.SelectQueue(names, oldCanon, true);
                epson.SelectedItem = PcReadiness.SelectQueue(names, oldEpson, false);
            } catch { readiness.Text = "Printer detection unavailable. Existing drivers were not changed."; }
        }
        private async Task RefreshReadiness() {
            if (checkingReadiness || IsDisposed) return;
            checkingReadiness = true;
            try {
                string c = Convert.ToString(canon.SelectedItem), p = Convert.ToString(epson.SelectedItem);
                string engine = FindPdfEngine();
                string summary = await Task.Run(() => PcReadiness.Describe(c, p, engine));
                if (!IsDisposed) readiness.Text = summary;
            } catch { if (!IsDisposed) readiness.Text = "Local status unavailable; no print submitted."; }
            finally { checkingReadiness = false; }
        }
        private void ActivateWindow() { base.Activate(); }
        private static void AddField(TableLayoutPanel panel, string label, Control control) {
            panel.Controls.Add(new Label { Text = label, AutoSize = true, Anchor = AnchorStyles.Left });
            control.Dock = DockStyle.Top; panel.Controls.Add(control);
        }
        private static object Printer(string id, string name) {
            string state = "offline";
            try { if (!String.IsNullOrEmpty(name)) state = SpoolerMonitor.ReadPrinterStatus(name); }
            catch { state = "error"; }
            return new { modelId = id, status = state, portName = (string)null, driverName = (string)null, lastError = (string)null };
        }
        private static object[] Printers(BranchConfiguration c) {
            return new object[] { Printer("canon-ir-6575", c.CanonPrinter), Printer("epson-l3110", c.EpsonPrinter) };
        }
        private async Task PrepareEngineAsync() {
            if (!ProductionPrintingEnabled && System.IO.File.Exists(FindPdfEngine())) return;
            status.Text = "Preparing the official PDF engine. Please wait.";
            try { managedEngine = await PdfEngineProvisioner.EnsureAsync(PdfEngineProvisioner.Root); }
            catch { status.Text = "PDF engine preparation unavailable. Existing files were not changed."; }
        }
        private string FindPdfEngine() {
            if (!String.IsNullOrEmpty(managedEngine)) return managedEngine;
            string bundled = System.IO.Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "SumatraPDF.exe");
            if (System.IO.File.Exists(bundled)) return bundled;
            string existing = @"C:\KBPrintAgent\SumatraPDF.exe";
            if (System.IO.File.Exists(existing)) return existing;
            return bundled;
        }
        private async Task ActivateBranchAsync(bool restoreSaved = false) {
            if (busy || heartbeatGate.IsRunning || queueGate.IsRunning) return;
            busy = true; activate.Enabled = false; timer.Stop(); queueTimer.Stop();
            CloudClient candidate = null;
            try {
                var c = restoreSaved ? config : new BranchConfiguration { BranchId = branch.Text.Trim(), AgentKey = key.Text.Trim(),
                    CanonPrinter = Convert.ToString(canon.SelectedItem), EpsonPrinter = Convert.ToString(epson.SelectedItem),
                    ServerUrl = "https://kb-smart-print-api.kbenterprises019.workers.dev" };
                c.Validate();
                if (restoreSaved && ProductionPrintingEnabled) {
                    var installed = PrintEngine.InstalledPrinters();
                    if (!String.IsNullOrEmpty(c.CanonPrinter) && !Array.Exists(installed, n => String.Equals(n, c.CanonPrinter, StringComparison.OrdinalIgnoreCase)) ||
                        !String.IsNullOrEmpty(c.EpsonPrinter) && !Array.Exists(installed, n => String.Equals(n, c.EpsonPrinter, StringComparison.OrdinalIgnoreCase)))
                        throw new InvalidOperationException("Saved printer queue unavailable.");
                }
                if (!ProductionPrintingEnabled) {
                    c.Save();
                    config = c;
                    status.Text = "Local development configuration saved. Live cloud connection disabled.";
                    return;
                }
                await PrepareEngineAsync();
                if (String.IsNullOrEmpty(managedEngine)) throw new InvalidOperationException("Verified PDF engine required.");
                candidate = new CloudClient(c.ServerUrl, c.BranchId, c.AgentKey);
                if (!ReleaseProtocol.IsApproved(await candidate.ReleaseStatus(), c.BranchId)) {
                    status.Text = "Cloud live printing is not authorized. No order claimed.";
                    return;
                }
                var heartbeat = await candidate.Heartbeat(Printers(c));
                object ok;
                if (heartbeat == null || !heartbeat.TryGetValue("ok", out ok) || !Object.Equals(ok, true))
                    throw new InvalidOperationException("Cloud connection not confirmed.");
                c.UnattendedPrintingEnabled = true;
                c.Save();
                if (cloud != null) cloud.Dispose();
                cloud = candidate; candidate = null; config = c;
                queue = new QueueController(cloud, FindPdfEngine(), c.CanonPrinter, c.EpsonPrinter, System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "KB Smart Print", "work"), c.BranchId);
                status.Text = "Connected. Automatic printing authorized.";
            } catch { status.Text = "Activation failed. Check branch credentials, printers and connection."; }
            finally {
                if (candidate != null) candidate.Dispose();
                busy = false;
                activate.Enabled = true;
                if (!IsDisposed) { timer.Start(); queueTimer.Start(); }
            }
        }
        private async Task Heartbeat() {
            if (busy || IsDisposed) return;
            if (cloud == null) {
                if (ProductionPrintingEnabled && config != null && config.UnattendedPrintingEnabled)
                    await ActivateBranchAsync(true);
                return;
            }
            // Connectivity must remain independent of slow downloads, conversion,
            // Windows spooler monitoring and physical print completion.
            await heartbeatGate.TryRun(async () => {
                try {
                    var client = cloud;
                    var current = config;
                    var printers = await Task.Run(() => Printers(current));
                    var result = await client.Heartbeat(printers);
                    object ok;
                    if (result == null || !result.TryGetValue("ok", out ok) || !Object.Equals(ok, true))
                        throw new InvalidOperationException("Heartbeat not acknowledged.");
                    if (!IsDisposed && !queueGate.IsRunning)
                        status.Text = "Connected. Automatic queue active.";
                } catch {
                    if (!IsDisposed) status.Text = "Cloud unavailable. Retrying automatically.";
                }
            });
        }
        private async Task PollQueue() {
            if (busy || IsDisposed || !ProductionPrintingEnabled || cloud == null || queue == null) return;
            await queueGate.TryRun(async () => {
                activate.Enabled = false;
                try {
                    var controller = queue;
                    // The controller retains its authenticated claim, renewal, and
                    // persistent per-document duplicate protections.
                    await Task.Run(() => controller.ProcessOnce());
                } catch {
                    if (!IsDisposed) status.Text = "Print queue needs attention. See order status in dashboard.";
                } finally {
                    if (!IsDisposed) activate.Enabled = true;
                }
            });
        }
    }
}
