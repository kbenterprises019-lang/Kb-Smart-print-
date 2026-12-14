import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, FileText, Printer, X } from 'lucide-react';
import type { DocumentQuoteResult } from '../shared/pricing';
import { formatINR } from '../shared/pricing';
import type { PrintDocumentSettings } from '../shared/types';
import { type InspectedDocument, renderPdfPageToDataUrl } from '../utils/documentInspector';

interface DocumentPreviewModalProps {
  file: File;
  inspection: InspectedDocument;
  settings: PrintDocumentSettings;
  quote: DocumentQuoteResult;
  onClose: () => void;
}

export const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({
  file,
  inspection,
  settings,
  quote,
  onClose,
}) => {
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfImageUrl, setPdfImageUrl] = useState<string | null>(null);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [pdfErr, setPdfErr] = useState<string | null>(null);

  useEffect(() => {
    if (inspection.kind !== 'pdf') return;
    let cancelled = false;
    setLoadingPdf(true);
    setPdfErr(null);

    renderPdfPageToDataUrl(file, pdfPage, 1.35)
      .then((res) => {
        if (!cancelled) {
          setPdfImageUrl(res.dataUrl);
          setLoadingPdf(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPdfErr(err instanceof Error ? err.message : 'Unable to render PDF preview');
          setLoadingPdf(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [file, inspection.kind, pdfPage]);

  const isGrayscale = settings.colorMode === 'bw';
  const isLandscape = quote.resolvedOrientation === 'landscape';

  const nUpCols =
    settings.pagesPerSheet === 1
      ? 1
      : settings.pagesPerSheet === 2
        ? 2
        : settings.pagesPerSheet === 4
          ? 2
          : 3;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold text-slate-900">{file.name}</h3>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {settings.paperSize} · {settings.colorMode === 'bw' ? 'Black & White' : 'Colour'} ·{' '}
              {settings.sides === 'double' ? `Double-sided (${quote.resolvedDuplexEdge})` : 'Single-sided'} ·{' '}
              {quote.resolvedOrientation} · {settings.pagesPerSheet} per sheet
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sheet Preview Canvas */}
        <div className="flex-1 overflow-y-auto bg-slate-100 p-6 flex flex-col items-center justify-center">
          <div
            className={`relative bg-white shadow-md border border-slate-300 transition-all duration-200 overflow-hidden ${
              isLandscape ? 'w-full max-w-[640px] aspect-[1.414/1]' : 'w-full max-w-[460px] aspect-[1/1.414]'
            } ${isGrayscale ? 'grayscale' : ''}`}
          >
            {/* Duplex Binding Fold Guide */}
            {settings.sides === 'double' && (
              <div
                className={`pointer-events-none absolute z-10 border-dashed border-blue-500/60 ${
                  quote.resolvedDuplexEdge === 'long-edge'
                    ? 'inset-y-0 left-3 border-l-2'
                    : 'inset-x-0 top-3 border-t-2'
                }`}
              />
            )}

            <div className="h-full w-full p-5 flex flex-col justify-center">
              {inspection.kind === 'pdf' && (
                <>
                  {loadingPdf && (
                    <div className="flex flex-col items-center justify-center gap-2 text-slate-500 text-sm">
                      <FileText className="w-6 h-6 animate-pulse" />
                      <span>Rendering PDF page {pdfPage}…</span>
                    </div>
                  )}
                  {!loadingPdf && pdfErr && (
                    <p className="text-center text-sm text-amber-700">{pdfErr}</p>
                  )}
                  {!loadingPdf && pdfImageUrl && (
                    <div
                      className="grid gap-2 h-full w-full items-center justify-items-center"
                      style={{ gridTemplateColumns: `repeat(${nUpCols}, minmax(0, 1fr))` }}
                    >
                      {Array.from({ length: Math.min(settings.pagesPerSheet, quote.selectedPagesCount) }).map(
                        (_, idx) => (
                          <img
                            key={idx}
                            src={pdfImageUrl}
                            alt={`Preview page ${pdfPage + idx}`}
                            className="max-h-full max-w-full object-contain border border-slate-200"
                          />
                        )
                      )}
                    </div>
                  )}
                </>
              )}

              {inspection.kind === 'image' && inspection.imageUrl && (
                <img
                  src={inspection.imageUrl}
                  alt={file.name}
                  className="max-h-full max-w-full mx-auto object-contain"
                />
              )}

              {inspection.kind === 'word' && (
                <div className="h-full overflow-y-auto text-left text-xs leading-relaxed text-slate-800 space-y-2 p-2 kannada-text">
                  {(inspection.previewTextLines || []).map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
              )}

              {inspection.kind === 'excel' && (
                <div className="h-full overflow-auto">
                  <table className="w-full border-collapse text-[11px] text-slate-700 tabular-nums">
                    <tbody>
                      {(inspection.previewTableRows || []).map((row, rIdx) => (
                        <tr key={rIdx} className={rIdx === 0 ? 'bg-slate-100 font-semibold' : ''}>
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="border border-slate-200 px-2 py-1 truncate max-w-[110px]">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {inspection.kind === 'powerpoint' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 h-full overflow-y-auto p-1">
                  {(inspection.previewSlides || []).map((txt, sIdx) => (
                    <div
                      key={sIdx}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex flex-col justify-between"
                    >
                      <span className="text-[11px] font-mono text-slate-500">Slide {sIdx + 1}</span>
                      <p className="mt-2 text-xs text-slate-800 line-clamp-4">{txt}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* PDF Pagination Controls */}
          {inspection.kind === 'pdf' && inspection.totalPages > 1 && (
            <div className="mt-4 flex items-center gap-3">
              <button
                type="button"
                disabled={pdfPage <= 1}
                onClick={() => setPdfPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 min-h-[38px]"
              >
                <ChevronLeft className="w-4 h-4" />
                Prev
              </button>
              <span className="text-xs font-mono text-slate-600 tabular-nums">
                Page {pdfPage} of {inspection.totalPages}
              </span>
              <button
                type="button"
                disabled={pdfPage >= inspection.totalPages}
                onClick={() => setPdfPage((p) => Math.min(inspection.totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 min-h-[38px]"
              >
                Next
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Footer Info */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 bg-white px-6 py-4 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <Printer className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              Routed to <strong className="text-slate-900">{quote.routedPrinterName}</strong>
            </span>
          </div>
          <div className="font-mono font-semibold text-slate-900 tabular-nums">
            {quote.totalImpressions} {quote.totalImpressions === 1 ? 'page' : 'pages'} ·{' '}
            {formatINR(quote.lineTotal)}
          </div>
        </div>
      </div>
    </div>
  );
};
