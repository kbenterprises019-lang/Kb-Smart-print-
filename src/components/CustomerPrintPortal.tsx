import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  MapPin,
  MessageCircle,
  Presentation,
  Printer,
  QrCode,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { calculateDocumentQuote, calculateOrderTotals, formatINR } from '../shared/pricing';
import type {
  DuplexEdge,
  PageOrientation,
  PagesPerSheet,
  PaymentGatewaySettings,
  PricingRule,
  PrintDocumentSettings,
  PrintOrder,
  PromotionBanner,
  PublicBranch,
} from '../shared/types';
import { apiUrl, safeReadJson } from '../utils/api';
import { buildCombinedColourPdf, COLOUR_PHOTO_LAYOUTS, type ColourPhotoLayout } from '../utils/combinedColourPhotos';
import { type InspectedDocument, inspectUploadedFile } from '../utils/documentInspector';
import { AppDownloadModal } from './AppDownloadModal';
import { BranchQrModal } from './BranchQrModal';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { GoogleDriveModal, type ImportedDriveFileResult } from './GoogleDriveModal';
import { PWAInstallButton } from './PWAInstallButton';
import { PromotionsView } from './PromotionsView';

const MAX_UPLOAD_BYTES = 1024 * 1024 * 1024; // 1 GB per file
const CHUNKED_UPLOAD_THRESHOLD_BYTES = 4 * 1024 * 1024; // Use 2 MB chunked streaming for files > 4 MB

function formatSizeLabel(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface QueuedLocalDoc {
  clientId: string;
  file: File;
  displaySizeBytes?: number;
  stagedUploadId?: string;
  sourceLabel?: string;
  inspection: InspectedDocument;
  totalPages: number;
  settings: PrintDocumentSettings;
  combinedPhotos?: { originals: QueuedLocalDoc[]; layout: ColourPhotoLayout; automatic: boolean };
}

interface CustomerPrintPortalProps {
  branches: PublicBranch[];
  selectedBranchId: string;
  onSelectBranch: (branchId: string) => void;
  pricing: PricingRule;
  promotions: PromotionBanner[];
  paymentSettings: PaymentGatewaySettings;
  incomingShareId?: string | null;
  onShareConsumed?: () => void;
  onOpenFreeTools?: () => void;
  onOrderCreatedNavigateTrack: (orderId: string) => void;
  onPendingUploadsChange?: (pending: boolean) => void;
}

const BwIndicator: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" className={`${className} shrink-0`} aria-hidden="true">
    <circle cx="10" cy="10" r="8.5" fill="#ffffff" stroke="#0f172a" strokeWidth="2" />
    <path d="M10 1.5 A8.5 8.5 0 0 0 10 18.5 Z" fill="#0f172a" />
  </svg>
);

const ColorIndicator: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 20 20" className={`${className} shrink-0`} aria-hidden="true">
    <rect x="1.5" y="1.5" width="7.5" height="7.5" rx="2" fill="#06b6d4" />
    <rect x="11" y="1.5" width="7.5" height="7.5" rx="2" fill="#ec4899" />
    <rect x="1.5" y="11" width="7.5" height="7.5" rx="2" fill="#f59e0b" />
    <rect x="11" y="11" width="7.5" height="7.5" rx="2" fill="#2563eb" />
  </svg>
);

export const CustomerPrintPortal: React.FC<CustomerPrintPortalProps> = ({
  branches,
  selectedBranchId,
  onSelectBranch,
  pricing,
  promotions,
  paymentSettings,
  incomingShareId,
  onShareConsumed,
  onOpenFreeTools,
  onOrderCreatedNavigateTrack,
  onPendingUploadsChange,
}) => {
  // Configuration indicates a gateway connection, not a confirmed settlement.
  const automaticPaymentConfigured = paymentSettings.webhookConfigured || paymentSettings.providerApiConfigured;
  const bwFileInputRef = useRef<HTMLInputElement | null>(null);
  const colorFileInputRef = useRef<HTMLInputElement | null>(null);
  const [docs, setDocs] = useState<QueuedLocalDoc[]>([]);
  const [colourPhotoLayout, setColourPhotoLayout] = useState<ColourPhotoLayout | 'auto'>('auto');
  const [colourPhotoMode, setColourPhotoMode] = useState<'combine' | 'separate'>('combine');
  const [excludedColourPhotoIds, setExcludedColourPhotoIds] = useState<Set<string>>(new Set());
  const [combiningPhotos, setCombiningPhotos] = useState(false);
  const combiningRef = useRef(false);
  const inspectingRef = useRef(false);
  const [draggingSection, setDraggingSection] = useState<'bw' | 'color' | null>(null);
  const [inspectingSection, setInspectingSection] = useState<'bw' | 'color' | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);
  const [showBranchModal, setShowBranchModal] = useState(false);
  const [showAppModal, setShowAppModal] = useState(false);
  const [driveModalState, setDriveModalState] = useState<{ open: boolean; targetMode: 'bw' | 'color' }>({
    open: false,
    targetMode: 'bw',
  });
  const [sharedFiles, setSharedFiles] = useState<File[]>([]);
  const [loadingSharedFiles, setLoadingSharedFiles] = useState(false);

  // Checkout state
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ fileName: string; percent: number } | null>(
    null
  );

  // Created order payment panel
  const [createdOrder, setCreatedOrder] = useState<PrintOrder | null>(null);
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const paymentDialogRef = useRef<HTMLDialogElement | null>(null);
  const [createdUpiUri, setCreatedUpiUri] = useState<string>('');
  const [upiQrDataUrl, setUpiQrDataUrl] = useState<string>('');
  const [utrInput, setUtrInput] = useState('');
  const [utrMessage, setUtrMessage] = useState<string | null>(null);
  const [utrError, setUtrError] = useState<string | null>(null);
  const [submittingUtr, setSubmittingUtr] = useState(false);
  const [copiedVpa, setCopiedVpa] = useState(false);

  // Local selected files disappear on a hard refresh or a closed tab. Install
  // the browser's native warning only while unsaved work actually exists.
  const pendingUploads = docs.length > 0 || sharedFiles.length > 0 || loadingSharedFiles || !!inspectingSection || combiningPhotos || submittingOrder;
  useEffect(() => {
    onPendingUploadsChange?.(pendingUploads);
    if (!pendingUploads) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [pendingUploads, onPendingUploadsChange]);
  useEffect(() => () => onPendingUploadsChange?.(false), [onPendingUploadsChange]);

  const selectedBranch = useMemo(
    () => branches.find((b) => b.id === selectedBranchId) || branches[0],
    [branches, selectedBranchId]
  );

  useEffect(() => {
    let active = true;
    setUpiQrDataUrl('');
    if (createdUpiUri.startsWith('upi://pay?')) {
      // Use the server-provided payee, amount and order reference, never arbitrary local values.
      QRCode.toDataURL(createdUpiUri, { width: 320, margin: 4, errorCorrectionLevel: 'M' })
        .then((url) => { if (active) setUpiQrDataUrl(url); })
        .catch(() => { if (active) setUpiQrDataUrl(''); });
    }
    return () => { active = false; };
  }, [createdUpiUri]);

  useEffect(() => {
    const dialog = paymentDialogRef.current;
    if (!dialog) return;
    if (paymentDialogOpen && !dialog.open) dialog.showModal();
    if (!paymentDialogOpen && dialog.open) dialog.close();
  }, [paymentDialogOpen, createdOrder]);

  // Automatically pick up files shared directly from WhatsApp / Android Share Sheet
  useEffect(() => {
    if (!incomingShareId) return;
    let cancelled = false;
    setLoadingSharedFiles(true);

    (async () => {
      try {
        const metaRes = await fetch(
          apiUrl(`/api/share-target/${encodeURIComponent(incomingShareId)}`)
        );
        if (!metaRes.ok) return;
        const meta = await safeReadJson<{
          files: Array<{ index: number; name: string; mimeType: string }>;
        }>(metaRes);
        const fetched: File[] = [];
        for (const f of meta.files || []) {
          const blobRes = await fetch(
            apiUrl(`/api/share-target/${encodeURIComponent(incomingShareId)}/${f.index}`)
          );
          if (!blobRes.ok) continue;
          const blob = await blobRes.blob();
          fetched.push(new File([blob], f.name, { type: f.mimeType || blob.type }));
        }
        if (!cancelled && fetched.length > 0) {
          setSharedFiles(fetched);
        }
      } catch {
        // ignore transient share error
      } finally {
        fetch(apiUrl(`/api/share-target/${encodeURIComponent(incomingShareId)}`), {
          method: 'DELETE',
        }).catch(() => {});
        if (!cancelled) {
          setLoadingSharedFiles(false);
          onShareConsumed?.();
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [incomingShareId, onShareConsumed]);

  const activePromoDiscount = useMemo(() => {
    const code = promoCodeInput.trim().toUpperCase();
    if (!code) return 0;
    const found = promotions.find(
      (p) => p.isActive && p.discountCode && p.discountCode.toUpperCase() === code
    );
    return found ? found.discountPercent : 0;
  }, [promoCodeInput, promotions]);

  const docsWithQuotes = useMemo(
    () =>
      docs.map((doc) => ({
        doc,
        quote: calculateDocumentQuote(doc.totalPages, doc.settings, pricing),
      })),
    [docs, pricing]
  );

  const docQuotes = useMemo(() => docsWithQuotes.map((item) => item.quote), [docsWithQuotes]);

  const bwItems = useMemo(
    () => docsWithQuotes.filter((item) => item.doc.settings.colorMode === 'bw'),
    [docsWithQuotes]
  );

  const colorItems = useMemo(
    () => docsWithQuotes.filter((item) => item.doc.settings.colorMode === 'color'),
    [docsWithQuotes]
  );

  const bwSummary = useMemo(
    () => ({
      count: bwItems.length,
      pages: bwItems.reduce((acc, item) => acc + item.quote.totalImpressions, 0),
      subtotal: Number(bwItems.reduce((acc, item) => acc + item.quote.lineTotal, 0).toFixed(2)),
    }),
    [bwItems]
  );

  const eligibleColourPhotos = useMemo(() => colorItems.map(item => item.doc).filter(doc =>
    doc.inspection.kind === 'image' && !doc.stagedUploadId && doc.file.size > 0 && /\.(jpe?g|png|webp)$/i.test(doc.file.name)
  ), [colorItems]);
  const chosenColourPhotos = eligibleColourPhotos.filter(doc => !excludedColourPhotoIds.has(doc.clientId));
  const automaticColourGroup = colorItems.find(item => item.doc.combinedPhotos?.automatic)?.doc;
  const pendingGroupOriginals = colourPhotoMode === 'combine' && automaticColourGroup && chosenColourPhotos.length
    ? automaticColourGroup.combinedPhotos!.originals : [];
  const pendingColourCount = chosenColourPhotos.length + pendingGroupOriginals.length;
  const resolveColourLayout = (count: number, selected: ColourPhotoLayout | 'auto' = colourPhotoLayout): ColourPhotoLayout =>
    selected === 'auto' ? COLOUR_PHOTO_LAYOUTS.find(n => n >= count) || 16 : selected;
  const colourPhotoSheets = Math.ceil(pendingColourCount / resolveColourLayout(pendingColourCount));
  const colourCombinationPending = colourPhotoMode === 'combine' && chosenColourPhotos.length > 0 && pendingColourCount >= 2;
  const colourGroupSettings: PrintDocumentSettings = {
    paperSize: 'A4', colorMode: 'color', sides: 'single', orientation: 'portrait',
    detectedOrientation: 'portrait', duplexEdge: 'auto', copies: 1, pageRange: 'all', pagesPerSheet: 1,
  };
  const colourGroupPrice = colourPhotoSheets > 0 ? calculateDocumentQuote(colourPhotoSheets, pendingGroupOriginals.length && automaticColourGroup ? { ...automaticColourGroup.settings, pageRange: 'all', pagesPerSheet: 1 } : colourGroupSettings, pricing).lineTotal : 0;

  const colorSummary = useMemo(
    () => ({
      count: colorItems.length,
      pages: colorItems.reduce((acc, item) => acc + item.quote.totalImpressions, 0),
      subtotal: Number(colorItems.reduce((acc, item) => acc + item.quote.lineTotal, 0).toFixed(2)),
    }),
    [colorItems]
  );

  const totals = useMemo(
    () => calculateOrderTotals(docQuotes, pricing, activePromoDiscount),
    [docQuotes, pricing, activePromoDiscount]
  );

  const isLocalColourPhoto = (doc: QueuedLocalDoc) => doc.settings.colorMode === 'color' &&
    doc.inspection.kind === 'image' && !doc.stagedUploadId && doc.file.size > 0 && /\.(jpe?g|png|webp)$/i.test(doc.file.name);

  const prepareColourGroup = async (
    originals: QueuedLocalDoc[], layout: ColourPhotoLayout, automatic: boolean, existing?: QueuedLocalDoc
  ): Promise<QueuedLocalDoc> => {
    const { file, pageCount } = await buildCombinedColourPdf(originals.map(doc => doc.file), layout);
    if (pageCount !== Math.ceil(originals.length / layout)) throw new Error('Combined A4 sheet count could not be verified.');
    return {
      clientId: existing?.clientId || crypto.randomUUID(), file,
      inspection: { kind: 'pdf', totalPages: pageCount, detectedOrientation: 'portrait' },
      totalPages: pageCount,
      sourceLabel: `${originals.length} photos · ${layout}-in-1 · ${pageCount} A4 ${pageCount === 1 ? 'sheet' : 'sheets'}`,
      settings: existing ? { ...existing.settings, paperSize: 'A4', orientation: 'portrait', detectedOrientation: 'portrait', pagesPerSheet: 1, pageRange: 'all' } : { ...colourGroupSettings },
      combinedPhotos: { originals, layout, automatic },
    };
  };

  const replaceColourSelection = (queue: QueuedLocalDoc[], selected: QueuedLocalDoc[], grouped: QueuedLocalDoc) => {
    const ids = new Set(selected.map(doc => doc.clientId));
    const next: QueuedLocalDoc[] = [];
    let inserted = false;
    for (const doc of queue) {
      if (ids.has(doc.clientId)) {
        if (!inserted) { next.push(grouped); inserted = true; }
      } else next.push(doc);
    }
    if (!inserted) next.push(grouped);
    return next;
  };

  const handleFilesSelected = async (
    fileList: FileList | File[],
    targetColorMode: 'bw' | 'color'
  ) => {
    if (combiningRef.current || inspectingRef.current || submittingOrder) return;
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const allowed = /\.(pdf|doc|docx|xls|xlsx|ppt|pptx|jpg|jpeg|png|webp)$/i;
    const rejected = files.filter((f) => !allowed.test(f.name) || f.size > MAX_UPLOAD_BYTES);
    if (rejected.length > 0) {
      setUploadError(
        `Skipped unsupported or >1 GB file(s): ${rejected.map((f) => f.name).join(', ')}`
      );
    } else {
      setUploadError(null);
    }

    const valid = files.filter((f) => allowed.test(f.name) && f.size <= MAX_UPLOAD_BYTES);
    if (valid.length === 0) return;

    inspectingRef.current = true;
    setInspectingSection(targetColorMode);
    try {
      const inspectedList: QueuedLocalDoc[] = [];
      for (const file of valid) {
        const inspection = await inspectUploadedFile(file);
        inspectedList.push({
          clientId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          inspection,
          totalPages: inspection.totalPages,
          settings: {
            paperSize: 'A4',
            colorMode: targetColorMode,
            sides: inspection.totalPages > 1 && inspection.kind !== 'image' ? 'double' : 'single',
            orientation: 'auto',
            detectedOrientation: inspection.detectedOrientation,
            duplexEdge: 'auto',
            copies: 1,
            pageRange: 'all',
            pagesPerSheet: 1,
          },
        });
      }
      if (targetColorMode === 'color' && colourPhotoMode === 'combine') {
        const newPhotos = inspectedList.filter(isLocalColourPhoto);
        const oldPhotos = [...chosenColourPhotos];
        const existing = automaticColourGroup;
        const originals = [...(existing?.combinedPhotos?.originals || []), ...oldPhotos, ...newPhotos];
        if (newPhotos.length > 0 && originals.length >= 2) {
          combiningRef.current = true;
          setCombiningPhotos(true);
          try {
            const grouped = await prepareColourGroup(originals, resolveColourLayout(originals.length), true, existing);
            const selected = [...oldPhotos, ...newPhotos, ...(existing ? [existing] : [])];
            setDocs(prev => {
              if (!oldPhotos.every(doc => prev.includes(doc)) || (existing && !prev.includes(existing)))
                return [...prev, ...inspectedList].slice(0, 20);
              return replaceColourSelection([...prev, ...inspectedList], selected, grouped).slice(0, 20);
            });
            return;
          } catch (err) {
            setUploadError((err instanceof Error ? err.message : 'Could not combine photos.') + ' Photos remain separate; combine again or explicitly choose Print separately.');
          } finally {
            combiningRef.current = false;
            setCombiningPhotos(false);
          }
        }
      }
      setDocs((prev) => [...prev, ...inspectedList].slice(0, 20));
    } finally {
      inspectingRef.current = false;
      setInspectingSection(null);
    }
  };

  const combineColourPhotos = async () => {
    if (combiningRef.current || inspectingRef.current || submittingOrder || chosenColourPhotos.length === 0 || pendingColourCount < 2) return;
    combiningRef.current = true;
    setCombiningPhotos(true);
    setUploadError(null);
    const existing = colourPhotoMode === 'combine' ? automaticColourGroup : undefined;
    const selected = [...chosenColourPhotos, ...(existing ? [existing] : [])];
    const originals = [...(existing?.combinedPhotos?.originals || []), ...chosenColourPhotos];
    try {
      const grouped = await prepareColourGroup(originals, resolveColourLayout(originals.length), colourPhotoMode === 'combine', existing);
      setDocs(prev => selected.every(doc => prev.includes(doc)) ? replaceColourSelection(prev, selected, grouped) : prev);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not combine photos. Your originals are unchanged.');
    } finally {
      combiningRef.current = false;
      setCombiningPhotos(false);
    }
  };

  const relayoutColourGroup = async (group: QueuedLocalDoc, layout: ColourPhotoLayout, syncGlobal = true) => {
    if (!group.combinedPhotos || group.combinedPhotos.layout === layout || combiningRef.current || inspectingRef.current || submittingOrder) return;
    combiningRef.current = true;
    setCombiningPhotos(true);
    setUploadError(null);
    try {
      const updated = await prepareColourGroup(group.combinedPhotos.originals, layout, group.combinedPhotos.automatic, group);
      setDocs(prev => prev.map(doc => doc === group ? updated : doc));
      if (group.combinedPhotos.automatic && syncGlobal) setColourPhotoLayout(layout);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not change the combined layout.');
    } finally {
      combiningRef.current = false;
      setCombiningPhotos(false);
    }
  };

  const undoColourPhotoGroup = (clientId: string) => {
    if (combiningRef.current || submittingOrder) return;
    const group = docs.find(doc => doc.clientId === clientId);
    if (!group?.combinedPhotos) return;
    if (docs.length - 1 + group.combinedPhotos.originals.length > 20) {
      setUploadError('Remove other files before separating the combined photos (20-file limit).');
      return;
    }
    setColourPhotoMode('separate');
    setDocs(prev => prev.flatMap(doc => doc.clientId === clientId ? group.combinedPhotos!.originals : [doc]));
  };

  const updateDocSettings = (clientId: string, patch: Partial<PrintDocumentSettings>) => {
    if (combiningRef.current) return;
    setDocs((prev) =>
      prev.map((d) =>
        d.clientId === clientId ? { ...d, settings: { ...d.settings, ...patch, ...(d.combinedPhotos ? { paperSize: 'A4' as const, orientation: 'portrait' as const, pagesPerSheet: 1 as const } : (d.inspection.kind === 'image' && (patch.colorMode || d.settings.colorMode) === 'color') ? { pagesPerSheet: 1 as const } : {}) } } : d
      )
    );
  };

  const bulkSidesState = useMemo<'single' | 'double' | 'mixed'>(() => {
    if (docs.length === 0) return 'single';
    if (docs.every((d) => d.settings.sides === 'single')) return 'single';
    if (docs.every((d) => d.settings.sides === 'double')) return 'double';
    return 'mixed';
  }, [docs]);

  const applySidesToAllDocs = (sides: 'single' | 'double') => {
    if (combiningRef.current) return;
    setDocs((prev) =>
      prev.map((d) => ({
        ...d,
        settings: { ...d.settings, sides },
      }))
    );
  };

  const updateDocPageCount = (clientId: string, pages: number) => {
    if (combiningRef.current) return;
    const safe = Math.max(1, Math.min(2000, Math.floor(pages || 1)));
    setDocs((prev) =>
      prev.map((d) => (d.clientId === clientId ? { ...d, totalPages: safe } : d))
    );
  };

  const removeDoc = (clientId: string) => {
    if (combiningRef.current || submittingOrder) return;
    const targetDoc = docs.find(doc => doc.clientId === clientId);
    if (!targetDoc || !window.confirm('Are you sure you want to remove this uploaded document?')) return;
    setDocs((prev) => {
      const target = prev.find((d) => d.clientId === clientId);
      if (target?.inspection.imageUrl) {
        URL.revokeObjectURL(target.inspection.imageUrl);
      }
      target?.combinedPhotos?.originals.forEach(doc => {
        if (doc.inspection.imageUrl) URL.revokeObjectURL(doc.inspection.imageUrl);
      });
      return prev.filter((d) => d.clientId !== clientId);
    });
  };

  const handleDriveImportComplete = async (imported: ImportedDriveFileResult) => {
    if (combiningRef.current) { setUploadError('Please wait for the photo group to finish before importing more files.'); return; }
    setUploadError(null);
    if (imported.file) {
      await handleFilesSelected([imported.file], imported.targetColorMode);
      return;
    }
    if (imported.stagedUpload) {
      const s = imported.stagedUpload;
      const lower = s.originalName.toLowerCase();
      const kind: InspectedDocument['kind'] = lower.endsWith('.pdf')
        ? 'pdf'
        : /\.(jpg|jpeg|png|webp)$/.test(lower)
          ? 'image'
          : /\.(doc|docx)$/.test(lower)
            ? 'word'
            : /\.(xls|xlsx)$/.test(lower)
              ? 'excel'
              : /\.(ppt|pptx)$/.test(lower)
                ? 'powerpoint'
                : 'other';

      const placeholderFile = new File([], s.originalName, { type: s.mimeType });
      const newItem: QueuedLocalDoc = {
        clientId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file: placeholderFile,
        displaySizeBytes: s.sizeBytes,
        stagedUploadId: s.stagedUploadId,
        sourceLabel: 'Google Drive (Cloud Streamed)',
        inspection: {
          kind,
          totalPages: 1,
          detectedOrientation: kind === 'powerpoint' ? 'landscape' : 'portrait',
          previewTextLines: [
            `Imported directly from Google Drive (${formatSizeLabel(s.sizeBytes)}). Confirm total page count before checkout.`,
          ],
        },
        totalPages: 1,
        settings: {
          paperSize: 'A4',
          colorMode: imported.targetColorMode,
          sides: 'single',
          orientation: 'auto',
          detectedOrientation: kind === 'powerpoint' ? 'landscape' : 'portrait',
          duplexEdge: 'auto',
          copies: 1,
          pageRange: 'all',
          pagesPerSheet: 1,
        },
      };
      setDocs((prev) => [...prev, newItem].slice(0, 20));
    }
  };

  const uploadFileInChunks = async (file: File): Promise<string> => {
    setUploadProgress({ fileName: file.name, percent: 1 });
    const initRes = await fetch(apiUrl('/api/uploads/init'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        totalSize: file.size,
      }),
    });
    const initData = await safeReadJson<{
      uploadId?: string;
      chunkSize?: number;
      error?: string;
    }>(initRes);
    if (!initRes.ok || !initData.uploadId) {
      throw new Error(initData.error || `Could not start large upload for ${file.name}.`);
    }

    const uploadId: string = initData.uploadId;
    const chunkSize: number = initData.chunkSize || 2 * 1024 * 1024;
    let offset = 0;

    while (offset < file.size) {
      const end = Math.min(offset + chunkSize, file.size);
      const chunkBlob = file.slice(offset, end);
      let chunkUploaded = false;
      let lastChunkErr: Error | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const chunkRes = await fetch(apiUrl(`/api/uploads/${encodeURIComponent(uploadId)}/chunk`), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/octet-stream',
              'X-Chunk-Offset': String(offset),
            },
            body: chunkBlob,
          });
          const chunkData = await safeReadJson<{ error?: string }>(chunkRes);
          if (!chunkRes.ok) {
            throw new Error(chunkData.error || `Failed while uploading ${file.name}.`);
          }
          chunkUploaded = true;
          break;
        } catch (err) {
          lastChunkErr = err instanceof Error ? err : new Error(`Failed while uploading ${file.name}.`);
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          }
        }
      }
      if (!chunkUploaded) {
        throw lastChunkErr || new Error(`Failed while uploading ${file.name}.`);
      }
      offset = end;
      setUploadProgress({
        fileName: file.name,
        percent: Math.min(99, Math.round((offset / file.size) * 100)),
      });
    }

    const doneRes = await fetch(apiUrl(`/api/uploads/${encodeURIComponent(uploadId)}/complete`), {
      method: 'POST',
    });
    const doneData = await safeReadJson<{ stagedUploadId?: string; error?: string }>(doneRes);
    if (!doneRes.ok || !doneData.stagedUploadId) {
      throw new Error(doneData.error || `Could not finalize upload for ${file.name}.`);
    }
    setUploadProgress({ fileName: file.name, percent: 100 });
    return doneData.stagedUploadId;
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBranch || combiningRef.current || inspectingRef.current) return;
    if (colourCombinationPending) { setUploadError('Combine the selected photos into A4 sheets before paying, or choose Print separately.'); return; }
    if (docs.length === 0) {
      setUploadError('Please upload at least one document to print.');
      return;
    }
    const invalidRange = docQuotes.find((q) => q.rangeError);
    if (invalidRange) {
      setUploadError(invalidRange.rangeError);
      return;
    }

    setUploadError(null);
    setSubmittingOrder(true);
    setUploadProgress(null);
    try {
      const formData = new FormData();
      const resolvedItemMetas: Array<{
        clientId: string;
        totalPages: number;
        stagedUploadId?: string;
        settings: PrintDocumentSettings;
      }> = [];
      let multipartBytes = 0;
      const MAX_TOTAL_MULTIPART_BYTES = 8 * 1024 * 1024;

      for (const item of docs) {
        if (item.stagedUploadId) {
          resolvedItemMetas.push({
            clientId: item.clientId,
            totalPages: item.totalPages,
            stagedUploadId: item.stagedUploadId,
            settings: item.settings,
          });
        } else if (
          item.file.size > CHUNKED_UPLOAD_THRESHOLD_BYTES ||
          multipartBytes + item.file.size > MAX_TOTAL_MULTIPART_BYTES
        ) {
          const stagedId = await uploadFileInChunks(item.file);
          resolvedItemMetas.push({
            clientId: item.clientId,
            totalPages: item.totalPages,
            stagedUploadId: stagedId,
            settings: item.settings,
          });
        } else {
          multipartBytes += item.file.size;
          formData.append('files', item.file);
          resolvedItemMetas.push({
            clientId: item.clientId,
            totalPages: item.totalPages,
            settings: item.settings,
          });
        }
      }

      formData.append(
        'metadata',
        JSON.stringify({
          branchId: selectedBranch.id,
          promoCode: promoCodeInput.trim(),
          items: resolvedItemMetas,
        })
      );

      const res = await fetch(apiUrl('/api/orders'), {
        method: 'POST',
        body: formData,
      });
      const data = await safeReadJson<{ order?: PrintOrder; upiUri?: string; error?: string }>(res);
      if (!res.ok || !data.order) {
        throw new Error(data.error || 'Could not create print order.');
      }

      setUpiQrDataUrl('');
      setCreatedOrder(data.order);
      setCreatedUpiUri(data.upiUri || '');
      setPaymentDialogOpen(true);
      setUtrInput('');
      setUtrMessage(null);
      setUtrError(null);
      setDocs([]);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Order creation failed.');
    } finally {
      setSubmittingOrder(false);
      setUploadProgress(null);
    }
  };

  const handleUtrSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createdOrder) return;
    setSubmittingUtr(true);
    setUtrError(null);
    setUtrMessage(null);
    try {
      const res = await fetch(
        apiUrl(`/api/orders/${encodeURIComponent(createdOrder.id)}/submit-utr`),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ utr: utrInput }),
        }
      );
      const data = await safeReadJson<{ order?: PrintOrder; message?: string; error?: string }>(res);
      if (!res.ok || !data.order) throw new Error(data.error || 'Could not submit UTR reference.');
      setCreatedOrder(data.order);
      setUtrMessage(data.message || 'UTR submitted for bank verification.');
    } catch (err) {
      setUtrError(err instanceof Error ? err.message : 'Unable to submit UTR.');
    } finally {
      setSubmittingUtr(false);
    }
  };

  const previewTarget = useMemo(() => {
    if (!previewDocId) return null;
    const idx = docs.findIndex((d) => d.clientId === previewDocId);
    if (idx === -1) return null;
    return { doc: docs[idx], quote: docQuotes[idx] };
  }, [previewDocId, docs, docQuotes]);

  const getFileIcon = (kind: InspectedDocument['kind']) => {
    if (kind === 'image') return <ImageIcon className="w-5 h-5 text-blue-600" />;
    if (kind === 'excel') return <FileSpreadsheet className="w-5 h-5 text-emerald-700" />;
    if (kind === 'powerpoint') return <Presentation className="w-5 h-5 text-amber-700" />;
    return <FileText className="w-5 h-5 text-slate-700" />;
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 space-y-8">
      {/* Workspace Toolbar: Branch Selector, Printer Capabilities, and PWA Install */}
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
            <span className="font-mono font-semibold text-blue-700">
              {selectedBranch?.code || 'KB-MAIN'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" />
              {selectedBranch?.name || 'KB Smart Print'}
            </span>
            <span aria-hidden="true">·</span>
            <span
              className={
                selectedBranch?.agentStatus === 'online'
                  ? 'font-medium text-emerald-700'
                  : 'font-medium text-amber-700'
              }
            >
              {selectedBranch?.agentStatus === 'online'
                ? 'Shop Print Agent Online'
                : 'Shop PC Offline — 24/7 Cloud Queue Active'}
            </span>
          </div>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Smart Document Printing
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Upload PDF, Word, Excel, PowerPoint, or images, set individual print options for each
            file, pay once via UPI, and track payment verification and the print queue.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowBranchModal(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors min-h-[40px] whitespace-nowrap"
          >
            <QrCode className="w-4 h-4 text-blue-600" />
            Branch &amp; QR
          </button>
          <PWAInstallButton
            branchCode={selectedBranch?.code}
            branchName={selectedBranch?.name}
            onOpenFreeTools={onOpenFreeTools}
          />
          <button
            type="button"
            onClick={() => setDriveModalState({ open: true, targetMode: 'bw' })}
            className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 transition-colors min-h-[40px] whitespace-nowrap"
          >
            <FolderOpen className="w-3.5 h-3.5 text-blue-600" />
            Google Drive (1 GB)
          </button>
          {onOpenFreeTools && (
            <button
              type="button"
              onClick={onOpenFreeTools}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors min-h-[40px] whitespace-nowrap"
            >
              <Wrench className="w-3.5 h-3.5 text-blue-600" />
              Free Tools
            </button>
          )}
        </div>
      </section>

      {/* Incoming WhatsApp / Android Share Target Files Banner */}
      {(loadingSharedFiles || sharedFiles.length > 0) && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {loadingSharedFiles
                  ? 'Importing files shared from WhatsApp…'
                  : `${sharedFiles.length} file(s) received from WhatsApp / Share`}
              </h2>
              {sharedFiles.length > 0 && (
                <p className="mt-0.5 text-xs text-slate-700">
                  {sharedFiles.map((f) => f.name).join(', ')} — choose how you want to print them:
                </p>
              )}
            </div>
          </div>

          {sharedFiles.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  const files = sharedFiles;
                  setSharedFiles([]);
                  await handleFilesSelected(files, 'bw');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 min-h-[38px]"
              >
                <BwIndicator className="w-3.5 h-3.5" />
                Add to Black &amp; White
              </button>
              <button
                type="button"
                onClick={async () => {
                  const files = sharedFiles;
                  setSharedFiles([]);
                  await handleFilesSelected(files, 'color');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 min-h-[38px]"
              >
                <ColorIndicator className="w-3.5 h-3.5" />
                Add to Colour
              </button>
              <button
                type="button"
                onClick={() => setSharedFiles([])}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 min-h-[38px]"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>
      )}

      {/* Offline Queue Reassurance Notice */}
      {selectedBranch && selectedBranch.agentStatus === 'offline' && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-sm text-amber-900 flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-700" />
          <div>
            <strong className="font-semibold">Shop computer is currently offline.</strong> You can prepare documents and orders 24/7. Printing is delayed until the shop computer and print service are available. Please confirm pickup timing with the shop before paying.
          </div>
        </div>
      )}

      {!automaticPaymentConfigured && (
        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-sm text-amber-900 flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-700" />
          <p><strong>Automatic UPI verification is not connected.</strong> You can prepare an order, but please confirm payment with the shop before transferring money. A UTR submission alone does not confirm payment or start printing.</p>
        </div>
      )}

      {/* Keep payment accessible after closing the overlay without creating another order. */}
      {createdOrder && !paymentDialogOpen && (
        <section className="rounded-2xl border border-blue-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-slate-900">Order {createdOrder.id}</p>
            <p className="text-sm text-slate-600">Payment status and order details</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setPaymentDialogOpen(true)} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
              <QrCode className="w-4 h-4" /> Open Scan &amp; Pay
            </button>
            <button type="button" onClick={() => onOrderCreatedNavigateTrack(createdOrder.id)} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700">Track Order</button>
          </div>
        </section>
      )}
      {createdOrder && (
        <dialog ref={paymentDialogRef} aria-labelledby="payment-dialog-title"
          onCancel={(event) => { event.preventDefault(); setPaymentDialogOpen(false); }}
          onClose={() => setPaymentDialogOpen(false)}
          className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-4xl max-h-[calc(100dvh_-_2rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 sm:p-7 text-slate-900 shadow-xl backdrop:bg-slate-950/60">
          <header className="flex items-center justify-between gap-4 pb-4 mb-4 border-b border-slate-200">
            <h2 id="payment-dialog-title" className="flex items-center gap-2 text-xl font-bold"><QrCode className="w-5 h-5 text-blue-600" /> Scan &amp; Pay</h2>
            <button type="button" aria-label="Close payment popup" onClick={() => setPaymentDialogOpen(false)} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"><X className="w-5 h-5" /></button>
          </header>
          {(!automaticPaymentConfigured || branches.find((branch) => branch.id === createdOrder.branchId)?.agentStatus === 'offline') && (
            <p role="status" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              {!automaticPaymentConfigured && 'Automatic payment verification is not connected. Confirm with the shop before paying. '}
              {branches.find((branch) => branch.id === createdOrder.branchId)?.agentStatus === 'offline' && 'Shop PC is offline. Confirm pickup timing before paying. '}
              If you already paid, do not pay again.
            </p>
          )}
          <div className="flex flex-col lg:flex-row gap-5 justify-between">
            <div className="space-y-4 max-w-xl">
              <div className="flex items-center gap-2 text-emerald-700 text-sm font-semibold">
                <CheckCircle2 className="w-5 h-5" />
                <span>Order Created — Awaiting Verified UPI Payment</span>
              </div>

              <div>
                <p className="text-xs text-slate-500">Unique Order ID</p>
                <p className="mt-0.5 text-2xl font-mono font-bold text-slate-900 tabular-nums">
                  {createdOrder.id}
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 border-y border-slate-200 py-4 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Total Payable</p>
                  <p className="mt-0.5 font-mono font-bold text-slate-900 tabular-nums">
                    {formatINR(createdOrder.totalAmount)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Documents</p>
                  <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                    {createdOrder.documents.length} file(s)
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Pickup Branch</p>
                  <p className="mt-0.5 font-semibold text-slate-900">{createdOrder.branchName}</p>
                </div>
              </div>

              <div className="space-y-2 text-sm text-slate-700">
                <p>
                  Pay <strong className="font-mono tabular-nums">{formatINR(createdOrder.totalAmount)}</strong>{' '}
                  via Google Pay, PhonePe, Paytm, or BHIM UPI to:
                </p>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">{paymentSettings.bankName}</p>
                    <p className="font-mono text-sm font-semibold text-slate-900 truncate">
                      {createdOrder.payment.upiVpa}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(createdOrder.payment.upiVpa);
                      setCopiedVpa(true);
                      window.setTimeout(() => setCopiedVpa(false), 2000);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedVpa ? 'Copied' : 'Copy UPI ID'}
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <ShieldCheck className="w-4 h-4 text-blue-600" />
                  <span>Verified Payment Release Policy</span>
                </div>
                <p>
                  Jobs are never released based solely on screenshots or unverified claims. Submit your UTR after paying once. {automaticPaymentConfigured ? 'We will wait for verified settlement from the payment provider.' : 'Automatic verification is unavailable; the shop must confirm receipt in its bank account.'} Do not pay again while verification is pending.
                </p>
              </div>

              <form onSubmit={handleUtrSubmit} className="space-y-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Submit UPI Transaction Reference / UTR (for bank verification)
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    required
                    minLength={8}
                    value={utrInput}
                    onChange={(e) => setUtrInput(e.target.value)}
                    placeholder="Enter 12-digit UPI UTR / RRN"
                    className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submittingUtr}
                    className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    {submittingUtr ? 'Submitting…' : 'Submit UTR'}
                  </button>
                </div>
                {utrMessage && <p className="text-xs font-medium text-emerald-700">{utrMessage}</p>}
                {utrError && <p className="text-xs font-medium text-red-600">{utrError}</p>}
              </form>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onOrderCreatedNavigateTrack(createdOrder.id)}
                  className="rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
                >
                  Track Order {createdOrder.id}
                </button>
                <button
                  type="button"
                  onClick={() => { setPaymentDialogOpen(false); setCreatedOrder(null); setCreatedUpiUri(''); setUpiQrDataUrl(''); }}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  Start Another Print Order
                </button>
              </div>
            </div>

            {/* Scannable UPI QR */}
            <div className="order-first lg:order-last flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5 lg:w-80 shrink-0">
              <p className="text-sm font-semibold text-slate-700">Scan with any UPI app</p>
              <p className="mt-1 font-mono font-bold text-3xl text-slate-900 tabular-nums">{formatINR(createdOrder.totalAmount)}</p>
              {upiQrDataUrl ? (
                <img
                  src={upiQrDataUrl}
                  alt="Scan this UPI payment QR code with another device"
                  className="mt-3 w-full max-w-[260px] aspect-square rounded-xl border border-slate-200 bg-white"
                />
              ) : (
                <div className="mt-3 w-full max-w-[260px] aspect-square rounded-xl border border-slate-200 bg-white flex items-center justify-center p-4 text-sm text-center text-slate-500">
                  {createdUpiUri.startsWith('upi://pay?') ? 'Preparing QR… If unavailable, use the UPI ID or app link.' : 'Payment QR unavailable. Contact the shop before paying.'}
                </div>
              )}
              <p className="mt-3 text-center text-xs text-slate-500">
                Order Ref: <span className="font-mono text-slate-800">{createdOrder.id}</span>
              </p>
              {createdUpiUri.startsWith('upi://pay?') && (
                <a href={createdUpiUri} className="mt-3 inline-flex items-center justify-center gap-2 w-full rounded-lg bg-blue-600 px-3 py-3 text-sm font-semibold text-white hover:bg-blue-700">
                  <Smartphone className="w-4 h-4" /> Pay using UPI app
                </a>
              )}
              <p className="mt-2 text-center text-xs text-slate-500">On a phone, open your UPI app directly. On a computer, scan the QR with your phone. Pay only once.</p>
            </div>
          </div>
        </dialog>
      )}

      {/* Main Smart Print Workspace: Side-by-Side Black & White and Colour Sections */}
      <div className="space-y-6">
        {uploadError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {uploadError}
          </div>
        )}

          {/* Single Top Control for Double-Sided / Single-Sided across Multiple Documents */}
          {docs.length > 1 && (
            <div className="rounded-2xl border border-blue-200 bg-blue-50/60 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    Print Sides for All {docs.length} Documents
                  </h3>
                  {bulkSidesState === 'mixed' && (
                    <span className="text-xs font-medium text-slate-500">· Mixed</span>
                  )}
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Apply Single-Sided or Double-Sided printing to all selected files at once.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white border border-slate-200 shrink-0 sm:w-72">
                <button
                  type="button"
                  onClick={() => applySidesToAllDocs('single')}
                  className={`rounded-lg py-2 px-3 text-xs font-semibold transition-colors min-h-[38px] ${
                    bulkSidesState === 'single'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Single-Sided
                </button>
                <button
                  type="button"
                  onClick={() => applySidesToAllDocs('double')}
                  className={`rounded-lg py-2 px-3 text-xs font-semibold transition-colors min-h-[38px] ${
                    bulkSidesState === 'double'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Double-Sided
                </button>
              </div>
            </div>
          )}

          {/* Hidden File Inputs for Each Section */}
          <input
            ref={bwFileInputRef}
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.webp"
            onChange={(e) => {
              if (e.target.files) handleFilesSelected(e.target.files, 'bw');
              e.target.value = '';
            }}
            className="hidden"
          />
          <input
            ref={colorFileInputRef}
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.webp"
            onChange={(e) => {
              if (e.target.files) handleFilesSelected(e.target.files, 'color');
              e.target.value = '';
            }}
            className="hidden"
          />

          {/* Side-by-Side Black & White and Colour Printing Sections */}
          <div
            className={
              docs.length === 0
                ? 'grid grid-cols-2 gap-3 sm:gap-6 items-start'
                : 'grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6 items-start'
            }
          >
            {(
              [
                {
                  mode: 'bw' as const,
                  title: 'Black & White',
                  subtitle: 'Canon imageRUNNER ADVANCE 6575 III · A4 & A3',
                  items: bwItems,
                  summary: bwSummary,
                  inputRef: bwFileInputRef,
                },
                {
                  mode: 'color' as const,
                  title: 'Colour Printing',
                  subtitle: 'Epson L3110 · Vivid A4 Colour & Photos',
                  items: colorItems,
                  summary: colorSummary,
                  inputRef: colorFileInputRef,
                },
              ] as const
            ).map((section) => {
              const isColor = section.mode === 'color';
              const isSectionDragging = draggingSection === section.mode;
              const isSectionInspecting = inspectingSection === section.mode;

              return (
                <section
                  key={section.mode}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDraggingSection(section.mode);
                  }}
                  onDragLeave={() => setDraggingSection(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDraggingSection(null);
                    if (e.dataTransfer.files) {
                      handleFilesSelected(e.dataTransfer.files, section.mode);
                    }
                  }}
                  className={`rounded-2xl border bg-white overflow-hidden transition-colors h-full flex flex-col ${
                    isSectionDragging
                      ? isColor
                        ? 'border-blue-600 ring-2 ring-blue-100'
                        : 'border-slate-900 ring-2 ring-slate-200'
                      : isColor
                        ? 'border-blue-200'
                        : 'border-slate-300'
                  }`}
                >
                  {/* Top Colour Identification Bar */}
                  <div
                    className={
                      isColor
                        ? 'h-2 w-full bg-gradient-to-r from-cyan-500 via-fuchsia-500 to-amber-400'
                        : 'h-2 w-full bg-slate-900'
                    }
                  />

                  {/* Section Header */}
                  <div
                    className={`p-4 sm:px-5 sm:py-4 border-b space-y-3 ${
                      isColor
                        ? 'bg-gradient-to-r from-cyan-50/80 via-blue-50/70 to-fuchsia-50/60 border-blue-100'
                        : 'bg-slate-100/90 border-slate-200'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
                      <div
                        className={`mt-0.5 w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                          isColor
                            ? 'bg-white border-blue-200 shadow-xs'
                            : 'bg-white border-slate-300 shadow-xs'
                        }`}
                      >
                        {isColor ? (
                          <ColorIndicator className="w-4 h-4 sm:w-5 sm:h-5" />
                        ) : (
                          <BwIndicator className="w-4 h-4 sm:w-5 sm:h-5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                          <h2 className="text-sm sm:text-base font-bold text-slate-900">
                            {section.title}
                          </h2>
                          <span
                            className={`text-[10px] sm:text-[11px] font-bold uppercase tracking-wider px-1.5 sm:px-2 py-0.5 rounded-md ${
                              isColor ? 'bg-blue-600 text-white' : 'bg-slate-900 text-white'
                            }`}
                          >
                            {isColor ? 'CMYK Colour' : 'B&W'}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] sm:text-xs text-slate-600 truncate">
                          {section.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {section.summary.count > 0 ? (
                        <div className="font-mono text-xs tabular-nums">
                          <span className="text-slate-600">
                            {section.summary.count} {section.summary.count === 1 ? 'file' : 'files'}{' '}
                            · {section.summary.pages}{' '}
                            {section.summary.pages === 1 ? 'page' : 'pages'}
                          </span>
                          <span className="ml-2 font-bold text-slate-900">
                            {formatINR(section.summary.subtotal)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[11px] sm:text-xs text-slate-500">
                          No files selected yet
                        </span>
                      )}

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setDriveModalState({ open: true, targetMode: section.mode })
                          }
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 sm:px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors min-h-[38px] whitespace-nowrap"
                        >
                          <FolderOpen className="w-3.5 h-3.5 text-blue-600" />
                          Drive
                        </button>
                        <button
                          type="button"
                          onClick={() => section.inputRef.current?.click()}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 sm:px-4 py-2 text-xs font-semibold text-white transition-colors min-h-[38px] whitespace-nowrap ${
                            isColor
                              ? 'bg-blue-600 hover:bg-blue-700'
                              : 'bg-slate-900 hover:bg-slate-800'
                          }`}
                        >
                          <Upload className="w-3.5 h-3.5" />
                          {isSectionInspecting
                            ? 'Inspecting…'
                            : section.items.length > 0
                              ? isColor
                                ? 'Add Colour'
                                : 'Add B&W'
                              : isColor
                                ? 'Upload Colour'
                                : 'Upload B&W'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Section Body: Dropzone when empty OR Document Cards */}
                  <div className="p-3.5 sm:p-5 space-y-4 flex-1">
                    {isColor && (
                      <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3 space-y-2.5">
                        <div className="flex items-center gap-2">
                          <ImageIcon className="w-4 h-4 text-blue-700 shrink-0" />
                          <h3 className="text-sm font-bold text-slate-900">Combine Colour Photos</h3>
                        </div>
                        <div role="group" aria-label="Colour photo printing mode" className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          <button type="button" aria-pressed={colourPhotoMode === 'combine'}
                            onClick={() => setColourPhotoMode('combine')}
                            disabled={combiningPhotos || !!inspectingSection || submittingOrder}
                            className={`rounded-lg border px-2 py-2 text-xs font-semibold min-h-[40px] ${colourPhotoMode === 'combine' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-blue-700 border-blue-200'}`}>
                            Combine on A4
                          </button>
                          <button type="button" aria-pressed={colourPhotoMode === 'separate'}
                            onClick={() => setColourPhotoMode('separate')}
                            disabled={combiningPhotos || !!inspectingSection || submittingOrder}
                            className={`rounded-lg border px-2 py-2 text-xs font-semibold min-h-[40px] ${colourPhotoMode === 'separate' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-blue-700 border-blue-200'}`}>
                            Print separately
                          </button>
                        </div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Photos per A4 sheet
                          <select aria-label="Photos per A4 sheet" value={colourPhotoLayout}
                            disabled={combiningPhotos || !!inspectingSection || submittingOrder}
                            onChange={e => {
                              const selected = e.target.value === 'auto' ? 'auto' : Number(e.target.value) as ColourPhotoLayout;
                              setColourPhotoLayout(selected);
                              if (colourPhotoMode === 'combine' && automaticColourGroup && !colourCombinationPending)
                                void relayoutColourGroup(automaticColourGroup, resolveColourLayout(automaticColourGroup.combinedPhotos!.originals.length, selected), false);
                            }}
                            className="mt-1 w-full rounded-lg border border-blue-200 bg-white px-2 py-2 text-xs min-h-[40px]">
                            <option value="auto">Auto-fit up to 16 on A4</option>
                            {COLOUR_PHOTO_LAYOUTS.map(n => <option key={n} value={n}>{n}-in-1</option>)}
                          </select>
                        </label>
                        <p className="text-xs text-slate-600">
                          {colourPhotoMode === 'combine'
                            ? 'Choose photos using Upload Colour. Multiple JPG, PNG or WebP photos automatically become one A4 PDF. Auto-fit keeps up to 16 photos on one sheet; adding photos joins the group (up to 20).'
                            : 'New photos will upload as separate print documents. You can still select photos below and combine them.'}
                        </p>
                        {eligibleColourPhotos.length > 0 && pendingColourCount >= 2 && (
                          <>
                            <div className="max-h-36 overflow-y-auto space-y-1">
                              {eligibleColourPhotos.map(photo => (
                                <label key={photo.clientId} className="flex items-center gap-2 rounded px-1 py-1 text-xs cursor-pointer">
                                  <input type="checkbox"
                                    checked={!excludedColourPhotoIds.has(photo.clientId)}
                                    disabled={combiningPhotos || !!inspectingSection || submittingOrder}
                                    onChange={e => {
                                      const checked = e.target.checked;
                                      setExcludedColourPhotoIds(prev => {
                                        const next = new Set(prev);
                                        if (checked) next.delete(photo.clientId); else next.add(photo.clientId);
                                        return next;
                                      });
                                    }}
                                    className="accent-blue-600" />
                                  <span className="truncate">{photo.file.name}</span>
                                </label>
                              ))}
                            </div>
                            <button type="button" onClick={combineColourPhotos}
                              disabled={chosenColourPhotos.length === 0 || pendingColourCount < 2 || combiningPhotos || !!inspectingSection || submittingOrder}
                              className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 px-3 py-2 text-xs font-semibold text-white min-h-[40px]">
                              {combiningPhotos ? 'Combining…' : 'Combine selected photos'}
                            </button>
                            {pendingColourCount >= 2 && (
                              <p className="text-xs text-blue-900 font-medium" aria-live="polite">
                                {pendingColourCount} photos → {colourPhotoSheets} A4 {colourPhotoSheets === 1 ? 'sheet' : 'sheets'} · {formatINR(colourGroupPrice)}
                              </p>
                            )}
                          </>
                        )}
                        {combiningPhotos && <p role="status" className="text-xs font-semibold text-blue-700">Preparing actual combined A4 PDF…</p>}
                      </div>
                    )}
                    {section.items.length === 0 ? (
                      <div
                        onClick={() => section.inputRef.current?.click()}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            section.inputRef.current?.click();
                          }
                        }}
                        className={`cursor-pointer rounded-xl border-2 border-dashed px-3 sm:px-5 py-8 sm:py-10 text-center transition-colors h-full flex flex-col items-center justify-center ${
                          isSectionDragging
                            ? isColor
                              ? 'border-blue-600 bg-blue-50/70'
                              : 'border-slate-900 bg-slate-100/80'
                            : isColor
                              ? 'border-blue-200 bg-blue-50/20 hover:border-blue-400 hover:bg-blue-50/40'
                              : 'border-slate-300 bg-slate-50/50 hover:border-slate-500 hover:bg-slate-100/60'
                        }`}
                      >
                        <div className="mb-2.5 w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center shadow-xs">
                          {isColor ? (
                            <ColorIndicator className="w-5 h-5" />
                          ) : (
                            <BwIndicator className="w-5 h-5" />
                          )}
                        </div>
                        <p className="text-xs sm:text-sm font-semibold text-slate-800">
                          {isSectionInspecting
                            ? 'Inspecting files…'
                            : isColor
                              ? 'Drop Colour files here or click to upload'
                              : 'Drop Black & White files here or click to upload'}
                        </p>
                        <p className="mt-1 text-[11px] sm:text-xs text-slate-500">
                          PDF, Word, Excel, PowerPoint, Images (up to 1 GB) or import from Google
                          Drive
                        </p>
                      </div>
                    ) : (
                      section.items.map(({ doc: item, quote }) => {
                        const s = item.settings;

                        return (
                          <article
                            key={item.clientId}
                            className={`rounded-xl border border-l-4 bg-white p-4 sm:p-5 space-y-4 ${
                              isColor
                                ? 'border-blue-200/80 border-l-blue-600'
                                : 'border-slate-200 border-l-slate-900'
                            }`}
                          >
                            {/* Header */}
                            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
                              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                <div
                                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                    isColor ? 'bg-blue-50' : 'bg-slate-100'
                                  }`}
                                >
                                  {getFileIcon(item.inspection.kind)}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    {isColor ? (
                                      <ColorIndicator className="w-3.5 h-3.5" />
                                    ) : (
                                      <BwIndicator className="w-3.5 h-3.5" />
                                    )}
                                    <h3 className="text-sm font-bold text-slate-900 truncate">
                                      {item.file.name}
                                    </h3>
                                  </div>
                                  <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                                    {formatSizeLabel(item.displaySizeBytes ?? item.file.size)} ·{' '}
                                    {item.totalPages} page(s) · {item.inspection.detectedOrientation}
                                    {item.sourceLabel ? ` · ${item.sourceLabel}` : ''}
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                {item.combinedPhotos && (
                                  <button type="button" onClick={() => undoColourPhotoGroup(item.clientId)}
                                    disabled={combiningPhotos || submittingOrder}
                                    className="rounded-lg border border-blue-200 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 min-h-[36px]">
                                    Undo combine
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setPreviewDocId(item.clientId)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[36px]"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  Preview
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeDoc(item.clientId)}
                                  aria-label={`Remove ${item.file.name}`}
                                  className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-red-50 hover:text-red-600 min-h-[36px] min-w-[36px]"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            {/* Individual Printing Controls Grid */}
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                            {/* Paper Size */}
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Paper Size
                              </label>
                              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100">
                                {(['A4', 'A3'] as const).map((size) => (
                                  <button
                                    key={size}
                                    type="button"
                                    disabled={!!item.combinedPhotos && size !== 'A4'}
                                    onClick={() =>
                                      updateDocSettings(item.clientId, { paperSize: size })
                                    }
                                    className={`rounded-md py-1.5 text-xs font-semibold transition-colors min-h-[36px] ${
                                      s.paperSize === size
                                        ? 'bg-white text-slate-900 shadow-xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                  >
                                    {size}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Color Mode */}
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Print Colour
                              </label>
                              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDocSettings(item.clientId, { colorMode: 'bw' })
                                  }
                                  className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors min-h-[36px] ${
                                    s.colorMode === 'bw'
                                      ? 'bg-slate-900 text-white shadow-xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  <BwIndicator className="w-3 h-3" />
                                  B&amp;W
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDocSettings(item.clientId, { colorMode: 'color' })
                                  }
                                  className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors min-h-[36px] ${
                                    s.colorMode === 'color'
                                      ? 'bg-blue-600 text-white shadow-xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  <ColorIndicator className="w-3 h-3" />
                                  Colour
                                </button>
                              </div>
                            </div>

                            {/* Sides */}
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Print Sides
                              </label>
                              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDocSettings(item.clientId, { sides: 'single' })
                                  }
                                  className={`rounded-md py-1.5 text-xs font-semibold transition-colors min-h-[36px] ${
                                    s.sides === 'single'
                                      ? 'bg-white text-slate-900 shadow-xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  Single-Sided
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDocSettings(item.clientId, { sides: 'double' })
                                  }
                                  className={`rounded-md py-1.5 text-xs font-semibold transition-colors min-h-[36px] ${
                                    s.sides === 'double'
                                      ? 'bg-white text-slate-900 shadow-xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  Double-Sided
                                </button>
                              </div>
                            </div>

                            {/* Orientation */}
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Orientation (Auto: {quote.resolvedOrientation})
                              </label>
                              <select
                                value={s.orientation}
                                disabled={!!item.combinedPhotos}
                                onChange={(e) =>
                                  updateDocSettings(item.clientId, {
                                    orientation: e.target.value as PageOrientation,
                                  })
                                }
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 min-h-[40px]"
                              >
                                <option value="auto">
                                  Automatic ({item.inspection.detectedOrientation})
                                </option>
                                <option value="portrait">Portrait</option>
                                <option value="landscape">Landscape</option>
                              </select>
                            </div>

                            {/* Duplex Edge */}
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Duplex Flip Edge
                              </label>
                              <select
                                disabled={s.sides === 'single'}
                                value={s.duplexEdge}
                                onChange={(e) =>
                                  updateDocSettings(item.clientId, {
                                    duplexEdge: e.target.value as DuplexEdge,
                                  })
                                }
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 disabled:bg-slate-100 disabled:text-slate-400 min-h-[40px]"
                              >
                                <option value="auto">
                                  Automatic (
                                  {quote.resolvedDuplexEdge === 'none'
                                    ? 'N/A'
                                    : quote.resolvedDuplexEdge}
                                  )
                                </option>
                                <option value="long-edge">Long-Edge (Book Flip)</option>
                                <option value="short-edge">Short-Edge (Calendar Flip)</option>
                              </select>
                            </div>

                            {/* Combined groups are already real A4 PDF pages. Never impose them a second time. */}
                            {item.combinedPhotos ? (
                              <div>
                                <label className="block text-xs font-semibold text-slate-700">
                                  Combined photos per A4 sheet
                                  <select aria-label="Combined photos per A4 sheet" value={item.combinedPhotos.layout}
                                    disabled={combiningPhotos || !!inspectingSection || submittingOrder}
                                    onChange={e => void relayoutColourGroup(item, Number(e.target.value) as ColourPhotoLayout)}
                                    className="mt-1 w-full rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs min-h-[40px]">
                                    {COLOUR_PHOTO_LAYOUTS.map(n => <option key={n} value={n}>{n}-in-1</option>)}
                                  </select>
                                </label>
                                <p className="mt-1 text-xs text-blue-700 font-semibold">
                                  {item.combinedPhotos.originals.length} photos → {item.totalPages} real A4 {item.totalPages === 1 ? 'page' : 'pages'}
                                </p>
                              </div>
                            ) : isColor && item.inspection.kind === 'image' ? (
                              <div>
                                <span className="block text-xs font-semibold text-slate-700 mb-1.5">Photo layout</span>
                                <p className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700">
                                  1 photo per sheet. Use Combine Colour Photos above to place different photos together.
                                </p>
                              </div>
                            ) : (
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Pages Per Sheet
                              </label>
                              <select
                                value={s.pagesPerSheet}
                                disabled={combiningPhotos}
                                onChange={(e) =>
                                  updateDocSettings(item.clientId, {
                                    pagesPerSheet: Number(e.target.value) as PagesPerSheet,
                                  })
                                }
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 min-h-[40px]"
                              >
                                {[1, 2, 4, 6, 9].map((n) => (
                                  <option key={n} value={n}>
                                    {n} {n === 1 ? 'page per sheet' : 'pages per sheet'}
                                  </option>
                                ))}
                              </select>
                            </div>

                            )}

                            {/* Copies */}
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Copies
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={500}
                                value={s.copies}
                                onChange={(e) =>
                                  updateDocSettings(item.clientId, {
                                    copies: Math.max(1, Math.min(500, Number(e.target.value) || 1)),
                                  })
                                }
                                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono font-semibold text-slate-900 tabular-nums min-h-[40px]"
                              />
                            </div>

                            {/* Page Range */}
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Page Range (1–{item.totalPages})
                              </label>
                              <input
                                type="text"
                                value={s.pageRange}
                                onChange={(e) =>
                                  updateDocSettings(item.clientId, { pageRange: e.target.value })
                                }
                                placeholder="all or 1-5, 8"
                                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono text-slate-900 min-h-[40px]"
                              />
                              {quote.rangeError && (
                                <p className="mt-1 text-[11px] font-medium text-red-600">
                                  {quote.rangeError}
                                </p>
                              )}
                            </div>

                            {/* Editable Page Count for Office files where exact pagination depends on Word/Excel */}
                            {item.inspection.kind !== 'pdf' && item.inspection.kind !== 'image' && (
                              <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                  Estimated Pages (Editable)
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  max={2000}
                                  value={item.totalPages}
                                  onChange={(e) =>
                                    updateDocPageCount(item.clientId, Number(e.target.value))
                                  }
                                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono text-slate-900 tabular-nums min-h-[40px]"
                                />
                              </div>
                            )}
                          </div>

                          {/* Routing & Line Price Footer */}
                          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs">
                            <div className="space-y-1">
                              <p className="flex items-center gap-1.5 text-slate-600">
                                <Printer
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    isColor ? 'text-blue-600' : 'text-slate-800'
                                  }`}
                                />
                                <span>
                                  Auto-Routed:{' '}
                                  <strong className="text-slate-900">
                                    {quote.routedPrinterName}
                                  </strong>
                                </span>
                              </p>
                              {quote.routingWarning && (
                                <p className="text-amber-700 font-medium">{quote.routingWarning}</p>
                              )}
                            </div>

                            <div className="text-right font-mono tabular-nums">
                              <p className="text-slate-500">
                                {quote.totalImpressions}{' '}
                                {quote.totalImpressions === 1 ? 'page' : 'pages'}
                                {s.copies > 1
                                  ? ` (${quote.impressionsPerCopy} × ${s.copies})`
                                  : ''}{' '}
                                · {s.sides === 'double' ? 'Double-Sided' : 'Single-Sided'}
                              </p>
                              <p className="text-base font-bold text-slate-900">
                                {formatINR(quote.lineTotal)}
                              </p>
                            </div>
                          </div>
                        </article>
                      );
                    })
                  )}
                    </div>
                  </section>
                );
              })}
          </div>

          {/* Unified Multi-Document Checkout Summary */}
          <aside className="rounded-2xl border border-slate-200 bg-white p-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 space-y-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Unified Print Checkout</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    One combined UPI payment for all {docs.length} document(s) across
                    Black &amp; White and Colour.
                  </p>
                </div>

                {/* Colour-Identified Section Breakdown */}
                <div className="grid grid-cols-2 gap-3 text-xs tabular-nums">
                  <div className="rounded-xl border border-slate-300 bg-slate-50 p-3">
                    <div className="flex items-center gap-1.5 font-bold text-slate-900">
                      <BwIndicator className="w-3.5 h-3.5" />
                      <span>Black &amp; White</span>
                    </div>
                    <p className="mt-1.5 text-slate-600 font-mono">
                      {bwSummary.count} file(s) · {bwSummary.pages} pg
                    </p>
                    <p className="mt-0.5 font-mono font-bold text-slate-900">
                      {formatINR(bwSummary.subtotal)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3">
                    <div className="flex items-center gap-1.5 font-bold text-slate-900">
                      <ColorIndicator className="w-3.5 h-3.5" />
                      <span>Colour</span>
                    </div>
                    <p className="mt-1.5 text-slate-600 font-mono">
                      {colorSummary.count} file(s) · {colorSummary.pages} pg
                    </p>
                    <p className="mt-0.5 font-mono font-bold text-blue-700">
                      {formatINR(colorSummary.subtotal)}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 border-t border-slate-200 pt-4 text-sm tabular-nums">
                  <div className="flex justify-between text-slate-600">
                    <span>Documents</span>
                    <span className="font-mono font-medium text-slate-900">{docs.length}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Total Pages</span>
                    <span className="font-mono font-medium text-slate-900">
                      {totals.totalPages}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-mono font-medium text-slate-900">
                      {formatINR(totals.subtotal)}
                    </span>
                  </div>
                  {totals.bulkDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Bulk Discount ({pricing.bulkDiscountPercent}%)</span>
                      <span className="font-mono font-semibold">
                        -{formatINR(totals.bulkDiscount)}
                      </span>
                    </div>
                  )}
                  {totals.promoDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Promo ({promoCodeInput.trim().toUpperCase()})</span>
                      <span className="font-mono font-semibold">
                        -{formatINR(totals.promoDiscount)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t border-slate-100 text-base font-bold text-slate-900">
                    <span>Total Payable</span>
                    <span className="font-mono text-blue-700">
                      {docs.length > 0 ? formatINR(totals.totalAmount) : formatINR(0)}
                    </span>
                  </div>
                </div>
              </div>

              <form
                onSubmit={handleCheckoutSubmit}
                className="lg:col-span-5 space-y-3.5 lg:border-l lg:border-slate-200 lg:pl-6"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Promo Code (Optional)
                  </label>
                  <input
                    type="text"
                    value={promoCodeInput}
                    onChange={(e) => setPromoCodeInput(e.target.value)}
                    placeholder="e.g. KBSTUDY10"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                {uploadProgress && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-blue-900">
                      <span className="truncate">Uploading {uploadProgress.fileName}…</span>
                      <span className="font-mono tabular-nums">{uploadProgress.percent}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-blue-200 overflow-hidden">
                      <div
                        className="h-full bg-blue-600 transition-all"
                        style={{ width: `${uploadProgress.percent}%` }}
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={docs.length === 0 || submittingOrder || combiningPhotos || !!inspectingSection || colourCombinationPending}
                  className="w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors min-h-[48px]"
                >
                  {colourCombinationPending && !combiningPhotos ? 'Combine photos before payment' : combiningPhotos || inspectingSection ? 'Preparing uploaded files…' : submittingOrder
                    ? uploadProgress
                      ? `Uploading (${uploadProgress.percent}%)…`
                      : 'Uploading & Generating UPI QR…'
                    : docs.length > 0
                      ? `Create Order & Pay ${formatINR(totals.totalAmount)}`
                      : 'Upload Files to Continue'}
                </button>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  A unique Order ID is generated immediately for tracking. Documents are stored
                  privately and automatically deleted{' '}
                  {paymentSettings.fileRetentionHoursAfterComplete}h after printing completes.
                </p>
              </form>
            </div>
          </aside>
      </div>

      {/* Customer Mobile App (WhatsApp Direct Share) & Free Document Tools Quick Strip */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-emerald-200 bg-white p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                Mobile App · Direct WhatsApp Printing
              </p>
              <h2 className="mt-0.5 text-base font-bold text-slate-900">
                Install KB Smart Print on Your Phone
              </h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Share PDFs, Word files &amp; photos directly from <strong>WhatsApp → Share → KB Print</strong>{' '}
                straight into Black &amp; White or Colour printing — works on Android &amp; iPhone.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowAppModal(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors min-h-[40px]"
            >
              <MessageCircle className="w-4 h-4" />
              Install App &amp; WhatsApp Guide
            </button>
            <button
              type="button"
              onClick={() => setShowBranchModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[40px]"
            >
              <QrCode className="w-3.5 h-3.5 text-blue-600" />
              Branch QR
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-blue-200 bg-white p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center shrink-0">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                100% Free · English &amp; Kannada Unicode
              </p>
              <h2 className="mt-0.5 text-base font-bold text-slate-900">
                Free Document, PDF &amp; Photo Tools
              </h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Edit Word, Excel &amp; PowerPoint files, merge/split/compress/rotate PDFs, convert
                JPG ↔ PDF, and crop passport photos — standalone &amp; never auto-added to your cart.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {onOpenFreeTools && (
              <button
                type="button"
                onClick={onOpenFreeTools}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors min-h-[40px]"
              >
                <span>Open Free Tools Suite</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Shop-Only Promotions directly on the Main Page */}
      <PromotionsView
        promotions={promotions}
        pricing={pricing}
        onApplyPromoAndPrint={(code) => {
          if (code) {
            setPromoCodeInput(code);
          } else {
            bwFileInputRef.current?.click();
          }
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Modals */}
      {previewTarget && (
        <DocumentPreviewModal
          file={previewTarget.doc.file}
          inspection={previewTarget.doc.inspection}
          settings={previewTarget.doc.settings}
          quote={previewTarget.quote}
          onClose={() => setPreviewDocId(null)}
        />
      )}

      {showBranchModal && (
        <BranchQrModal
          branches={branches}
          selectedBranchId={selectedBranch?.id || ''}
          onSelectBranch={onSelectBranch}
          onClose={() => setShowBranchModal(false)}
        />
      )}

      {showAppModal && (
        <AppDownloadModal
          branchCode={selectedBranch?.code}
          branchName={selectedBranch?.name}
          onClose={() => setShowAppModal(false)}
          onOpenFreeTools={onOpenFreeTools}
        />
      )}

      <GoogleDriveModal
        open={driveModalState.open}
        defaultTargetMode={driveModalState.targetMode}
        onClose={() => setDriveModalState((prev) => ({ ...prev, open: false }))}
        onImportComplete={handleDriveImportComplete}
      />
    </div>
  );
};
