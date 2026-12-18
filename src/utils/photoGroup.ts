import { PDFDocument } from 'pdf-lib';

// One source page per photo. The print agent imposes the customer's chosen
// layout after validating the quote; the preview shows original photo pages.
export async function buildPhotoGroup(files: File[]): Promise<File> {
  if (files.length < 2 || files.length > 16)
    throw new Error('Choose 2 to 16 JPG or PNG photos for one group.');
  if (files.some((f) => !/\.(jpe?g|png)$/i.test(f.name) || f.size < 1 || f.size > 32 * 1024 * 1024) ||
      files.reduce((sum, f) => sum + f.size, 0) > 64 * 1024 * 1024)
    throw new Error('A photo group supports JPG/PNG files up to 64 MB combined.');
  const pdf = await PDFDocument.create();
  let pixels = 0;
  for (const file of files) {
    // Browser decoding applies camera EXIF orientation. Preserve pixel detail
    // without additional JPEG compression; composite transparency on white.
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const canvas = document.createElement('canvas');
    try {
      const count = bitmap.width * bitmap.height;
      pixels += count;
      if (!count || count > 24000000 || pixels > 64000000)
        throw new Error('Photo group is too large to prepare on this device. Choose smaller groups.');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) throw new Error('Photo preparation is unavailable on this device.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0);
      const png = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not prepare photo.')), 'image/png')
      );
      const image = await pdf.embedPng(await png.arrayBuffer());
      // PDF pages retain source aspect ratio; scale is arbitrary because the
      // native layout fills the selected A4/A3 cell proportionally.
      const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
      const w = bitmap.width * scale, h = bitmap.height * scale;
      const page = pdf.addPage([w, h]);
      page.drawImage(image, { x: 0, y: 0, width: w, height: h });
    } finally {
      bitmap.close();
      canvas.width = canvas.height = 1;
    }
  }
  const bytes = await pdf.save();
  if (bytes.byteLength > 128 * 1024 * 1024)
    throw new Error('Prepared photo group is too large. Choose smaller groups.');
  return new File([new Uint8Array(bytes)], 'Photo-group-' + files.length + '-photos.pdf', { type: 'application/pdf' });
}
