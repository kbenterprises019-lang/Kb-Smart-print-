import React, { useState } from 'react';
import mammoth from 'mammoth';
import {
  Crop,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Languages,
  Layers,
  Minimize2,
  Plus,
  Presentation,
  RotateCw,
  Trash2,
} from 'lucide-react';
import {
  KANNADA_QUICK_CHARS,
  type SimpleSlide,
  exportSlidesToPptx,
  exportTextToDocx,
  triggerBlobDownload,
} from '../utils/officeExporters';
import {
  exportRowsToCsv,
  exportRowsToXlsx,
  readSpreadsheetFile,
} from '../utils/spreadsheetXlsx';
import { PdfAndImageTools } from './PdfAndImageTools';

type FreeToolId =
  | 'word'
  | 'excel'
  | 'powerpoint'
  | 'merge-split'
  | 'compress'
  | 'rotate-reorder'
  | 'jpg-pdf'
  | 'photo-crop';

const TOOL_TABS: Array<{ id: FreeToolId; label: string; icon: React.ReactNode }> = [
  { id: 'word', label: 'Word Editor', icon: <FileText className="w-4 h-4" /> },
  { id: 'excel', label: 'Excel Editor', icon: <FileSpreadsheet className="w-4 h-4" /> },
  { id: 'powerpoint', label: 'PowerPoint', icon: <Presentation className="w-4 h-4" /> },
  { id: 'merge-split', label: 'PDF Merge & Split', icon: <Layers className="w-4 h-4" /> },
  { id: 'compress', label: 'PDF Compress', icon: <Minimize2 className="w-4 h-4" /> },
  { id: 'rotate-reorder', label: 'Rotate & Reorder', icon: <RotateCw className="w-4 h-4" /> },
  { id: 'jpg-pdf', label: 'JPG ↔ PDF', icon: <ImageIcon className="w-4 h-4" /> },
  { id: 'photo-crop', label: 'Photo Crop', icon: <Crop className="w-4 h-4" /> },
];

export const FreeToolsSuite: React.FC = () => {
  const [activeTool, setActiveTool] = useState<FreeToolId>('word');
  const [showKannadaPad, setShowKannadaPad] = useState(true);

  // ---- Word Document Editor State ----
  const [wordTitle, setWordTitle] = useState('KB Smart Print — Document / ಕನ್ನಡ ದಾಖಲೆ');
  const [wordContent, setWordContent] = useState(
    'Type in English or Kannada Unicode (ಕನ್ನಡ ಯುನಿಕೋಡ್).\n\nನಮಸ್ಕಾರ! ಇದು KB Smart Print ಉಚಿತ ಡಾಕ್ಯುಮೆಂಟ್ ಎಡಿಟರ್ ಆಗಿದೆ.\nEdit your document and download it as a standard .docx file.'
  );
  const [wordFontSize, setWordFontSize] = useState(14);
  const [wordAlign, setWordAlign] = useState<'left' | 'center' | 'justify'>('left');

  // ---- Excel Spreadsheet Editor State ----
  const [sheetRows, setSheetRows] = useState<string[][]>([
    ['Item / ವಿವರ', 'Quantity', 'Rate (₹)', 'Total (₹)'],
    ['A4 Project Print', '50', '2', '=B2*C2'],
    ['Spiral Binding', '2', '40', '=B3*C3'],
    ['Colour Cover Sheet', '4', '10', '=B4*C4'],
  ]);

  // ---- PowerPoint Editor State ----
  const [slides, setSlides] = useState<SimpleSlide[]>([
    {
      id: 'slide-1',
      title: 'Project Overview / ಯೋಜನೆಯ ವಿವರ',
      body: '• Key objectives and milestones\n• ಕನ್ನಡ ಮತ್ತು ಇಂಗ್ಲಿಷ್ ಪಠ್ಯ ಬೆಂಬಲ\n• Ready for clean PPTX export',
      bgColor: '#FFFFFF',
    },
    {
      id: 'slide-2',
      title: 'Summary & Next Steps',
      body: '• Review final metrics\n• Export .pptx directly to your device',
      bgColor: '#0F172A',
    },
  ]);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);

  const insertKannadaChar = (ch: string) => {
    if (activeTool === 'word') {
      setWordContent((prev) => prev + ch);
    } else if (activeTool === 'powerpoint') {
      setSlides((prev) =>
        prev.map((s, idx) => (idx === activeSlideIdx ? { ...s, body: s.body + ch } : s))
      );
    } else if (activeTool === 'excel') {
      setSheetRows((prev) => {
        const next = prev.map((r) => [...r]);
        if (next[0]) next[0][0] = (next[0][0] || '') + ch;
        return next;
      });
    }
  };

  // Safe simple spreadsheet formula evaluator (=B2*C2, =SUM(D2:D4), =B2+C2)
  const evaluateCell = (raw: string): string => {
    if (!raw || !raw.startsWith('=')) return raw;
    const expr = raw.slice(1).trim().toUpperCase();
    const cellRefToVal = (ref: string): number => {
      const m = ref.match(/^([A-Z]+)(\d+)$/);
      if (!m) return 0;
      const col = m[1].charCodeAt(0) - 65;
      const row = Number(m[2]) - 1;
      const val = sheetRows[row]?.[col];
      if (!val) return 0;
      const num = Number(val.startsWith('=') ? evaluateCell(val) : val);
      return Number.isFinite(num) ? num : 0;
    };

    const sumMatch = expr.match(/^SUM\(([A-Z]+\d+):([A-Z]+\d+)\)$/);
    if (sumMatch) {
      const c1 = sumMatch[1].charCodeAt(0) - 65;
      const r1 = Number(sumMatch[1].slice(1)) - 1;
      const c2 = sumMatch[2].charCodeAt(0) - 65;
      const r2 = Number(sumMatch[2].slice(1)) - 1;
      let total = 0;
      for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
        for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) {
          const val = sheetRows[r]?.[c] || '0';
          const n = Number(val.startsWith('=') ? evaluateCell(val) : val);
          if (Number.isFinite(n)) total += n;
        }
      }
      return total.toFixed(2);
    }

    const binMatch = expr.match(/^([A-Z]+\d+)\s*([+\-*/])\s*([A-Z]+\d+)$/);
    if (binMatch) {
      const a = cellRefToVal(binMatch[1]);
      const b = cellRefToVal(binMatch[3]);
      if (binMatch[2] === '+') return String(Number((a + b).toFixed(2)));
      if (binMatch[2] === '-') return String(Number((a - b).toFixed(2)));
      if (binMatch[2] === '*') return String(Number((a * b).toFixed(2)));
      if (binMatch[2] === '/') return b !== 0 ? String(Number((a / b).toFixed(2))) : 'ERR';
    }

    return raw;
  };

  const handleImportDocx = async (file: File) => {
    try {
      const res = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      setWordTitle(file.name.replace(/\.docx?$/i, ''));
      setWordContent(res.value || '');
    } catch {
      // keep existing content
    }
  };

  const handleExportDocx = async () => {
    const blob = await exportTextToDocx(wordTitle, wordContent, wordFontSize);
    triggerBlobDownload(blob, `${wordTitle.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'document'}.docx`);
  };

  const handleImportExcel = async (file: File) => {
    try {
      const { rows } = await readSpreadsheetFile(file);
      if (rows.length > 0) setSheetRows(rows);
    } catch {
      // keep existing grid
    }
  };

  const handleExportExcel = async (format: 'xlsx' | 'csv') => {
    const evaluated = sheetRows.map((row) => row.map((c) => evaluateCell(c)));
    if (format === 'csv') {
      triggerBlobDownload(exportRowsToCsv(evaluated), 'kb-spreadsheet.csv');
    } else {
      const blob = await exportRowsToXlsx(evaluated, 'Sheet1');
      triggerBlobDownload(blob, 'kb-spreadsheet.xlsx');
    }
  };

  const handleExportPptx = async () => {
    const blob = await exportSlidesToPptx(slides);
    triggerBlobDownload(blob, 'kb-presentation.pptx');
  };

  const currentSlide = slides[activeSlideIdx] || slides[0];

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs text-slate-500">
            Standalone Digital Suite · English &amp; Kannada Unicode · Never auto-added to print cart
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Free Document &amp; PDF Tools
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Create, edit, convert, compress, and organize files directly in your browser. All files
            download directly to your device and stay completely separate from your printing cart.
          </p>
        </div>

        {(activeTool === 'word' || activeTool === 'excel' || activeTool === 'powerpoint') && (
          <button
            type="button"
            onClick={() => setShowKannadaPad((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 min-h-[40px] whitespace-nowrap"
          >
            <Languages className="w-4 h-4 text-blue-600" />
            {showKannadaPad ? 'Hide Kannada Keypad' : 'Show Kannada Keypad'}
          </button>
        )}
      </div>

      {/* Tool Selector Bar */}
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl bg-slate-100 border border-slate-200">
        {TOOL_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTool(tab.id)}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[40px] ${
              activeTool === tab.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Kannada Unicode Quick Input Pad */}
      {showKannadaPad &&
        (activeTool === 'word' || activeTool === 'excel' || activeTool === 'powerpoint') && (
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold text-slate-700 mb-2">
              Kannada Unicode Quick Characters (ಕನ್ನಡ ಅಕ್ಷರಗಳು) — click any character to insert
            </p>
            <div className="flex flex-wrap gap-1">
              {KANNADA_QUICK_CHARS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => insertKannadaChar(ch)}
                  className="kannada-text min-w-[34px] min-h-[34px] rounded-md border border-slate-200 bg-slate-50 text-sm font-medium text-slate-900 hover:bg-blue-50 hover:border-blue-300 transition-colors"
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>
        )}

      {/* 1. Word Document Editor */}
      {activeTool === 'word' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                Import .docx
                <input
                  type="file"
                  accept=".docx"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.[0]) handleImportDocx(e.target.files[0]);
                  }}
                />
              </label>

              <select
                value={wordFontSize}
                onChange={(e) => setWordFontSize(Number(e.target.value))}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-medium"
              >
                {[11, 12, 14, 16, 18, 22].map((sz) => (
                  <option key={sz} value={sz}>
                    {sz} pt
                  </option>
                ))}
              </select>

              <div className="flex rounded-lg border border-slate-300 overflow-hidden">
                {(['left', 'center', 'justify'] as const).map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setWordAlign(a)}
                    className={`px-3 py-2 text-xs font-medium capitalize ${
                      wordAlign === a ? 'bg-slate-900 text-white' : 'bg-white text-slate-700'
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportDocx}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 min-h-[38px]"
              >
                <Download className="w-3.5 h-3.5" />
                Download .docx
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerBlobDownload(
                    new Blob([`${wordTitle}\n\n${wordContent}`], {
                      type: 'text/plain;charset=utf-8',
                    }),
                    'kb-document.txt'
                  )
                }
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[38px]"
              >
                Download .txt
              </button>
            </div>
          </div>

          <input
            type="text"
            value={wordTitle}
            onChange={(e) => setWordTitle(e.target.value)}
            placeholder="Document heading (English or ಕನ್ನಡ)"
            className="kannada-text w-full rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-base font-bold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
          />

          <textarea
            rows={14}
            value={wordContent}
            onChange={(e) => setWordContent(e.target.value)}
            style={{ fontSize: `${wordFontSize}px`, textAlign: wordAlign }}
            className="kannada-text w-full rounded-xl border border-slate-200 bg-white p-5 leading-relaxed text-slate-900 focus:border-blue-600 focus:outline-none"
          />
          <p className="text-xs text-slate-500 tabular-nums">
            {wordContent.trim().split(/\s+/).filter(Boolean).length} words · {wordContent.length} characters
          </p>
        </div>
      )}

      {/* 2. Excel Spreadsheet Editor */}
      {activeTool === 'excel' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                Import .xlsx / .csv
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.[0]) handleImportExcel(e.target.files[0]);
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  setSheetRows((prev) => [...prev, Array(prev[0]?.length || 4).fill('')])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Row
              </button>
              <button
                type="button"
                onClick={() => setSheetRows((prev) => prev.map((r) => [...r, '']))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Column
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleExportExcel('xlsx')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Download className="w-3.5 h-3.5" />
                Download .xlsx
              </button>
              <button
                type="button"
                onClick={() => handleExportExcel('csv')}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Download .csv
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-500">
            Supports formulas like <code className="font-mono text-slate-800">=B2*C2</code> or{' '}
            <code className="font-mono text-slate-800">=SUM(D2:D4)</code> and English/Kannada Unicode text.
          </p>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full border-collapse text-xs tabular-nums">
              <thead>
                <tr className="bg-slate-100 text-slate-500">
                  <th className="w-10 border border-slate-200 py-1.5 text-center font-mono">#</th>
                  {(sheetRows[0] || []).map((_, cIdx) => (
                    <th key={cIdx} className="border border-slate-200 py-1.5 text-center font-mono">
                      {String.fromCharCode(65 + cIdx)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sheetRows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    <td className="border border-slate-200 bg-slate-50 text-center font-mono text-slate-400">
                      {rIdx + 1}
                    </td>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="border border-slate-200 p-0">
                        <input
                          type="text"
                          value={cell}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSheetRows((prev) =>
                              prev.map((r, ri) =>
                                ri === rIdx ? r.map((c, ci) => (ci === cIdx ? val : c)) : r
                              )
                            );
                          }}
                          className={`kannada-text w-full px-2.5 py-2 focus:bg-blue-50/40 focus:outline-none ${
                            rIdx === 0 ? 'font-semibold bg-slate-50' : ''
                          }`}
                        />
                        {cell.startsWith('=') && (
                          <div className="bg-emerald-50 px-2.5 py-0.5 text-[11px] font-mono text-emerald-800">
                            = {evaluateCell(cell)}
                          </div>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. PowerPoint Editor */}
      {activeTool === 'powerpoint' && currentSlide && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const nextSlide: SimpleSlide = {
                    id: `slide-${Date.now()}`,
                    title: `Slide ${slides.length + 1}`,
                    body: '• Add your bullet points here',
                    bgColor: '#FFFFFF',
                  };
                  setSlides((prev) => [...prev, nextSlide]);
                  setActiveSlideIdx(slides.length);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Slide
              </button>
              {slides.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setSlides((prev) => prev.filter((_, i) => i !== activeSlideIdx));
                    setActiveSlideIdx((i) => Math.max(0, i - 1));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Slide
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleExportPptx}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Download className="w-3.5 h-3.5" />
              Download .pptx ({slides.length} slides)
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Slide List */}
            <div className="lg:col-span-3 space-y-2">
              {slides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActiveSlideIdx(idx)}
                  className={`w-full text-left rounded-xl border p-3 transition-colors ${
                    idx === activeSlideIdx
                      ? 'border-blue-600 bg-blue-50/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <p className="text-[11px] font-mono text-slate-500">Slide {idx + 1}</p>
                  <p className="kannada-text mt-0.5 text-xs font-semibold text-slate-900 truncate">
                    {s.title || 'Untitled slide'}
                  </p>
                </button>
              ))}
            </div>

            {/* Slide Editor & Live Preview */}
            <div className="lg:col-span-9 space-y-4">
              <div
                style={{ backgroundColor: currentSlide.bgColor }}
                className={`rounded-xl border border-slate-300 p-8 min-h-[260px] flex flex-col justify-center ${
                  currentSlide.bgColor === '#0F172A' || currentSlide.bgColor === '#1E3A8A'
                    ? 'text-white'
                    : 'text-slate-900'
                }`}
              >
                <h3 className="kannada-text text-2xl font-bold">{currentSlide.title}</h3>
                <p className="kannada-text mt-4 whitespace-pre-wrap text-sm leading-relaxed opacity-90">
                  {currentSlide.body}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Slide Title
                  </label>
                  <input
                    type="text"
                    value={currentSlide.title}
                    onChange={(e) =>
                      setSlides((prev) =>
                        prev.map((s, i) =>
                          i === activeSlideIdx ? { ...s, title: e.target.value } : s
                        )
                      )
                    }
                    className="kannada-text w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Slide Background Theme
                  </label>
                  <div className="flex gap-2">
                    {['#FFFFFF', '#F1F5F9', '#0F172A', '#1E3A8A'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          setSlides((prev) =>
                            prev.map((s, i) =>
                              i === activeSlideIdx ? { ...s, bgColor: hex } : s
                            )
                          )
                        }
                        style={{ backgroundColor: hex }}
                        aria-label={`Set slide background ${hex}`}
                        className={`w-9 h-9 rounded-lg border-2 ${
                          currentSlide.bgColor === hex ? 'border-blue-600' : 'border-slate-300'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Slide Content (English or ಕನ್ನಡ)
                </label>
                <textarea
                  rows={5}
                  value={currentSlide.body}
                  onChange={(e) =>
                    setSlides((prev) =>
                      prev.map((s, i) =>
                        i === activeSlideIdx ? { ...s, body: e.target.value } : s
                      )
                    )
                  }
                  className="kannada-text w-full rounded-lg border border-slate-300 p-3 text-sm"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4–8. PDF & Image Tools */}
      {activeTool !== 'word' && activeTool !== 'excel' && activeTool !== 'powerpoint' && (
        <PdfAndImageTools activeTool={activeTool} />
      )}
    </div>
  );
};
