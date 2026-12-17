using System;
using System.IO;
using System.Drawing;
using System.Collections.Generic;

namespace KB.SmartPrint {
    public static class ImagePreparation {
        public static void Prepare(string[] inputs, string output, int slots, string paper, bool landscape) {
            if (inputs == null || inputs.Length == 0 || inputs.Length > slots || inputs.Length > 16)
                throw new ArgumentException("Invalid image count.");
            var images = new List<Image>();
            long pixels = 0;
            try {
                foreach (string input in inputs) {
                    string ext = Path.GetExtension(input).ToLowerInvariant();
                    if (ext != ".jpg" && ext != ".jpeg" && ext != ".png")
                        throw new InvalidOperationException("Unsupported image format.");
                    if (new FileInfo(input).Length > 32L * 1024 * 1024)
                        throw new InvalidOperationException("Image exceeds local preparation limit.");
                    using (var stream = File.OpenRead(input))
                    using (var source = Image.FromStream(stream, false, true)) {
                        if (source.RawFormat.Guid != System.Drawing.Imaging.ImageFormat.Jpeg.Guid &&
                            source.RawFormat.Guid != System.Drawing.Imaging.ImageFormat.Png.Guid)
                            throw new InvalidOperationException("Invalid image encoding.");
                        pixels += (long)source.Width * source.Height;
                        if (pixels > 48000000L) throw new InvalidOperationException("Image pixel budget exceeded.");
                        images.Add(new Bitmap(source));
                    }
                }
                using (var sheet = PhotoLayout.Render(images, slots, landscape, paper))
                    ImagePdfWriter.Save(sheet, output, paper, landscape);
            } finally {
                foreach (var image in images) image.Dispose();
            }
        }
    }
}
