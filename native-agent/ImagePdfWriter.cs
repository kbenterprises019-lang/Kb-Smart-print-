using System;
using System.IO;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.Text;
using System.Collections.Generic;

namespace KB.SmartPrint {
    public static class ImagePdfWriter {
        private static void Write(Stream stream, string text) {
            byte[] b = Encoding.ASCII.GetBytes(text);
            stream.Write(b, 0, b.Length);
        }
        public static void Save(Bitmap sheet, string output, string paper, bool landscape) {
            if (sheet == null) throw new ArgumentNullException("sheet");
            if (paper != "A4" && paper != "A3") throw new ArgumentException("Unsupported paper.");
            double w = (paper == "A3" ? 297 : 210) * 72.0 / 25.4;
            double h = (paper == "A3" ? 420 : 297) * 72.0 / 25.4;
            if (landscape) { double t = w; w = h; h = t; }
            if (Math.Abs((double)sheet.Width / sheet.Height - w / h) > 0.005)
                throw new ArgumentException("Sheet aspect ratio does not match paper.");
            string sw = w.ToString("0.###", CultureInfo.InvariantCulture);
            string sh = h.ToString("0.###", CultureInfo.InvariantCulture);
            byte[] jpeg;
            using (var ms = new MemoryStream()) { sheet.Save(ms, ImageFormat.Jpeg); jpeg = ms.ToArray(); }
            string draw = "q\n" + sw + " 0 0 " + sh + " 0 0 cm\n/Im0 Do\nQ\n";
            var offsets = new List<long> { 0 };
            using (var f = new FileStream(output, FileMode.CreateNew, FileAccess.Write)) {
                Write(f, "%PDF-1.4\n");
                Action<string> obj = body => {
                    offsets.Add(f.Position);
                    Write(f, (offsets.Count - 1) + " 0 obj\n" + body + "\nendobj\n");
                };
                obj("<< /Type /Catalog /Pages 2 0 R >>");
                obj("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
                obj("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + sw + " " + sh +
                    "] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>");
                offsets.Add(f.Position);
                Write(f, "4 0 obj\n<< /Type /XObject /Subtype /Image /Width " + sheet.Width +
                    " /Height " + sheet.Height + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " +
                    jpeg.Length + " >>\nstream\n");
                f.Write(jpeg, 0, jpeg.Length);
                Write(f, "\nendstream\nendobj\n");
                obj("<< /Length " + Encoding.ASCII.GetByteCount(draw) + " >>\nstream\n" + draw + "endstream");
                long xref = f.Position;
                Write(f, "xref\n0 6\n0000000000 65535 f \n");
                for (int i = 1; i < offsets.Count; i++)
                    Write(f, offsets[i].ToString("D10", CultureInfo.InvariantCulture) + " 00000 n \n");
                Write(f, "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
            }
        }
    }
}
