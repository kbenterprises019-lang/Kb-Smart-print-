import React, { useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  ArrowLeft,
  ArrowRight,
  Crop,
  Download,
  FileDown,
  FilePlus2,
  Image as ImageIcon,
  Layers,
  Minimize2,
  RotateCw,
  Scissors,
  Trash2,
} from 'lucide-react';
import { PDFDocument, degrees } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { parsePageRange } from '../shared/pricing';
import { triggerBlobDownload } from '../utils/officeExporters';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

type ToolTab = 'merge-split' | 'compress' | 'rotate-reorder' | 'jpg-pdf' | 'photo-crop';

export const PdfAndImageTools: React.FC<{ activeTool: ToolTab }> = ({ activeTool }) => {
  // ---- 1. PDF Merge & Split ----
  const [mergeFiles, setMergeFiles] = useState<File[]>([]);
  const [splitFile, setSplitFile] = useState<File | null>(null);
  const [splitPagesTotal, setSplitPagesTotal] = useState(0);
  const [splitRange, setSplitRange] = useState('1-2');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // ---- 2. PDF Compress ----
  const [compressFile, setCompressFile] = useState<File | null>(null);
  const [compressQuality, setCompressQuality] = useState<'balanced' | 'maximum'>('balanced');
  const [compressStats, setCompressStats] = useState<{ before: number; after: number } | null>(null);

  // ---- 3. PDF Rotate & Rearrange ----
  const [arrangeFile, setArrangeFile] = useState<File | null>(null);
  const [arrangePages, setArrangePages] = useState<
    Array<{ originalIndex: number; rotation: number; thumbUrl: string }>
  >([]);

  // ---- 4. JPG <-> PDF ----
  const [jpgToPdfFiles, setJpgToPdfFiles] = useState<File[]>([]);
  const [pdfToJpgFile, setPdfToJpgFile] = useState<File | null>(null);
  const [exportedJpgs, setExportedJpgs] = useState<Array<{ page: number; dataUrl: string }>>([]);

  // ---- 5. Photo Crop & Resize ----
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoSrc, setPhotoSrc] = useState<string | null>(null);
  const [photoNatural, setPhotoNatural] = useState({ w: 0, h: 0 });
  const [cropPreset, setCropPreset] = useState<'free' | 'passport' | 'square' | '4x6' | 'a4'>('passport');
  const [cropBox, setCropBox] = useState({ x: 10, y: 10, w: 80, h: 80 }); // percentages
  const [resizeW, setResizeW] = useState(413); // 35mm @ 300dpi
  const [resizeH, setResizeH] = useState(531); // 45mm @ 300dpi
  const [jpegQuality, setJpegQuality] = useState(90);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Reset message when switching tabs
  useEffect(() => {
    setStatusMsg(null);
  }, [activeTool]);

  // ---- Handlers: Merge & Split ----
  const handleMergePdfs = async () => {
    if (mergeFiles.length < 2) {
      setStatusMsg('Select at least 2 PDF files to merge.');
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const merged = await PDFDocument.create();
      for (const f of mergeFiles) {
        const src = await PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true });
        const copied = await merged.copyPages(src, src.getPageIndices());
        copied.forEach((p) => merged.addPage(p));
      }
      const outBytes = await merged.save();
      triggerBlobDownload(
        new Blob([outBytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
        `kb-merged-${Date.now()}.pdf`
      );
      setStatusMsg(`Merged ${mergeFiles.length} PDF files (${merged.getPageCount()} total pages).`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'PDF merge failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadSplitFile = async (file: File) => {
    setSplitFile(file);
    try {
      const pdf = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
      const count = pdf.getPageCount();
      setSplitPagesTotal(count);
      setSplitRange(count > 1 ? `1-${Math.min(2, count)}` : '1');
      setStatusMsg(null);
    } catch {
      setStatusMsg('Could not inspect PDF for splitting.');
    }
  };

  const handleSplitPdf = async () => {
    if (!splitFile) return;
    const parsed = parsePageRange(splitRange, splitPagesTotal || 1);
    if (!parsed.valid) {
      setStatusMsg(parsed.error || 'Invalid page range.');
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const src = await PDFDocument.load(await splitFile.arrayBuffer(), { ignoreEncryption: true });
      const out = await PDFDocument.create();
      const copied = await out.copyPages(
        src,
        parsed.pages.map((p) => p - 1)
      );
      copied.forEach((p) => out.addPage(p));
      const bytes = await out.save();
      triggerBlobDownload(
        new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
        `kb-split-${splitFile.name}`
      );
      setStatusMsg(`Extracted ${parsed.pages.length} page(s) successfully.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'PDF split failed.');
    } finally {
      setBusy(false);
    }
  };

  // ---- Handlers: Compress PDF ----
  const handleCompressPdf = async () => {
    if (!compressFile) return;
    setBusy(true);
    setStatusMsg(null);
    setCompressStats(null);
    try {
      const rawBuf = await compressFile.arrayBuffer();
      const scale = compressQuality === 'maximum' ? 0.95 : 1.25;
      const quality = compressQuality === 'maximum' ? 0.55 : 0.72;

      const pdfJsDoc = await pdfjsLib.getDocument({ data: new Uint8Array(rawBuf) }).promise;
      const outPdf = await PDFDocument.create();

      for (let i = 1; i <= pdfJsDoc.numPages; i++) {
        const page = await pdfJsDoc.getPage(i);
        const origVp = page.getViewport({ scale: 1 });
        const renderVp = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(renderVp.width);
        canvas.height = Math.floor(renderVp.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        await page.render({ canvasContext: ctx, viewport: renderVp, canvas }).promise;
        const jpgDataUrl = canvas.toDataURL('image/jpeg', quality);
        const jpgBytes = await fetch(jpgDataUrl).then((r) => r.arrayBuffer());
        const embedded = await outPdf.embedJpg(jpgBytes);
        const newPage = outPdf.addPage([origVp.width, origVp.height]);
        newPage.drawImage(embedded, {
          x: 0,
          y: 0,
          width: origVp.width,
          height: origVp.height,
        });
      }

      const outBytes = await outPdf.save({ useObjectStreams: true });
      setCompressStats({ before: compressFile.size, after: outBytes.byteLength });
      triggerBlobDownload(
        new Blob([outBytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
        `compressed-${compressFile.name}`
      );
      setStatusMsg('Compressed PDF downloaded to your device.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'PDF compression failed.');
    } finally {
      setBusy(false);
    }
  };

  // ---- Handlers: Rotate & Rearrange ----
  const handleLoadArrangePdf = async (file: File) => {
    setArrangeFile(file);
    setBusy(true);
    setStatusMsg(null);
    try {
      const buf = await file.arrayBuffer();
      const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
      const items: Array<{ originalIndex: number; rotation: number; thumbUrl: string }> = [];
      const maxRender = Math.min(doc.numPages, 40);
      for (let i = 1; i <= maxRender; i++) {
        const p = await doc.getPage(i);
        const vp = p.getViewport({ scale: 0.45 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          await p.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
          items.push({
            originalIndex: i - 1,
            rotation: 0,
            thumbUrl: canvas.toDataURL('image/jpeg', 0.75),
          });
        }
      }
      setArrangePages(items);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to load PDF pages.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveArrangedPdf = async () => {
    if (!arrangeFile || arrangePages.length === 0) return;
    setBusy(true);
    try {
      const src = await PDFDocument.load(await arrangeFile.arrayBuffer(), { ignoreEncryption: true });
      const out = await PDFDocument.create();
      for (const item of arrangePages) {
        const [copied] = await out.copyPages(src, [item.originalIndex]);
        if (item.rotation !== 0) {
          const existing = copied.getRotation().angle;
          copied.setRotation(degrees((existing + item.rotation) % 360));
        }
        out.addPage(copied);
      }
      const outBytes = await out.save();
      triggerBlobDownload(
        new Blob([outBytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
        `rearranged-${arrangeFile.name}`
      );
      setStatusMsg('Saved rotated & rearranged PDF.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to export rearranged PDF.');
    } finally {
      setBusy(false);
    }
  };

  // ---- Handlers: JPG -> PDF and PDF -> JPG ----
  const handleJpgsToPdf = async () => {
    if (jpgToPdfFiles.length === 0) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const pdf = await PDFDocument.create();
      for (const file of jpgToPdfFiles) {
        const bytes = await file.arrayBuffer();
        const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
        const img = isPng ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
        const a4W = 595.28;
        const a4H = 841.89;
        const isLandscape = img.width > img.height;
        const pageW = isLandscape ? a4H : a4W;
        const pageH = isLandscape ? a4W : a4H;
        const page = pdf.addPage([pageW, pageH]);
        const margin = 24;
        const scale = Math.min((pageW - margin * 2) / img.width, (pageH - margin * 2) / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        page.drawImage(img, {
          x: (pageW - drawW) / 2,
          y: (pageH - drawH) / 2,
          width: drawW,
          height: drawH,
        });
      }
      const bytes = await pdf.save();
      triggerBlobDownload(
        new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
        `kb-images-to-pdf-${Date.now()}.pdf`
      );
      setStatusMsg(`Converted ${jpgToPdfFiles.length} image(s) into a single A4 PDF.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'JPG to PDF conversion failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePdfToJpgs = async () => {
    if (!pdfToJpgFile) return;
    setBusy(true);
    setStatusMsg(null);
    setExportedJpgs([]);
    try {
      const buf = await pdfToJpgFile.arrayBuffer();
      const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
      const results: Array<{ page: number; dataUrl: string }> = [];
      for (let i = 1; i <= Math.min(doc.numPages, 30); i++) {
        const p = await doc.getPage(i);
        const vp = p.getViewport({ scale: 1.6 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          await p.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
          results.push({ page: i, dataUrl: canvas.toDataURL('image/jpeg', 0.92) });
        }
      }
      setExportedJpgs(results);
      setStatusMsg(`Rendered ${results.length} page(s) to JPG.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'PDF to JPG failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadAllJpgZip = async () => {
    if (exportedJpgs.length === 0) return;
    const zip = new JSZip();
    for (const item of exportedJpgs) {
      const base64 = item.dataUrl.split(',')[1];
      zip.file(`page-${String(item.page).padStart(2, '0')}.jpg`, base64, { base64: true });
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    triggerBlobDownload(blob, 'kb-pdf-pages-jpg.zip');
  };

  // ---- Handlers: Photo Crop & Resize ----
  const handlePhotoUpload = (file: File) => {
    if (photoSrc) URL.revokeObjectURL(photoSrc);
    const url = URL.createObjectURL(file);
    setPhotoFile(file);
    setPhotoSrc(url);
    const img = new Image();
    img.onload = () => {
      setPhotoNatural({ w: img.naturalWidth, h: img.naturalHeight });
      setCropBox({ x: 5, y: 5, w: 90, h: 90 });
    };
    img.src = url;
  };

  const applyCropPreset = (preset: 'free' | 'passport' | 'square' | '4x6' | 'a4') => {
    setCropPreset(preset);
    if (preset === 'passport') {
      setResizeW(413);
      setResizeH(531);
    } else if (preset === 'square') {
      setResizeW(800);
      setResizeH(800);
    } else if (preset === '4x6') {
      setResizeW(1200);
      setResizeH(1800);
    } else if (preset === 'a4') {
      setResizeW(1240);
      setResizeH(1754);
    }
  };

  useEffect(() => {
    if (activeTool !== 'photo-crop' || !photoSrc || !previewCanvasRef.current) return;
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = new Image();
    img.onload = () => {
      canvas.width = Math.max(64, Math.min(2400, resizeW));
      canvas.height = Math.max(64, Math.min(2400, resizeH));
      const sx = (cropBox.x / 100) * img.naturalWidth;
      const sy = (cropBox.y / 100) * img.naturalHeight;
      const sw = Math.max(1, (cropBox.w / 100) * img.naturalWidth);
      const sh = Math.max(1, (cropBox.h / 100) * img.naturalHeight);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    };
    img.src = photoSrc;
  }, [activeTool, photoSrc, cropBox, resizeW, resizeH]);

  const handleDownloadCroppedPhoto = (format: 'image/jpeg' | 'image/png') => {
    if (!previewCanvasRef.current) return;
    previewCanvasRef.current.toBlob(
      (blob) => {
        if (!blob) return;
        const ext = format === 'image/png' ? 'png' : 'jpg';
        triggerBlobDownload(blob, `kb-photo-${resizeW}x${resizeH}.${ext}`);
      },
      format,
      jpegQuality / 100
    );
  };

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900">
          {statusMsg}
        </div>
      )}

      {/* 1. PDF Merge & Split */}
      {activeTool === 'merge-split' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-blue-600" />
              <h3 className="text-base font-bold text-slate-900">Merge Multiple PDFs</h3>
            </div>
            <p className="text-xs text-slate-600">
              Combine multiple PDF files into one clean PDF document directly in your browser.
            </p>
            <input
              type="file"
              accept=".pdf"
              multiple
              onChange={(e) => {
                if (e.target.files) setMergeFiles((p) => [...p, ...Array.from(e.target.files!)]);
                e.target.value = '';
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-slate-800"
            />
            {mergeFiles.length > 0 && (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-xs">
                {mergeFiles.map((f, idx) => (
                  <li key={`${f.name}-${idx}`} className="flex items-center justify-between px-3 py-2">
                    <span className="truncate font-medium text-slate-800">
                      {idx + 1}. {f.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setMergeFiles((p) => p.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-red-600 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              disabled={busy || mergeFiles.length < 2}
              onClick={handleMergePdfs}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:bg-slate-300 min-h-[42px]"
            >
              <FilePlus2 className="w-4 h-4" />
              {busy ? 'Merging…' : `Merge ${mergeFiles.length} PDF(s) & Download`}
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Scissors className="w-5 h-5 text-blue-600" />
              <h3 className="text-base font-bold text-slate-900">Split / Extract PDF Pages</h3>
            </div>
            <p className="text-xs text-slate-600">
              Extract exact pages or page ranges (e.g. 1-3, 6, 9-12) into a separate PDF file.
            </p>
            <input
              type="file"
              accept=".pdf"
              onChange={(e) => {
                if (e.target.files?.[0]) handleLoadSplitFile(e.target.files[0]);
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-slate-800"
            />
            {splitFile && (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 font-mono">
                  Loaded: {splitFile.name} ({splitPagesTotal} pages)
                </p>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pages to Extract
                  </label>
                  <input
                    type="text"
                    value={splitRange}
                    onChange={(e) => setSplitRange(e.target.value)}
                    placeholder="e.g. 1-3, 5"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSplitPdf}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 min-h-[42px]"
                >
                  <Download className="w-4 h-4" />
                  {busy ? 'Extracting…' : 'Split & Download PDF'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. PDF Compression */}
      {activeTool === 'compress' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5 max-w-2xl">
          <div className="flex items-center gap-2">
            <Minimize2 className="w-5 h-5 text-blue-600" />
            <h3 className="text-base font-bold text-slate-900">PDF Compression</h3>
          </div>
          <p className="text-xs text-slate-600">
            Reduce large scanned PDF file sizes locally without uploading your private documents.
          </p>
          <input
            type="file"
            accept=".pdf"
            onChange={(e) => {
              if (e.target.files?.[0]) {
                setCompressFile(e.target.files[0]);
                setCompressStats(null);
              }
            }}
            className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white"
          />

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setCompressQuality('balanced')}
              className={`rounded-xl border p-3.5 text-left text-xs ${
                compressQuality === 'balanced'
                  ? 'border-blue-600 bg-blue-50/50 text-slate-900'
                  : 'border-slate-200 text-slate-600'
              }`}
            >
              <strong className="block font-semibold text-slate-900">Balanced (Recommended)</strong>
              <span className="mt-0.5 block">Crisp print readability with smaller size</span>
            </button>
            <button
              type="button"
              onClick={() => setCompressQuality('maximum')}
              className={`rounded-xl border p-3.5 text-left text-xs ${
                compressQuality === 'maximum'
                  ? 'border-blue-600 bg-blue-50/50 text-slate-900'
                  : 'border-slate-200 text-slate-600'
              }`}
            >
              <strong className="block font-semibold text-slate-900">Maximum Compression</strong>
              <span className="mt-0.5 block">Smallest file size for email &amp; portals</span>
            </button>
          </div>

          {compressStats && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-mono tabular-nums text-emerald-900 flex flex-wrap gap-6">
              <span>Original: {(compressStats.before / 1024).toFixed(1)} KB</span>
              <span>Compressed: {(compressStats.after / 1024).toFixed(1)} KB</span>
              <span>
                Change: {Math.round((1 - compressStats.after / Math.max(1, compressStats.before)) * 100)}%
              </span>
            </div>
          )}

          <button
            type="button"
            disabled={busy || !compressFile}
            onClick={handleCompressPdf}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:bg-slate-300 min-h-[42px]"
          >
            <FileDown className="w-4 h-4" />
            {busy ? 'Compressing PDF…' : 'Compress & Download PDF'}
          </button>
        </div>
      )}

      {/* 3. PDF Rotate & Rearrange */}
      {activeTool === 'rotate-reorder' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Rotate &amp; Rearrange PDF Pages</h3>
              <p className="text-xs text-slate-600">
                Rotate individual pages by 90°, change page order, or delete unwanted pages.
              </p>
            </div>
            {arrangePages.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveArrangedPdf}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 min-h-[40px]"
              >
                <Download className="w-4 h-4" />
                Download Updated PDF
              </button>
            )}
          </div>

          <input
            type="file"
            accept=".pdf"
            onChange={(e) => {
              if (e.target.files?.[0]) handleLoadArrangePdf(e.target.files[0]);
            }}
            className="block w-full max-w-md text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white"
          />

          {arrangePages.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {arrangePages.map((page, idx) => (
                <div
                  key={`${page.originalIndex}-${idx}`}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-col items-center gap-2"
                >
                  <div className="h-36 w-full flex items-center justify-center overflow-hidden bg-white rounded-lg border border-slate-200">
                    <img
                      src={page.thumbUrl}
                      alt={`Page ${page.originalIndex + 1}`}
                      style={{ transform: `rotate(${page.rotation}deg)` }}
                      className="max-h-32 max-w-full object-contain transition-transform"
                    />
                  </div>
                  <p className="text-[11px] font-mono text-slate-600">
                    Pos #{idx + 1} (Orig {page.originalIndex + 1})
                  </p>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      aria-label="Move page left"
                      onClick={() =>
                        setArrangePages((prev) => {
                          const next = [...prev];
                          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                          return next;
                        })
                      }
                      className="p-1.5 rounded border border-slate-300 bg-white text-slate-700 disabled:opacity-30"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Rotate page 90 degrees"
                      onClick={() =>
                        setArrangePages((prev) =>
                          prev.map((p, i) =>
                            i === idx ? { ...p, rotation: (p.rotation + 90) % 360 } : p
                          )
                        )
                      }
                      className="p-1.5 rounded border border-slate-300 bg-white text-blue-700"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === arrangePages.length - 1}
                      aria-label="Move page right"
                      onClick={() =>
                        setArrangePages((prev) => {
                          const next = [...prev];
                          [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                          return next;
                        })
                      }
                      className="p-1.5 rounded border border-slate-300 bg-white text-slate-700 disabled:opacity-30"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Delete page"
                      onClick={() => setArrangePages((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 rounded border border-slate-300 bg-white text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. JPG to PDF & PDF to JPG */}
      {activeTool === 'jpg-pdf' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-5 h-5 text-blue-600" />
              <h3 className="text-base font-bold text-slate-900">JPG / PNG to PDF</h3>
            </div>
            <p className="text-xs text-slate-600">
              Convert multiple photos or scanned pages into one neatly centered A4 PDF.
            </p>
            <input
              type="file"
              accept=".jpg,.jpeg,.png"
              multiple
              onChange={(e) => {
                if (e.target.files) setJpgToPdfFiles((p) => [...p, ...Array.from(e.target.files!)]);
                e.target.value = '';
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white"
            />
            {jpgToPdfFiles.length > 0 && (
              <p className="text-xs font-mono text-slate-700">
                {jpgToPdfFiles.length} image(s) queued for PDF conversion.
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy || jpgToPdfFiles.length === 0}
                onClick={handleJpgsToPdf}
                className="rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:bg-slate-300"
              >
                {busy ? 'Converting…' : 'Convert to PDF & Download'}
              </button>
              {jpgToPdfFiles.length > 0 && (
                <button
                  type="button"
                  onClick={() => setJpgToPdfFiles([])}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Download className="w-5 h-5 text-blue-600" />
              <h3 className="text-base font-bold text-slate-900">PDF to JPG Images</h3>
            </div>
            <p className="text-xs text-slate-600">
              Render each page of a PDF into high-resolution JPG images (download individually or as ZIP).
            </p>
            <input
              type="file"
              accept=".pdf"
              onChange={(e) => {
                if (e.target.files?.[0]) {
                  setPdfToJpgFile(e.target.files[0]);
                  setExportedJpgs([]);
                }
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || !pdfToJpgFile}
                onClick={handlePdfToJpgs}
                className="rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-300"
              >
                {busy ? 'Rendering…' : 'Convert PDF to JPG'}
              </button>
              {exportedJpgs.length > 0 && (
                <button
                  type="button"
                  onClick={handleDownloadAllJpgZip}
                  className="rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Download All ({exportedJpgs.length}) as ZIP
                </button>
              )}
            </div>
            {exportedJpgs.length > 0 && (
              <div className="grid grid-cols-3 gap-2 pt-2">
                {exportedJpgs.map((item) => (
                  <a
                    key={item.page}
                    href={item.dataUrl}
                    download={`page-${item.page}.jpg`}
                    className="rounded-lg border border-slate-200 p-1.5 hover:border-blue-500 text-center"
                  >
                    <img
                      src={item.dataUrl}
                      alt={`Page ${item.page}`}
                      className="h-24 w-full object-contain"
                    />
                    <span className="mt-1 block text-[11px] font-mono text-slate-600">
                      Page {item.page}
                    </span>
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. Photo Crop & Resize */}
      {activeTool === 'photo-crop' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-6">
          <div className="flex items-center gap-2">
            <Crop className="w-5 h-5 text-blue-600" />
            <h3 className="text-base font-bold text-slate-900">Photo Cropping &amp; Resizing</h3>
          </div>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              if (e.target.files?.[0]) handlePhotoUpload(e.target.files[0]);
            }}
            className="block w-full max-w-md text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white"
          />

          {photoFile && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 space-y-4">
                <div>
                  <p className="text-xs font-semibold text-slate-700 mb-1.5">Size Presets</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['passport', 'Passport (35×45mm)'],
                        ['square', 'Square (800px)'],
                        ['4x6', '4×6 Photo'],
                        ['a4', 'A4 (150 DPI)'],
                        ['free', 'Custom'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => applyCropPreset(id)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                          cropPreset === id
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Output Width (px)</label>
                    <input
                      type="number"
                      min={64}
                      max={2400}
                      value={resizeW}
                      onChange={(e) => setResizeW(Number(e.target.value) || 400)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Output Height (px)</label>
                    <input
                      type="number"
                      min={64}
                      max={2400}
                      value={resizeH}
                      onChange={(e) => setResizeH(Number(e.target.value) || 400)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-2.5 text-xs">
                  <label className="block">
                    <span className="font-semibold text-slate-700">Crop Left ({cropBox.x}%)</span>
                    <input
                      type="range"
                      min={0}
                      max={80}
                      value={cropBox.x}
                      onChange={(e) =>
                        setCropBox((b) => ({
                          ...b,
                          x: Number(e.target.value),
                          w: Math.min(b.w, 100 - Number(e.target.value)),
                        }))
                      }
                      className="w-full"
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-slate-700">Crop Top ({cropBox.y}%)</span>
                    <input
                      type="range"
                      min={0}
                      max={80}
                      value={cropBox.y}
                      onChange={(e) =>
                        setCropBox((b) => ({
                          ...b,
                          y: Number(e.target.value),
                          h: Math.min(b.h, 100 - Number(e.target.value)),
                        }))
                      }
                      className="w-full"
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-slate-700">Crop Width ({cropBox.w}%)</span>
                    <input
                      type="range"
                      min={10}
                      max={100 - cropBox.x}
                      value={cropBox.w}
                      onChange={(e) => setCropBox((b) => ({ ...b, w: Number(e.target.value) }))}
                      className="w-full"
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-slate-700">Crop Height ({cropBox.h}%)</span>
                    <input
                      type="range"
                      min={10}
                      max={100 - cropBox.y}
                      value={cropBox.h}
                      onChange={(e) => setCropBox((b) => ({ ...b, h: Number(e.target.value) }))}
                      className="w-full"
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-slate-700">JPG Quality ({jpegQuality}%)</span>
                    <input
                      type="range"
                      min={40}
                      max={100}
                      value={jpegQuality}
                      onChange={(e) => setJpegQuality(Number(e.target.value))}
                      className="w-full"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadCroppedPhoto('image/jpeg')}
                    className="rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    Download JPG
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadCroppedPhoto('image/png')}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Download PNG
                  </button>
                </div>
              </div>

              <div className="lg:col-span-7 flex flex-col items-center rounded-xl border border-slate-200 bg-slate-100 p-4">
                <p className="text-xs font-mono text-slate-500 mb-3 tabular-nums">
                  Source {photoNatural.w}×{photoNatural.h}px → Output {resizeW}×{resizeH}px
                </p>
                <canvas
                  ref={previewCanvasRef}
                  className="max-h-[420px] max-w-full rounded border border-slate-300 bg-white shadow-xs"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
