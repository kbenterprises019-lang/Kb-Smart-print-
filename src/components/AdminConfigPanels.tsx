import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Copy,
  DatabaseBackup,
  Download,
  IndianRupee,
  KeyRound,
  Megaphone,
  Monitor,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import QRCode from 'qrcode';
import { PWAInstallButton } from './PWAInstallButton';
import { formatINR } from '../shared/pricing';
import type {
  BackupSnapshotMeta,
  Branch,
  PaymentGatewaySettings,
  PricingRule,
  PromotionBanner,
  StaffMember,
  StaffRole,
} from '../shared/types';
import { apiUrl, safeReadJson } from '../utils/api';
import { triggerBlobDownload } from '../utils/officeExporters';

export interface AdminConfigPanelsProps {
  activeSection: 'printers' | 'pricing' | 'branches' | 'promotions' | 'staff' | 'system';
  role: StaffRole;
  token: string;
  branches: Branch[];
  pricing: PricingRule;
  promotions: PromotionBanner[];
  paymentSettings: PaymentGatewaySettings;
  staff: StaffMember[];
  backups: BackupSnapshotMeta[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const AdminConfigPanels: React.FC<AdminConfigPanelsProps> = ({
  activeSection,
  role,
  token,
  branches,
  pricing,
  promotions,
  paymentSettings,
  staff,
  backups,
  onRefresh,
  onNotify,
}) => {
  const isOwner = role === 'owner';

  // ---- Pricing form ----
  const [priceForm, setPriceForm] = useState<PricingRule>(pricing);
  useEffect(() => setPriceForm(pricing), [pricing]);

  // ---- Payment & Retention form ----
  const [payForm, setPayForm] = useState<PaymentGatewaySettings>(paymentSettings);
  useEffect(() => setPayForm(paymentSettings), [paymentSettings]);

  // ---- Branch creator ----
  const [newBranch, setNewBranch] = useState({
    name: '',
    code: '',
    address: '',
    phone: '',
    city: 'Karnataka',
    canonQueueName: 'Canon imageRUNNER ADVANCE 6575 III',
    epsonQueueName: 'EPSON L3110 Series',
  });
  const [branchQrMap, setBranchQrMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (activeSection !== 'branches') return;
    const origin = window.location.origin;
    Promise.all(
      branches.map(async (b) => {
        const qr = await QRCode.toDataURL(`${origin}/?branch=${encodeURIComponent(b.code)}`, {
          width: 240,
          margin: 1,
        });
        return [b.id, qr] as const;
      })
    ).then((entries) => setBranchQrMap(Object.fromEntries(entries)));
  }, [activeSection, branches]);

  // ---- Promotion creator ----
  const [newPromo, setNewPromo] = useState({
    title: '',
    subtitle: '',
    mediaType: 'image' as 'image' | 'video' | 'announcement',
    mediaUrl: '/src/assets/images/kb_print_studio_banner_1797229323141.jpg',
    discountCode: '',
    discountPercent: 0,
    ctaLabel: 'Apply Offer',
  });

  // ---- Staff creator ----
  const [newStaff, setNewStaff] = useState({
    username: '',
    fullName: '',
    password: '',
    role: 'operator' as StaffRole,
    branchId: branches[0]?.id || '',
  });

  const authHeaders = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  // ---- Inline Windows Printer Queue Config per Branch ----
  const [printerEdits, setPrinterEdits] = useState<
    Record<string, { canonQueueName: string; epsonQueueName: string }>
  >({});
  const [savingBranchId, setSavingBranchId] = useState<string | null>(null);
  const [downloadingSuite, setDownloadingSuite] = useState(false);
  const [copiedPsCmd, setCopiedPsCmd] = useState(false);
  const [checkingConn, setCheckingConn] = useState(false);

  useEffect(() => {
    const next: Record<string, { canonQueueName: string; epsonQueueName: string }> = {};
    for (const b of branches) {
      next[b.id] = {
        canonQueueName:
          b.printers.find((p) => p.modelId === 'canon-ir-6575')?.windowsQueueName ||
          'Canon imageRUNNER ADVANCE 6575 III',
        epsonQueueName:
          b.printers.find((p) => p.modelId === 'epson-l3110')?.windowsQueueName ||
          'EPSON L3110 Series',
      };
    }
    setPrinterEdits(next);
  }, [branches]);

  const handleSaveBranchPrinters = async (branch: Branch, rotateAgentKey = false) => {
    const edit = printerEdits[branch.id];
    if (!edit) return;
    setSavingBranchId(branch.id);
    try {
      const res = await fetch(apiUrl(`/api/admin/branches/${encodeURIComponent(branch.id)}`), {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          canonQueueName: edit.canonQueueName,
          epsonQueueName: edit.epsonQueueName,
          rotateAgentKey,
        }),
      });
      const data = await safeReadJson<any>(res);
      if (!res.ok) throw new Error(data.error || 'Could not update branch printer config.');
      await onRefresh();
      onNotify(
        rotateAgentKey
          ? `Rotated security key & saved printers for ${branch.name}. Download the updated Windows ZIP for this branch.`
          : `Saved Windows printer names for ${branch.name}.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed.', true);
    } finally {
      setSavingBranchId(null);
    }
  };

  const handleDownloadAgentZip = async (branch: Branch) => {
    try {
      const res = await fetch(
        apiUrl(`/api/admin/branches/${encodeURIComponent(branch.id)}/agent-zip`),
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (!res.ok) throw new Error('Failed to generate Windows Print Agent ZIP.');
      const blob = await res.blob();
      triggerBlobDownload(blob, `kb-windows-print-agent-${branch.code.toLowerCase()}.zip`);
      onNotify(
        `Downloaded 1-Click Windows Installer ZIP for ${branch.name} (includes Setup Wizard, Admin Dashboard launcher & Print Agent).`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Download failed.', true);
    }
  };

  const handleDownloadMultiBranchSuite = async () => {
    setDownloadingSuite(true);
    try {
      const res = await fetch(apiUrl('/api/admin/windows-suite-zip'), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to generate 2-Branch Windows Installer Pack.');
      const blob = await res.blob();
      triggerBlobDownload(blob, 'kb-smart-print-windows-2branch-suite.zip');
      onNotify(
        `Downloaded Complete ${branches.length}-Branch Windows Installer Suite with pre-configured folders & Central Admin launcher.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Suite download failed.', true);
    } finally {
      setDownloadingSuite(false);
    }
  };

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch(apiUrl('/api/admin/pricing'), {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify(priceForm),
      });
      const data = await safeReadJson<any>(res);
      if (!res.ok) throw new Error(data.error || 'Failed to update pricing.');
      await onRefresh();
      onNotify('Printing rates updated. Existing orders preserve their original quoted prices.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save pricing.', true);
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch(apiUrl('/api/admin/branches'), {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(newBranch),
      });
      const data = await safeReadJson<any>(res);
      if (!res.ok) throw new Error(data.error || 'Could not add branch.');
      setNewBranch({
        name: '',
        code: '',
        address: '',
        phone: '',
        city: 'Karnataka',
        canonQueueName: 'Canon imageRUNNER ADVANCE 6575 III',
        epsonQueueName: 'EPSON L3110 Series',
      });
      await onRefresh();
      onNotify(`Branch "${data.branch.name}" added with its own QR code and Print Agent key.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add branch.', true);
    }
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch(apiUrl('/api/admin/promotions'), {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(newPromo),
      });
      const data = await safeReadJson<any>(res);
      if (!res.ok) throw new Error(data.error || 'Could not add promotion.');
      setNewPromo({
        title: '',
        subtitle: '',
        mediaType: 'image',
        mediaUrl: './src/assets/images/kb_print_studio_banner_1797229323141.jpg',
        discountCode: '',
        discountPercent: 0,
        ctaLabel: 'Apply Offer',
      });
      await onRefresh();
      onNotify('Shop promotion published to customer homepage.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create promotion.', true);
    }
  };

  const handleTogglePromo = async (promo: PromotionBanner) => {
    try {
      const res = await fetch(apiUrl(`/api/admin/promotions/${encodeURIComponent(promo.id)}`), {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ isActive: !promo.isActive }),
      });
      if (!res.ok) throw new Error('Failed to update promotion.');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update promotion.', true);
    }
  };

  const handleDeletePromo = async (promoId: string) => {
    try {
      const res = await fetch(apiUrl(`/api/admin/promotions/${encodeURIComponent(promoId)}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to delete promotion.');
      await onRefresh();
      onNotify('Promotion removed.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', true);
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch(apiUrl('/api/admin/staff'), {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          username: newStaff.username,
          fullName: newStaff.fullName,
          password: newStaff.password,
          role: newStaff.role,
          branchIds: newStaff.role === 'owner' ? ['*'] : [newStaff.branchId],
        }),
      });
      const data = await safeReadJson<any>(res);
      if (!res.ok) throw new Error(data.error || 'Could not create staff user.');
      setNewStaff({
        username: '',
        fullName: '',
        password: '',
        role: 'operator',
        branchId: branches[0]?.id || '',
      });
      await onRefresh();
      onNotify(`Staff account "${data.staff.username}" created.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add staff.', true);
    }
  };

  const handleSavePaymentSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch(apiUrl('/api/admin/payment-settings'), {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify(payForm),
      });
      const data = await safeReadJson<any>(res);
      if (!res.ok) throw new Error(data.error || 'Could not save payment settings.');
      await onRefresh();
      onNotify('UPI payment & document retention settings saved.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed.', true);
    }
  };

  const handleDownloadBackup = async () => {
    try {
      const res = await fetch(apiUrl('/api/admin/backups/download'), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Could not download backup.');
      const blob = await res.blob();
      triggerBlobDownload(blob, `kb-smart-print-backup-${new Date().toISOString().slice(0, 10)}.json`);
      onNotify('Full database backup JSON downloaded.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Backup download failed.', true);
    }
  };

  const handleCreateBackup = async () => {
    try {
      const res = await fetch(apiUrl('/api/admin/backups/create'), {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ reason: 'manual_admin_snapshot' }),
      });
      if (!res.ok) throw new Error('Could not create backup snapshot.');
      await onRefresh();
      onNotify('Server backup snapshot created.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Backup failed.', true);
    }
  };

  const handleRestoreSnapshot = async (fileName: string) => {
    try {
      const res = await fetch(apiUrl('/api/admin/backups/restore'), {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ fileName }),
      });
      const data = await safeReadJson<any>(res);
      if (!res.ok) throw new Error(data.error || 'Restore failed.');
      await onRefresh();
      onNotify(`Restored database from ${fileName} (automatic safety backup created first).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Restore failed.', true);
    }
  };

  const handleRestoreUpload = async (file: File) => {
    try {
      const rawText = (await file.text()).trim();
      if (!rawText) {
        throw new Error('The selected backup file is empty. Please choose a valid JSON backup file.');
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        throw new Error('The selected file is not valid JSON. Please choose a KB Smart Print backup .json file.');
      }
      const res = await fetch(apiUrl('/api/admin/backups/restore'), {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ snapshotJson: parsed }),
      });
      const data = await safeReadJson<any>(res);
      if (!res.ok) throw new Error(data.error || 'Restore failed.');
      await onRefresh();
      onNotify('Restored database from uploaded backup JSON.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Invalid JSON backup file.', true);
    }
  };

  const handleRunCleanup = async () => {
    try {
      const res = await fetch(apiUrl('/api/admin/files/cleanup'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await safeReadJson<any>(res);
      if (!res.ok) throw new Error(data.error || 'Cleanup failed.');
      await onRefresh();
      onNotify(`Retention cleanup complete: ${data.deletedFiles} expired file(s) purged.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Cleanup failed.', true);
    }
  };

  // =========================================================================
  // 1. PRINTERS & WINDOWS PRINT AGENT (2-BRANCH WINDOWS INSTALLER SUITE)
  // =========================================================================
  if (activeSection === 'printers') {
    return (
      <div className="space-y-6">
        {/* Master Windows Download & 2-Branch Setup Banner */}
        <div className="rounded-2xl border border-blue-200 bg-white overflow-hidden">
          <div className="h-1.5 w-full bg-blue-600" />
          <div className="p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5 max-w-2xl">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-700">
                  <Monitor className="w-4 h-4" />
                  <span>Windows Shop PC Installer &amp; 2-Branch Dashboard Suite</span>
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  1-Click Windows Download &amp; Printer Configuration ({branches.length} Branches)
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Download the ready-to-install Windows package containing all branch folders,
                  interactive Canon/Epson printer detection (
                  <code className="font-mono text-slate-900">KB-Smart-Print-Setup.bat</code>),
                  automatic Windows Startup task, and a dedicated{' '}
                  <strong>Windows Admin Dashboard desktop shortcut</strong> to maintain all branches
                  from one screen.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {(role === 'owner' || role === 'manager') && (
                  <button
                    type="button"
                    disabled={downloadingSuite}
                    onClick={handleDownloadMultiBranchSuite}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors min-h-[42px] whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" />
                    {downloadingSuite
                      ? 'Building Windows Pack…'
                      : `Download ${branches.length}-Branch Windows Pack (.zip)`}
                  </button>
                )}
                <button
                  type="button"
                  disabled={checkingConn}
                  onClick={async () => {
                    setCheckingConn(true);
                    try {
                      await onRefresh();
                      onNotify('Refreshed live Windows PC & printer connectivity status.');
                    } finally {
                      setCheckingConn(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 min-h-[42px] whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingConn ? 'animate-spin' : ''}`} />
                  Check Connectivity
                </button>
                <PWAInstallButton label="Install Windows Dashboard App" />
              </div>
            </div>

            {/* Beginner 3-Step Windows Installation & Printer Connectivity Guide */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="font-bold text-slate-900">1. Connect Printers &amp; Download ZIP</p>
                <p className="mt-1 text-slate-600">
                  Connect <strong>Canon 6575 III</strong> (LAN/IP or USB) and{' '}
                  <strong>Epson L3110</strong> (USB) on Windows, verify names below, and download
                  the ZIP.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="font-bold text-slate-900">2. Run 1-Click PC Installer</p>
                <p className="mt-1 text-slate-600">
                  Extract on your branch PC and double-click{' '}
                  <code className="font-mono text-slate-900">KB-Smart-Print-Setup.bat</code> to
                  auto-detect Windows printers, install Node.js, and create Desktop shortcuts.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="font-bold text-slate-900">3. Verify Printer Connectivity</p>
                <p className="mt-1 text-slate-600">
                  Double-click{' '}
                  <code className="font-mono text-slate-900">Test-Printer-Connection.bat</code> on
                  the shop PC. This screen auto-refreshes every 10s and turns <strong>ONLINE</strong>.
                </p>
              </div>
            </div>

            {/* Quick PowerShell Printer Port & Name Diagnostic */}
            <div className="rounded-xl border border-slate-200 bg-slate-900 text-slate-100 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-400">
                  Optional: Check exact Windows printer names &amp; USB/LAN ports in PowerShell
                </p>
                <code className="mt-1 block font-mono text-blue-300 break-all">
                  Get-Printer | Format-Table Name, PortName, PrinterStatus
                </code>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(
                    'Get-Printer | Format-Table Name, PortName, PrinterStatus'
                  );
                  setCopiedPsCmd(true);
                  window.setTimeout(() => setCopiedPsCmd(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700 shrink-0 min-h-[36px]"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedPsCmd ? 'Copied' : 'Copy Command'}
              </button>
            </div>
          </div>
        </div>

        {/* Per-Branch Printer Configuration & Individual Windows Installer Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {branches.map((branch, branchIdx) => {
            const edit = printerEdits[branch.id] || {
              canonQueueName:
                branch.printers.find((p) => p.modelId === 'canon-ir-6575')?.windowsQueueName ||
                'Canon imageRUNNER ADVANCE 6575 III',
              epsonQueueName:
                branch.printers.find((p) => p.modelId === 'epson-l3110')?.windowsQueueName ||
                'EPSON L3110 Series',
            };

            return (
              <div
                key={branch.id}
                className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-900 text-white">
                        Branch {branchIdx + 1}
                      </span>
                      <span className="text-xs font-mono font-semibold text-blue-700">
                        {branch.code}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-base font-bold text-slate-900">{branch.name}</h3>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          branch.agentStatus === 'online' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {branch.agentStatus === 'online' ? (
                          <Wifi className="w-3.5 h-3.5" />
                        ) : (
                          <WifiOff className="w-3.5 h-3.5" />
                        )}
                        {branch.agentStatus === 'online'
                          ? 'PC CONNECTED (ONLINE)'
                          : 'WAITING FOR SHOP PC (24/7 Cloud Queue Active)'}
                      </span>
                      {branch.agentHostname && (
                        <span className="font-mono text-slate-600">
                          · PC: {branch.agentHostname}
                        </span>
                      )}
                      {branch.agentVersion && (
                        <span className="font-mono text-slate-500">v{branch.agentVersion}</span>
                      )}
                      {branch.agentLastHeartbeatAt && (
                        <span className="text-slate-500">
                          · Last ping {new Date(branch.agentLastHeartbeatAt).toLocaleTimeString()}
                        </span>
                      )}
                    </div>
                  </div>

                  {(role === 'owner' || role === 'manager') && (
                    <button
                      type="button"
                      onClick={() => handleDownloadAgentZip(branch)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap min-h-[38px]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download PC Installer ZIP
                    </button>
                  )}
                </div>

                {/* Live Printer Connectivity Cards */}
                <div className="space-y-3">
                  {branch.printers.map((printer) => (
                    <div
                      key={printer.id}
                      className={`rounded-xl border p-4 flex items-start justify-between gap-3 ${
                        printer.status === 'online'
                          ? 'border-emerald-200 bg-emerald-50/40'
                          : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 flex items-center gap-2">
                          <Printer
                            className={`w-4 h-4 shrink-0 ${
                              printer.status === 'online' ? 'text-emerald-700' : 'text-slate-600'
                            }`}
                          />
                          <span className="truncate">{printer.name}</span>
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                          Windows Queue: <code className="font-mono">{printer.windowsQueueName}</code>
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Connection:{' '}
                          <span className="font-mono text-slate-700">
                            {printer.portName || 'Awaiting Windows Spooler detection'}
                          </span>
                          {printer.driverName ? ` · Driver: ${printer.driverName}` : ''}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Supports: {printer.capabilities.paperSizes.join('/')} ·{' '}
                          {printer.capabilities.colorModes.join('/').toUpperCase()} ·{' '}
                          {printer.capabilities.supportsDuplex
                            ? 'Auto Duplex'
                            : 'Single / Guided Duplex'}
                        </p>
                        {printer.lastError && (
                          <p className="mt-1 text-xs text-amber-700">{printer.lastError}</p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <span
                          className={`text-xs font-mono font-semibold uppercase ${
                            printer.status === 'online'
                              ? 'text-emerald-700'
                              : printer.status === 'offline'
                                ? 'text-slate-500'
                                : 'text-red-700'
                          }`}
                        >
                          {printer.status}
                        </span>
                        <p className="mt-1 text-[11px] font-mono text-slate-500 tabular-nums">
                          {printer.jobsCompleted} jobs
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Easy Inline Printer Queue Configuration (Owner) */}
                {isOwner && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <p className="text-xs font-bold text-slate-900">
                      Windows Printer Queue Configuration ({branch.code})
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          B&amp;W Printer (Canon 6575 III)
                        </label>
                        <input
                          type="text"
                          value={edit.canonQueueName}
                          onChange={(e) =>
                            setPrinterEdits((prev) => ({
                              ...prev,
                              [branch.id]: { ...edit, canonQueueName: e.target.value },
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Colour Printer (Epson L3110)
                        </label>
                        <input
                          type="text"
                          value={edit.epsonQueueName}
                          onChange={(e) =>
                            setPrinterEdits((prev) => ({
                              ...prev,
                              [branch.id]: { ...edit, epsonQueueName: e.target.value },
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono text-slate-900"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        disabled={savingBranchId === branch.id}
                        onClick={() => handleSaveBranchPrinters(branch, false)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 min-h-[36px]"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {savingBranchId === branch.id ? 'Saving…' : 'Save Printer Config'}
                      </button>
                      <button
                        type="button"
                        disabled={savingBranchId === branch.id}
                        onClick={() => handleSaveBranchPrinters(branch, true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 min-h-[36px]"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Rotate Agent Key
                      </button>
                    </div>
                  </div>
                )}

                {isOwner && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                    <p className="text-slate-500">Branch Agent API Key (kept inside ZIP .env)</p>
                    <p className="mt-0.5 font-mono text-slate-800 break-all">{branch.agentKey}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. EDITABLE PRINTING PRICES
  // =========================================================================
  if (activeSection === 'pricing') {
    return (
      <form
        onSubmit={handleSavePricing}
        className="rounded-2xl border border-slate-200 bg-white p-6 space-y-6 max-w-3xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <IndianRupee className="w-4 h-4 text-blue-600" />
              Editable Printing Prices (INR)
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Updates take effect immediately for new quotes. All existing orders permanently retain
              the exact quoted rates captured when the customer placed the order.
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap">
            Updated by {pricing.updatedBy}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          {(
            [
              ['a4BwSingle', 'A4 Black & White — Single-Sided (₹/sheet)'],
              ['a4BwDouble', 'A4 Black & White — Double-Sided (₹/sheet)'],
              ['a4ColorSingle', 'A4 Colour — Single-Sided (₹/sheet)'],
              ['a4ColorDouble', 'A4 Colour — Double-Sided (₹/sheet)'],
              ['a3BwSingle', 'A3 Black & White — Single-Sided (₹/sheet)'],
              ['a3BwDouble', 'A3 Black & White — Double-Sided (₹/sheet)'],
              ['a3ColorSingle', 'A3 Colour — Single-Sided (₹/sheet)'],
              ['a3ColorDouble', 'A3 Colour — Double-Sided (₹/sheet)'],
            ] as const
          ).map(([field, label]) => (
            <div key={field}>
              <label className="block font-semibold text-slate-700 mb-1">{label}</label>
              <input
                type="number"
                step="0.25"
                min="0.25"
                disabled={!isOwner}
                value={priceForm[field]}
                onChange={(e) =>
                  setPriceForm((prev) => ({ ...prev, [field]: Number(e.target.value) }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-mono tabular-nums disabled:bg-slate-100"
              />
            </div>
          ))}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Bulk Discount Threshold (Min Sheets)
            </label>
            <input
              type="number"
              min="0"
              disabled={!isOwner}
              value={priceForm.bulkDiscountMinSheets}
              onChange={(e) =>
                setPriceForm((prev) => ({
                  ...prev,
                  bulkDiscountMinSheets: Number(e.target.value),
                }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-mono tabular-nums disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Bulk Discount Percentage (%)
            </label>
            <input
              type="number"
              min="0"
              max="50"
              disabled={!isOwner}
              value={priceForm.bulkDiscountPercent}
              onChange={(e) =>
                setPriceForm((prev) => ({
                  ...prev,
                  bulkDiscountPercent: Number(e.target.value),
                }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-mono tabular-nums disabled:bg-slate-100"
            />
          </div>
        </div>

        {isOwner ? (
          <button
            type="submit"
            className="rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 min-h-[42px]"
          >
            Save New Printing Rates (Auto-Backup Before Update)
          </button>
        ) : (
          <p className="text-xs text-amber-700">Only the Owner role can modify printing prices.</p>
        )}
      </form>
    );
  }

  // =========================================================================
  // 3. BRANCH MANAGEMENT & QR CODES
  // =========================================================================
  if (activeSection === 'branches') {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {branches.map((branch) => (
            <div
              key={branch.id}
              className="rounded-2xl border border-slate-200 bg-white p-6 flex items-start justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <p className="text-xs font-mono font-semibold text-blue-700">{branch.code}</p>
                <h3 className="text-base font-bold text-slate-900">{branch.name}</h3>
                <p className="text-xs text-slate-600">{branch.address}</p>
                <p className="text-xs text-slate-500">
                  {branch.phone} · {branch.city}
                </p>
                {branchQrMap[branch.id] && (
                  <div className="pt-3 flex flex-wrap gap-2">
                    <a
                      href={branchQrMap[branch.id]}
                      download={`kb-branch-qr-${branch.code.toLowerCase()}.png`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      Download Counter QR
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDownloadAgentZip(branch)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Agent ZIP
                    </button>
                  </div>
                )}
              </div>
              {branchQrMap[branch.id] && (
                <img
                  src={branchQrMap[branch.id]}
                  alt={`QR for ${branch.name}`}
                  className="w-24 h-24 rounded-lg border border-slate-200 p-1 bg-white shrink-0"
                />
              )}
            </div>
          ))}
        </div>

        {isOwner && (
          <form
            onSubmit={handleCreateBranch}
            className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 max-w-3xl"
          >
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-600" />
              Add New Printing Branch
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <input
                type="text"
                required
                placeholder="Branch Name (e.g. KB Smart Print — Market Road)"
                value={newBranch.name}
                onChange={(e) => setNewBranch({ ...newBranch, name: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Unique Branch Code (e.g. KB-MARKET)"
                value={newBranch.code}
                onChange={(e) => setNewBranch({ ...newBranch, code: e.target.value.toUpperCase() })}
                className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-mono uppercase"
              />
              <input
                type="text"
                placeholder="Shop Address"
                value={newBranch.address}
                onChange={(e) => setNewBranch({ ...newBranch, address: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm sm:col-span-2"
              />
              <input
                type="text"
                placeholder="Contact Phone"
                value={newBranch.phone}
                onChange={(e) => setNewBranch({ ...newBranch, phone: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
              />
              <input
                type="text"
                placeholder="City"
                value={newBranch.city}
                onChange={(e) => setNewBranch({ ...newBranch, city: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="w-4 h-4" />
              Create Branch &amp; Generate QR
            </button>
          </form>
        )}
      </div>
    );
  }

  // =========================================================================
  // 4. SHOP-ONLY PROMOTIONS
  // =========================================================================
  if (activeSection === 'promotions') {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {promotions.map((promo) => (
            <div
              key={promo.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>
                    {promo.mediaType.toUpperCase()}
                    {promo.discountCode ? ` · Code ${promo.discountCode} (${promo.discountPercent}%)` : ''}
                  </span>
                  <span
                    className={`font-semibold ${promo.isActive ? 'text-emerald-700' : 'text-slate-400'}`}
                  >
                    {promo.isActive ? 'Visible' : 'Hidden'}
                  </span>
                </div>
                <h3 className="mt-1 text-sm font-bold text-slate-900">{promo.title}</h3>
                <p className="mt-1 text-xs text-slate-600">{promo.subtitle}</p>
              </div>
              <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => handleTogglePromo(promo)}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  {promo.isActive ? 'Hide from Homepage' : 'Show on Homepage'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeletePromo(promo.id)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>

        <form
          onSubmit={handleCreatePromo}
          className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 max-w-3xl"
        >
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-blue-600" />
            Add KB Smart Print Shop Promotion
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <input
              type="text"
              required
              placeholder="Headline (e.g. Exam Season Bulk Discount)"
              value={newPromo.title}
              onChange={(e) => setNewPromo({ ...newPromo, title: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm sm:col-span-2"
            />
            <textarea
              rows={2}
              placeholder="Description / offer details"
              value={newPromo.subtitle}
              onChange={(e) => setNewPromo({ ...newPromo, subtitle: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
            />
            <select
              value={newPromo.mediaType}
              onChange={(e) =>
                setNewPromo({
                  ...newPromo,
                  mediaType: e.target.value as 'image' | 'video' | 'announcement',
                })
              }
              className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm bg-white"
            >
              <option value="image">Promotional Image Banner</option>
              <option value="video">Promotional Video URL</option>
              <option value="announcement">Text Service Announcement</option>
            </select>
            <input
              type="text"
              placeholder="Image or MP4 Video URL"
              value={newPromo.mediaUrl}
              onChange={(e) => setNewPromo({ ...newPromo, mediaUrl: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
            />
            <input
              type="text"
              placeholder="Discount Code (optional, e.g. KB20)"
              value={newPromo.discountCode}
              onChange={(e) =>
                setNewPromo({ ...newPromo, discountCode: e.target.value.toUpperCase() })
              }
              className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-mono uppercase"
            />
            <input
              type="number"
              min="0"
              max="50"
              placeholder="Discount % (0–50)"
              value={newPromo.discountPercent}
              onChange={(e) =>
                setNewPromo({ ...newPromo, discountPercent: Number(e.target.value) || 0 })
              }
              className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-mono"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Publish Shop Promotion
          </button>
        </form>
      </div>
    );
  }

  // =========================================================================
  // 5. STAFF PERMISSIONS
  // =========================================================================
  if (activeSection === 'staff') {
    if (!isOwner) {
      return (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Only Owner accounts can manage staff roles and permissions.
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <th className="py-3 px-4 font-semibold">Full Name</th>
                <th className="py-3 px-4 font-semibold">Username</th>
                <th className="py-3 px-4 font-semibold">Role</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">Last Login</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {staff.map((m) => (
                <tr key={m.id}>
                  <td className="py-3 px-4 font-semibold">{m.fullName}</td>
                  <td className="py-3 px-4 font-mono">{m.username}</td>
                  <td className="py-3 px-4 capitalize">{m.role}</td>
                  <td className="py-3 px-4">{m.isActive ? 'Active' : 'Disabled'}</td>
                  <td className="py-3 px-4 font-mono text-slate-500">
                    {m.lastLoginAt ? new Date(m.lastLoginAt).toLocaleString() : 'Never'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <form
          onSubmit={handleCreateStaff}
          className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 max-w-3xl"
        >
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-600" />
            Add Staff Account
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <input
              type="text"
              required
              placeholder="Full Name"
              value={newStaff.fullName}
              onChange={(e) => setNewStaff({ ...newStaff, fullName: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
            />
            <input
              type="text"
              required
              placeholder="Username (e.g. campus_mgr)"
              value={newStaff.username}
              onChange={(e) => setNewStaff({ ...newStaff, username: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-mono"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="Password (min 8 chars)"
              value={newStaff.password}
              onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
            />
            <select
              value={newStaff.role}
              onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value as StaffRole })}
              className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm bg-white"
            >
              <option value="operator">Print Operator (Queue &amp; Counter Handoff)</option>
              <option value="manager">Branch Manager (Verify UPI, Reprints, Refunds)</option>
              <option value="owner">Owner (Full Access Across All Branches)</option>
            </select>
            {newStaff.role !== 'owner' && (
              <select
                value={newStaff.branchId}
                onChange={(e) => setNewStaff({ ...newStaff, branchId: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm bg-white sm:col-span-2"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    Assign to {b.name} ({b.code})
                  </option>
                ))}
              </select>
            )}
          </div>
          <button
            type="submit"
            className="rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Create Staff Account
          </button>
        </form>
      </div>
    );
  }

  // =========================================================================
  // 6. PAYMENT GATEWAY, BACKUP, RESTORE & PRIVACY RETENTION
  // =========================================================================
  return (
    <div className="space-y-6">
      {/* Integration Readiness Checklist */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-blue-600" />
          UPI Payment Gateway &amp; Cloud Integration Status
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1">
            <p className="font-semibold text-slate-900 flex items-center gap-1.5">
              {paymentSettings.webhookConfigured ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600" />
              )}
              Automated UPI Webhook Verification
            </p>
            <p className="text-slate-600">
              {paymentSettings.webhookConfigured
                ? 'Active: HMAC-SHA256 webhook verification secret is configured.'
                : 'Pending Provider Secret: Set PAYMENT_WEBHOOK_SECRET in server environment secrets to enable instant gateway auto-verification. Until set, use verified Admin Bank Reconciliation in the Orders tab.'}
            </p>
            <p className="font-mono text-[11px] text-slate-500 pt-1">
              Webhook Endpoint: POST /api/payments/webhook
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1">
            <p className="font-semibold text-slate-900 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Cloudflare HTTPS &amp; Domain Ready
            </p>
            <p className="text-slate-600">
              Server respects reverse-proxy HTTPS headers (`trust proxy`) for custom domain{' '}
              <code className="font-mono text-slate-900">print.kbenterprisess.co.in</code> via
              Cloudflare DNS + SSL/TLS Full (Strict).
            </p>
          </div>
        </div>
      </div>

      {/* UPI & Retention Settings Form */}
      {isOwner && (
        <form
          onSubmit={handleSavePaymentSettings}
          className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 max-w-3xl"
        >
          <h3 className="text-sm font-bold text-slate-900">
            Merchant UPI &amp; Auto-Deletion Retention Policy
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Google Pay Business / Kotak UPI VPA
              </label>
              <input
                type="text"
                required
                value={payForm.upiVpa}
                onChange={(e) => setPayForm({ ...payForm, upiVpa: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Merchant Display Name</label>
              <input
                type="text"
                required
                value={payForm.merchantName}
                onChange={(e) => setPayForm({ ...payForm, merchantName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Auto-Delete Files After Print Completed (Hours)
              </label>
              <input
                type="number"
                min={1}
                max={168}
                value={payForm.fileRetentionHoursAfterComplete}
                onChange={(e) =>
                  setPayForm({
                    ...payForm,
                    fileRetentionHoursAfterComplete: Number(e.target.value) || 24,
                  })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Auto-Delete Unpaid Files After (Hours)
              </label>
              <input
                type="number"
                min={1}
                max={168}
                value={payForm.fileRetentionHoursUnpaid}
                onChange={(e) =>
                  setPayForm({
                    ...payForm,
                    fileRetentionHoursUnpaid: Number(e.target.value) || 48,
                  })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-mono"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Save Payment &amp; Retention Settings
            </button>
            <button
              type="button"
              onClick={handleRunCleanup}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              Run Expired File Cleanup Now
            </button>
          </div>
        </form>
      )}

      {/* Automatic Backups & Restore */}
      {isOwner && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <DatabaseBackup className="w-4 h-4 text-blue-600" />
                Automatic Backups &amp; Restore
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                The server automatically saves a timestamped backup before every pricing, branch,
                staff, or configuration change.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCreateBackup}
                className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Create Snapshot Now
              </button>
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" />
                Download JSON
              </button>
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Restore JSON File
                <input
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.[0]) handleRestoreUpload(e.target.files[0]);
                  }}
                />
              </label>
            </div>
          </div>

          {backups.length === 0 ? (
            <p className="text-xs text-slate-500">No backup snapshots recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-semibold">Snapshot File</th>
                    <th className="py-2 px-3 font-semibold">Trigger Reason</th>
                    <th className="py-2 px-3 font-semibold">Size</th>
                    <th className="py-2 pl-3 text-right font-semibold">Restore</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {backups.slice(0, 12).map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 pr-3 font-mono text-slate-800">{b.fileName}</td>
                      <td className="py-2.5 px-3 text-slate-600">{b.reason}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-500">
                        {(b.sizeBytes / 1024).toFixed(1)} KB
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleRestoreSnapshot(b.fileName)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Restore
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
