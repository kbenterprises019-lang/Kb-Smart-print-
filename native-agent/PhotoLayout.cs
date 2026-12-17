using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;

namespace KB.SmartPrint {
    public static class PhotoLayout {
        public static Bitmap Render(IList<Image> images, int slots, bool landscape, string paper, int dpi = 300) {
            if (images == null || images.Count == 0 || images.Count > slots)
                throw new ArgumentException("Invalid photo count.");
            if (paper != "A4" && paper != "A3") throw new ArgumentException("Unsupported paper.");
            if (dpi < 72 || dpi > 300) throw new ArgumentException("Unsupported resolution.");
            int cols, rows;
            switch (slots) {
                case 1: cols = 1; rows = 1; break;
                case 2: cols = 1; rows = 2; break;
                case 4: cols = 2; rows = 2; break;
                case 6: cols = 2; rows = 3; break;
                case 9: cols = 3; rows = 3; break;
                case 16: cols = 4; rows = 4; break;
                default: throw new ArgumentException("Unsupported layout.");
            }
            double mmW = paper == "A3" ? 297 : 210;
            double mmH = paper == "A3" ? 420 : 297;
            if (landscape) {
                double t = mmW; mmW = mmH; mmH = t;
                int n = cols; cols = rows; rows = n;
            }
            int w = (int)Math.Round(mmW / 25.4 * dpi);
            int h = (int)Math.Round(mmH / 25.4 * dpi);
            float margin = (float)(5.0 / 25.4 * dpi);
            float gap = (float)(2.0 / 25.4 * dpi);
            float cw = (w - 2 * margin - (cols - 1) * gap) / cols;
            float ch = (h - 2 * margin - (rows - 1) * gap) / rows;
            var sheet = new Bitmap(w, h, PixelFormat.Format24bppRgb);
            try {
                sheet.SetResolution(dpi, dpi);
                using (var g = Graphics.FromImage(sheet)) {
                    g.Clear(Color.White);
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    for (int i = 0; i < images.Count; i++) {
                        var image = images[i];
                        if (image == null || image.Width <= 0 || image.Height <= 0)
                            throw new ArgumentException("Invalid image.");
                        float scale = Math.Min(cw / image.Width, ch / image.Height);
                        float iw = image.Width * scale, ih = image.Height * scale;
                        float x = margin + (i % cols) * (cw + gap) + (cw - iw) / 2;
                        float y = margin + (i / cols) * (ch + gap) + (ch - ih) / 2;
                        g.DrawImage(image, new RectangleF(x, y, iw, ih));
                    }
                }
                return sheet;
            } catch { sheet.Dispose(); throw; }
        }
    }
}
