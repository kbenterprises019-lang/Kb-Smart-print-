import { PDFDocument } from 'pdf-lib';

export const COLOUR_PHOTO_LAYOUTS = [2, 4, 6, 9, 16] as const;
export type ColourPhotoLayout = typeof COLOUR_PHOTO_LAYOUTS[number];
export const A4_POINTS = { width: 210 * 72 / 25.4, height: 297 * 72 / 25.4 };
const GRIDS: Record<ColourPhotoLayout, [number, number]> = {
  2: [1, 2], 4: [2, 2], 6: [2, 3], 9: [3, 3], 16: [4, 4],
};
const MM = 72 / 25.4;
const MARGIN = 5 * MM;
const GAP = 3 * MM;

export function photoCell(layout: ColourPhotoLayout, index: number) {
  const grid = GRIDS[layout];
  if (!grid || index < 0 || index >= layout || !Number.isInteger(index)) throw new Error('Invalid photo layout.');
  const [cols, rows] = grid;
  const width = (A4_POINTS.width - MARGIN * 2 - GAP * (cols - 1)) / cols;
  const height = (A4_POINTS.height - MARGIN * 2 - GAP * (rows - 1)) / rows;
  const col = index % cols, row = Math.floor(index / cols);
  return { x: MARGIN + col * (width + GAP), y: A4_POINTS.height - MARGIN - (row + 1) * height - row * GAP, width, height };
}

export function fitPhoto(width: number, height: number, cell: ReturnType<typeof photoCell>) {
  if (!(width > 0 && height > 0)) throw new Error('Invalid photo dimensions.');
  const scale = Math.min(cell.width / width, cell.height / height);
  const w = width * scale, h = height * scale;
  return { x: cell.x + (cell.width - w) / 2, y: cell.y + (cell.height - h) / 2, width: w, height: h };
}

type PreparedPhoto = { png: ArrayBuffer | Uint8Array };
export async function composeColourPhotoPages(photos: AsyncIterable<PreparedPhoto>, layout: ColourPhotoLayout) {
  if (!COLOUR_PHOTO_LAYOUTS.includes(layout)) throw new Error('Choose a valid photos-per-sheet layout.');
  const pdf = await PDFDocument.create();
  let count = 0;
  let page: ReturnType<PDFDocument['addPage']> | undefined;
  for await (const photo of photos) {
    if (count >= 20) throw new Error('Combine up to 20 uploaded photos at a time.');
    if (count % layout === 0) page = pdf.addPage([A4_POINTS.width, A4_POINTS.height]);
    const image = await pdf.embedPng(photo.png);
    page!.drawImage(image, fitPhoto(image.width, image.height, photoCell(layout, count % layout)));
    count++;
  }
  if (count < 2) throw new Error('Choose at least two photos to combine.');
  const pageCount = pdf.getPageCount();
  const bytes = await pdf.save();
  if (bytes.byteLength > 128 * 1024 * 1024) throw new Error('Combined PDF exceeds 128 MB. Combine fewer photos at a time.');
  return { bytes, pageCount };
}

async function decodePhoto(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // Some mobile engines do not support imageOrientation on all image formats.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Could not open ' + file.name + '.'));
      image.src = url;
    });
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

async function* preparePhotos(files: File[], layout: ColourPhotoLayout) {
  for (const file of files) {
    const image = await decodePhoto(file);
    const canvas = document.createElement('canvas');
    let prepared: ArrayBuffer;
    try {
      if (!image.width || !image.height || image.width * image.height > 80000000)
        throw new Error(file.name + ' is too large to combine safely on this device.');
      // Fit the actual A4 cell at up to 300 dpi, without stretching or cropping.
      const cell = photoCell(layout, 0);
      const scale = Math.min(1, cell.width * 300 / 72 / image.width, cell.height * 300 / 72 / image.height);
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) throw new Error('Photo preparation is unavailable on this device.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image.source, 0, 0, canvas.width, canvas.height);
      const png = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not prepare ' + file.name + '.')), 'image/png')
      );
      prepared = await png.arrayBuffer();
    } finally {
      image.close();
      canvas.width = canvas.height = 1;
    }
    yield { png: prepared! };
  }
}

export async function buildCombinedColourPdf(files: File[], layout: ColourPhotoLayout) {
  if (files.length < 2 || files.length > 20) throw new Error('Choose 2 to 20 uploaded photos.');
  if (files.some(file => !/\.(jpe?g|png|webp)$/i.test(file.name) || file.size < 1 || file.size > 64 * 1024 * 1024) ||
      files.reduce((total, file) => total + file.size, 0) > 256 * 1024 * 1024)
    throw new Error('Combine JPG, PNG or WebP photos up to 64 MB each and 256 MB total.');
  const { bytes, pageCount } = await composeColourPhotoPages(preparePhotos(files, layout), layout);
  const file = new File([new Uint8Array(bytes)], 'Combined-colour-' + files.length + '-photos-' + layout + '-per-A4.pdf', { type: 'application/pdf' });
  return { file, pageCount };
}
