using System;
using System.IO;
using PdfSharp.Drawing;
using PdfSharp.Pdf;
using PdfSharp.Pdf.IO;

namespace KB.SmartPrint {
    internal static class PdfLayoutSelfTest {
        private static void Check(bool condition, string message) {
            if (!condition) throw new Exception(message);
        }
        internal static void Run() {
            string root = Path.Combine(Path.GetTempPath(), "kb-layout-self-check-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(root);
            try {
                string input = Path.Combine(root, "original.pdf");
                using (var doc = new PdfDocument()) {
                    for (int p = 0; p < 17; p++) {
                        var page = doc.AddPage();
                        page.Width = XUnit.FromPoint(p % 2 == 0 ? 300 : 600);
                        page.Height = XUnit.FromPoint(p % 2 == 0 ? 500 : 200);
                        using (var g = XGraphics.FromPdfPage(page))
                            g.DrawRectangle(p % 2 == 0 ? XBrushes.Blue : XBrushes.Red, 10, 10, 50 + p, 60);
                    }
                    doc.Save(input);
                }
                PdfLayoutPreparation.Run(input, "-", 17, 17, 1, "all", "A4", false);
                foreach (int slots in new[] {2, 4, 6, 9, 16}) {
                    foreach (bool landscape in new[] {false, true}) {
                        string output = Path.Combine(root, Guid.NewGuid().ToString("N") + ".pdf");
                        PdfLayoutPreparation.Run(input, output, 17, 17, slots, "all", "A4", landscape);
                        using (var check = PdfReader.Open(output, PdfDocumentOpenMode.Import)) {
                            Check(check.PageCount == (17 + slots - 1) / slots, "Incorrect imposed page count.");
                            foreach (PdfPage p in check.Pages) {
                                Check(landscape ? p.Width.Point > p.Height.Point : p.Width.Point < p.Height.Point, "Incorrect sheet orientation.");
                                Check(p.Contents.Elements.Count > 0, "Blank imposed page.");
                            }
                        }
                    }
                }
                // Exercise the exact bounded helper path used by QueueController.
                var request = new OrderPlan.Document { File = input, TotalPages = 17, SelectedPages = 5, Slots = 4, Range = "1-3,8,17", Paper = "A3", Landscape = true };
                PdfLayoutPreparation.Prepare(request);
                Check(request.File != input && request.Range == "1-2", "Range not rewritten to imposed sheets.");
                using (var check = PdfReader.Open(request.File, PdfDocumentOpenMode.Import)) {
                    Check(check.PageCount == 2 && Math.Abs(check.Pages[0].Width.Point - 420.0*72/25.4) < 0.5,
                        "A3 helper output incorrect.");
                }
                bool mismatchRejected = false;
                try { PdfLayoutPreparation.Run(input, "-", 16, 16, 1, "all", "A4", false); }
                catch (InvalidOperationException) { mismatchRejected = true; }
                Check(mismatchRejected, "Incorrect quoted PDF page count accepted.");
            } finally { Directory.Delete(root, true); }
        }
    }
}
