import { PDFDocument } from 'pdf-lib';

export async function createPhotoSheet(files: File[], slots: 2 | 4 | 6 | 9 | 16): Promise<File> {
  const grids = {2: [1, 2], 4: [2, 2], 6: [2, 3], 9: [3, 3], 16: [4, 4]};
  const grid = grids[slots];
  if (!grid || files.length < 2 || files.length > slots) throw new Error('Select 2 to ' + slots + ' photos.');
  if (files.reduce((sum, file) => sum + file.size, 0) > 32 * 1024 * 1024) throw new Error('Combined photos exceed 32 MB.');
  const pdf = await PDFDocument.create();
  const width = 595.276, height = 841.89, margin = 14.17, gap = 5.67;
  const [cols, rows] = grid;
  const cellW = (width - 2 * margin - (cols - 1) * gap) / cols;
  const cellH = (height - 2 * margin - (rows - 1) * gap) / rows;
  const page = pdf.addPage([width, height]);
  let pixels = 0;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (!/\.(jpe?g|png)$/i.test(file.name)) throw new Error('Only JPG and PNG photos are supported.');
    const bytes = await file.arrayBuffer();
    const image = /\.png$/i.test(file.name) ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
    pixels += image.width * image.height;
    if (pixels > 48000000) throw new Error('Combined photo resolution exceeds 48 megapixels.');
    const scale = Math.min(cellW / image.width, cellH / image.height);
    const w = image.width * scale, h = image.height * scale;
    const col = i % cols, row = Math.floor(i / cols);
    page.drawImage(image, { x: margin + col * (cellW + gap) + (cellW - w) / 2,
      y: height - margin - row * (cellH + gap) - cellH + (cellH - h) / 2, width: w, height: h });
  }
  const bytes = await pdf.save();
  return new File([new Uint8Array(bytes)], 'Photo-sheet-' + slots + '-in-1.pdf', {type: 'application/pdf'});
}
