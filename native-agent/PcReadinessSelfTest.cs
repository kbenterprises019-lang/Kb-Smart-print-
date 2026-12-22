using System;
using System.IO;
using System.Drawing;
using System.Collections.Generic;

namespace KB.SmartPrint {
    internal static class PcReadinessSelfTest {
        private static void Equal(string expected, string actual) {
            if (expected != actual) throw new Exception("Printer selection regression: " + actual);
        }
        public static void Run() {
            var names = new[] { "Microsoft Print to PDF", "Canon iR-ADV 6575 III", "EPSON L3110 Series" };
            Equal(names[1], PcReadiness.SelectQueue(names, "", true));
            Equal(names[2], PcReadiness.SelectQueue(names, "", false));
            Equal("", PcReadiness.SelectQueue(new[] { "Canon iR-ADV 6575 III", "Canon iR-ADV 6575 III (Copy 1)" }, "", true));
            Equal(names[1], PcReadiness.SelectQueue(names, "canon ir-adv 6575 iii", true));
            Equal("", PcReadiness.SelectQueue(new[] { "Microsoft Print to PDF" }, "Epson L3110", false));
            // Exercise all supported photo-layout rendering sizes without printing.
            using (var source = new Bitmap(64, 96)) {
                using (var g = Graphics.FromImage(source)) g.Clear(Color.Blue);
                foreach (int slots in new[] { 1, 2, 4, 6, 9, 16 }) {
                    var images = new List<Image>();
                    for (int i = 0; i < slots; i++) images.Add(source);
                    foreach (bool landscape in new[] { false, true }) {
                        using (var sheet = PhotoLayout.Render(images, slots, landscape, "A4", 72)) {
                            if (landscape ? sheet.Width <= sheet.Height : sheet.Width >= sheet.Height)
                                throw new Exception("Photo orientation regression.");
                            if (sheet.GetPixel(0, 0).ToArgb() != Color.White.ToArgb())
                                throw new Exception("Photo margin regression.");
                        }
                    }
                }
            }
            ReleaseProtocol.SelfCheck();
            JournalSelfTest.Run();
            SpoolerEvidenceSelfTest.Run();
            AgentWorkGateSelfTest.Run();
            BoundedProbeSelfTest.Run();
            OrderPlanSelfTest.Run();
            PdfLayoutSelfTest.Run();
        }
    }
}
