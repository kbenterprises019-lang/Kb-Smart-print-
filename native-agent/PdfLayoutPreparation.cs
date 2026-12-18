using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using PdfSharp.Drawing;
using PdfSharp.Pdf;
using PdfSharp.Pdf.IO;

namespace KB.SmartPrint {
    internal static class PdfLayoutPreparation {
        internal static bool SupportedSlots(int slots) {
            return slots == 1 || slots == 2 || slots == 4 || slots == 6 || slots == 9 || slots == 16;
        }
        internal static int Impressions(int selected, int slots) {
            if (selected < 1 || selected > 2000 || !SupportedSlots(slots))
                throw new InvalidOperationException("Invalid layout size.");
            return (selected + slots - 1) / slots;
        }
        internal static int[] Pages(string normalizedRange, int total, int selected) {
            string canonical = OrderPlan.NormalizeRange(normalizedRange, total, selected);
            var pages = new List<int>();
            foreach (string part in canonical.Split(',')) {
                var edges = part.Split('-');
                int from = Int32.Parse(edges[0], CultureInfo.InvariantCulture);
                int to = edges.Length == 1 ? from : Int32.Parse(edges[1], CultureInfo.InvariantCulture);
                for (int n = from; n <= to; n++) pages.Add(n);
            }
            return pages.ToArray();
        }
        // Check actual page count in a bounded child process; use the original
        // PDF for one-up so annotations and print appearance remain untouched.
        internal static void Prepare(OrderPlan.Document doc) {
            string output = doc.Slots == 1 ? "-" : Path.Combine(Path.GetDirectoryName(doc.File), Guid.NewGuid().ToString("N") + ".pdf");
            string executable = System.Windows.Forms.Application.ExecutablePath;
            string input = Path.GetFullPath(doc.File);
            if (input.Contains("\"") || output.Contains("\"")) throw new ArgumentException("Invalid preparation path.");
            string args = "--prepare-pdf \"" + input + "\" \"" + output + "\" " +
                doc.TotalPages.ToString(CultureInfo.InvariantCulture) + " " +
                doc.SelectedPages.ToString(CultureInfo.InvariantCulture) + " " +
                doc.Slots.ToString(CultureInfo.InvariantCulture) + " \"" + doc.Range + "\" " + doc.Paper + " " +
                (doc.Landscape ? "landscape" : "portrait");
            using (var p = Process.Start(new ProcessStartInfo { FileName = executable, Arguments = args, UseShellExecute = false, CreateNoWindow = true })) {
                if (p == null) throw new IOException("PDF preparation helper unavailable.");
                if (!p.WaitForExit(180000)) {
                    try { p.Kill(); p.WaitForExit(5000); } catch { }
                    throw new IOException("PDF preparation timed out.");
                }
                if (p.ExitCode != 0) throw new IOException("PDF page count or layout verification failed.");
            }
            if (doc.Slots != 1) {
                if (!File.Exists(output) || new FileInfo(output).Length == 0)
                    throw new IOException("Prepared layout missing.");
                doc.File = output;
                int count = Impressions(doc.SelectedPages, doc.Slots);
                doc.Range = count == 1 ? "1" : "1-" + count.ToString(CultureInfo.InvariantCulture);
            }
        }
        internal static void Run(string input, string output, int total, int selected, int slots, string range, string paper, bool landscape) {
            if (!SupportedSlots(slots) || (paper != "A4" && paper != "A3") ||
                !File.Exists(input) || (slots == 1 ? output != "-" : output == "-" || File.Exists(output)))
                throw new InvalidOperationException("Invalid PDF preparation request.");
            int[] pages = Pages(range, total, selected);
            using (var source = PdfReader.Open(input, PdfDocumentOpenMode.Import)) {
                if (source.PageCount != total)
                    throw new InvalidOperationException("Actual PDF page count differs from paid quote.");
                if (slots != 1) {
                    foreach (int n in pages) {
                        var p = source.Pages[n - 1];
                        // Do not silently drop form values, stamps, annotations,
                        // rotated or offset page content during imposition.
                        if (p.Rotate != 0 || p.Elements.ContainsKey("/Annots"))
                            throw new InvalidOperationException("Selected PDF page needs counter-assisted layout.");
                        var media = p.MediaBox;
                        if (Math.Abs(media.X1) > .01 || Math.Abs(media.Y1) > .01)
                            throw new InvalidOperationException("Offset PDF page needs counter-assisted layout.");
                        if (p.Elements.ContainsKey("/CropBox")) {
                            var crop = p.CropBox;
                            if (Math.Abs(crop.X1-media.X1) > .01 || Math.Abs(crop.Y1-media.Y1) > .01 ||
                                Math.Abs(crop.X2-media.X2) > .01 || Math.Abs(crop.Y2-media.Y2) > .01)
                                throw new InvalidOperationException("Cropped PDF page needs counter-assisted layout.");
                        }
                    }
                }
            }
            if (slots == 1) return;
            int cols, rows;
            switch (slots) {
                case 2: cols = 1; rows = 2; break;
                case 4: cols = rows = 2; break;
                case 6: cols = 2; rows = 3; break;
                case 9: cols = rows = 3; break;
                case 16: cols = rows = 4; break;
                default: throw new InvalidOperationException("Invalid layout.");
            }
            double width = (paper == "A3" ? 297.0 : 210.0) * 72.0 / 25.4;
            double height = (paper == "A3" ? 420.0 : 297.0) * 72.0 / 25.4;
            if (landscape) {
                double dim = width; width = height; height = dim;
                int n = rows; rows = cols; cols = n;
            }
            double margin = 5 * 72.0 / 25.4, gap = 2 * 72.0 / 25.4;
            double cellW = (width - 2 * margin - (cols - 1) * gap) / cols;
            double cellH = (height - 2 * margin - (rows - 1) * gap) / rows;
            using (var form = XPdfForm.FromFile(input))
            using (var result = new PdfDocument()) {
                for (int offset = 0; offset < pages.Length; offset += slots) {
                    var page = result.AddPage();
                    page.Width = XUnit.FromPoint(width);
                    page.Height = XUnit.FromPoint(height);
                    using (var graphics = XGraphics.FromPdfPage(page)) {
                        graphics.DrawRectangle(XBrushes.White, 0, 0, width, height);
                        for (int i = 0; i < slots && offset + i < pages.Length; i++) {
                            form.PageNumber = pages[offset + i];
                            double w = form.PointWidth, h = form.PointHeight;
                            if (!(w > 0 && h > 0) || Double.IsInfinity(w) || Double.IsInfinity(h))
                                throw new InvalidOperationException("Invalid source page dimensions.");
                            double scale = Math.Min(cellW / w, cellH / h);
                            double dw = w * scale, dh = h * scale;
                            double x = margin + (i % cols) * (cellW + gap) + (cellW - dw) / 2;
                            double y = margin + (i / cols) * (cellH + gap) + (cellH - dh) / 2;
                            graphics.DrawImage(form, x, y, dw, dh);
                        }
                    }
                }
                result.Save(output);
            }
            using (var check = PdfReader.Open(output, PdfDocumentOpenMode.Import)) {
                if (check.PageCount != Impressions(selected, slots))
                    throw new IOException("Prepared PDF page count mismatch.");
                foreach (PdfPage p in check.Pages)
                    if (Math.Abs(p.Width.Point-width) > 0.5 || Math.Abs(p.Height.Point-height) > 0.5)
                        throw new IOException("Prepared PDF paper or orientation mismatch.");
            }
        }
    }
}
