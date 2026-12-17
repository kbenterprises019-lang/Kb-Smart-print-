using System;
using System.Drawing;
using System.Windows.Forms;
using System.Threading.Tasks;

namespace KB.SmartPrint {
    public sealed class AgentForm : Form {
        private readonly TextBox branch = new TextBox(), key = new TextBox();
        private readonly ComboBox canon = new ComboBox(), epson = new ComboBox();
        private readonly Label status = new Label();
        private readonly Button activate = new Button();
        private readonly Timer timer = new Timer();
        private readonly NotifyIcon tray = new NotifyIcon();
        private CloudClient cloud;
        private BranchConfiguration config;
        private QueueController queue;
        // Development builds cannot claim live orders until release validation.
        private static readonly bool ProductionPrintingEnabled = false;
        private bool busy, exiting;
        public AgentForm() {
            Text = "KB Smart Print - Local Test R5";
            ClientSize = new Size(600, 560);
            var panel = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, Padding = new Padding(16) };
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
            detect.Click += (s,e) => {
                try {
                    string oldCanon = Convert.ToString(canon.SelectedItem);
                    string oldEpson = Convert.ToString(epson.SelectedItem);
                    var names = PrintEngine.InstalledPrinters();
                    canon.Items.Clear(); epson.Items.Clear();
                    canon.Items.Add(""); epson.Items.Add("");
                    foreach (var name in names) { canon.Items.Add(name); epson.Items.Add(name); }
                    canon.SelectedItem = oldCanon; epson.SelectedItem = oldEpson;
                    status.Text = "Local printer detection completed. No print submitted.";
                } catch { status.Text = "Printer detection failed. Check Windows printer settings."; }
            };
            var localTest = new Button { Text = "Check local print readiness", AutoSize = true };
            panel.Controls.Add(localTest); panel.SetColumnSpan(localTest, 2);
            localTest.Click += (s,e) => {
                try {
                    var c = new System.Drawing.Printing.PrinterSettings { PrinterName = Convert.ToString(canon.SelectedItem) };
                    var p = new System.Drawing.Printing.PrinterSettings { PrinterName = Convert.ToString(epson.SelectedItem) };
                    bool canonReady = !String.IsNullOrEmpty(Convert.ToString(canon.SelectedItem)) && c.IsValid;
                    bool epsonReady = !String.IsNullOrEmpty(Convert.ToString(epson.SelectedItem)) && p.IsValid;
                    status.Text = "Canon queue: " + (canonReady ? "available" : "not selected or invalid") +
                        (canonReady ? (c.CanDuplex ? " (duplex supported)" : " (no duplex)") : "") +
                        "; Epson queue: " + (epsonReady ? "available" : "not selected or invalid") +
                        "; PDF engine: " + (System.IO.File.Exists(FindPdfEngine()) ? "found" : "missing") +
                        ". No print submitted.";
                } catch { status.Text = "Local readiness check failed. No print submitted."; }
            };
            var testMode = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList };
            testMode.Items.AddRange(new object[] { "Canon A4 B&W simplex", "Canon A4 portrait duplex", "Canon A4 landscape duplex", "Epson A4 colour simplex" });
            testMode.SelectedIndex = 0;
            AddField(panel, "Local test mode", testMode);
            var testPath = new TextBox();
            AddField(panel, "Local PDF full path", testPath);
            var testPdf = new Button { Text = "Print local test PDF", AutoSize = true };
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
            activate.Text = "Validate and save"; activate.AutoSize = true;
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
            timer.Tick += async (s,e) => await Heartbeat();
            FormClosing += (s,e) => {
                if (ProductionPrintingEnabled && !exiting && e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Hide(); }
            };
            FormClosed += (s,e) => { timer.Stop(); tray.Dispose(); if (cloud != null) cloud.Dispose(); };
            Shown += async (s,e) => {
                try {
                    config = BranchConfiguration.Load();
                    branch.Text = config.BranchId; key.Text = config.AgentKey;
                    if (!canon.Items.Contains(config.CanonPrinter)) canon.Items.Add(config.CanonPrinter);
                    if (!epson.Items.Contains(config.EpsonPrinter)) epson.Items.Add(config.EpsonPrinter);
                    canon.SelectedItem = config.CanonPrinter; epson.SelectedItem = config.EpsonPrinter;
                    await ActivateBranchAsync();
                } catch { status.Text = "Enter branch configuration."; }
            };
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
        private static string FindPdfEngine() {
            string bundled = System.IO.Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "SumatraPDF.exe");
            if (System.IO.File.Exists(bundled)) return bundled;
            string existing = @"C:\KBPrintAgent\SumatraPDF.exe";
            if (System.IO.File.Exists(existing)) return existing;
            return bundled;
        }
        private async Task ActivateBranchAsync() {
            if (busy) return;
            busy = true; activate.Enabled = false; timer.Stop();
            CloudClient candidate = null;
            try {
                var c = new BranchConfiguration { BranchId = branch.Text.Trim(), AgentKey = key.Text.Trim(),
                    CanonPrinter = Convert.ToString(canon.SelectedItem), EpsonPrinter = Convert.ToString(epson.SelectedItem),
                    ServerUrl = "https://kb-smart-print-api.kbenterprises019.workers.dev" };
                c.Validate();
                if (!ProductionPrintingEnabled) {
                    c.Save();
                    config = c;
                    status.Text = "Local development configuration saved. Live cloud connection disabled.";
                    return;
                }
                candidate = new CloudClient(c.ServerUrl, c.BranchId, c.AgentKey);
                await candidate.Heartbeat(Printers(c));
                c.Save();
                if (cloud != null) cloud.Dispose();
                cloud = candidate; candidate = null; config = c;
                queue = new QueueController(cloud, FindPdfEngine(), c.CanonPrinter, c.EpsonPrinter, System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "KB Smart Print Development", "work"), c.BranchId);
                status.Text = System.IO.File.Exists(FindPdfEngine()) ? "Connected. PDF engine found. Development printing disabled." : "Connected. PDF engine missing. Development printing disabled.";
            } catch { status.Text = "Activation failed. Check branch credentials, printers and connection."; }
            finally { if (candidate != null) candidate.Dispose(); busy = false; activate.Enabled = true; if (cloud != null) timer.Start(); }
        }
        private async Task Heartbeat() {
            if (busy || cloud == null) return;
            busy = true;
            try {
                await cloud.Heartbeat(Printers(config));
                if (ProductionPrintingEnabled && queue != null) {
                    await Task.Run(() => queue.ProcessOnce());
                    status.Text = "Connected. Automatic queue active.";
                } else status.Text = "Connected. Development monitor only.";
            }
            catch { status.Text = "Cloud unavailable. Retrying automatically."; }
            finally { busy = false; }
        }
    }
}
