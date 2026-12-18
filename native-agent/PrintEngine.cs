using System;
using System.Diagnostics;
using System.Drawing.Printing;
using System.IO;
using System.Text.RegularExpressions;
using System.Collections.Generic;

namespace KB.SmartPrint {
    public static class PrintEngine {
        public static string[] InstalledPrinters() {
            var names = new List<string>();
            foreach (string name in PrinterSettings.InstalledPrinters) names.Add(name);
            return names.ToArray();
        }

        public static string[] ValidateSettings(string engine, string file, string printer,
            int copies, string paper, bool color, bool landscape, bool duplex,
            bool shortEdge, string range) {
            if (!File.Exists(engine) || !File.Exists(file))
                throw new IOException("PDF engine or document missing.");
            if (!String.Equals(Path.GetExtension(file), ".pdf", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Convert document to PDF before printing.");
            if (String.IsNullOrWhiteSpace(printer) || printer.Contains("\""))
                throw new ArgumentException("Invalid printer queue.");
            var settings = new PrinterSettings { PrinterName = printer };
            if (!settings.IsValid) throw new InvalidOperationException("Printer queue unavailable.");
            if (duplex && !settings.CanDuplex) throw new InvalidOperationException("Printer does not support automatic duplex.");
            if (copies < 1 || copies > 500 || (paper != "A4" && paper != "A3"))
                throw new ArgumentException("Invalid print settings.");
            bool supportsPaper = false;
            foreach (PaperSize size in settings.PaperSizes) {
                if ((paper == "A4" && (size.Kind == PaperKind.A4 || (Math.Abs(size.Width - 827) <= 5 && Math.Abs(size.Height - 1169) <= 5))) ||
                    (paper == "A3" && (size.Kind == PaperKind.A3 || (Math.Abs(size.Width - 1169) <= 5 && Math.Abs(size.Height - 1654) <= 5)))) supportsPaper = true;
            }
            if (!supportsPaper) throw new InvalidOperationException("Requested paper size not supported by selected queue.");
            if (color && !settings.SupportsColor) throw new InvalidOperationException("Selected queue does not report color support.");
            var tokens = new List<string> {
                copies.ToString() + "x", landscape ? "landscape" : "portrait",
                color ? "color" : "monochrome", "paper=" + paper,
                duplex ? (shortEdge ? "duplexshort" : "duplexlong") : "simplex"
            };
            if (!String.IsNullOrWhiteSpace(range) && !range.Equals("all", StringComparison.OrdinalIgnoreCase)) {
                range = Regex.Replace(range, @"\s+", "");
                if (!Regex.IsMatch(range, @"^[0-9]+(-[0-9]+)?(,[0-9]+(-[0-9]+)?)*$"))
                    throw new ArgumentException("Invalid page range.");
                tokens.Add(range);
            }
            return tokens.ToArray();
        }

        public static void SubmitPdf(string engine, string file, string printer,
            int copies, string paper, bool color, bool landscape, bool duplex,
            bool shortEdge, string range) {
            var tokens = ValidateSettings(engine, file, printer, copies, paper, color, landscape, duplex, shortEdge, range);
            var info = new ProcessStartInfo {
                FileName = Path.GetFullPath(engine),
                Arguments = "-silent -print-to \"" + printer + "\" -print-settings \"" +
                    String.Join(",", tokens) + "\" \"" + Path.GetFullPath(file) + "\"",
                UseShellExecute = false, CreateNoWindow = true
            };
            using (var process = Process.Start(info)) {
                if (process == null) throw new IOException("Could not start PDF engine.");
                if (!process.WaitForExit(120000)) {
                    try { process.Kill(); } catch { }
                    throw new IOException("Print submission outcome uncertain; inspect spooler before retry.");
                }
                if (process.ExitCode != 0)
                    throw new IOException("PDF engine returned " + process.ExitCode + "; inspect spooler before retry.");
            }
            // Successful process exit means submission, not confirmed physical printing.
        }
    }
}

