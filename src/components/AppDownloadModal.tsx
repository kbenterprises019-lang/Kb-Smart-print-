import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  MessageCircle,
  Monitor,
  QrCode,
  Share2,
  Smartphone,
  Wrench,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface AppDownloadModalProps {
  branchCode?: string;
  branchName?: string;
  onClose: () => void;
  onOpenFreeTools?: () => void;
  onOpenAdminWindowsSetup?: () => void;
}

export const AppDownloadModal: React.FC<AppDownloadModalProps> = ({
  branchCode,
  branchName,
  onClose,
  onOpenFreeTools,
  onOpenAdminWindowsSetup,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [installUrl, setInstallUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    const base = window.location.origin;
    const url = branchCode
      ? `${base}/?branch=${encodeURIComponent(branchCode)}&view=print`
      : `${base}/?view=print`;
    setInstallUrl(url);
    QRCode.toDataURL(url, { width: 200, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [branchCode]);

  const handleInstallClick = async () => {
    setInstalling(true);
    try {
      await install();
    } finally {
      setInstalling(false);
    }
  };

  const whatsappShareLink = `https://wa.me/?text=${encodeURIComponent(
    `KB Smart Print${branchName ? ` (${branchName})` : ''} — Print documents & use Free Word/Excel/PDF Tools on mobile: ${installUrl}`
  )}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Install KB Smart Print Mobile App"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50 px-6 py-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Install KB Smart Print Mobile App
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Share PDFs, Word files &amp; photos directly from WhatsApp and use Free Document Tools
                in one tap.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close mobile app modal"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          {/* Primary Install Action Row */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
            <div className="md:col-span-8 space-y-3">
              {isInstalled ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-center gap-3 text-sm text-emerald-900">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div>
                    <p className="font-bold">KB Smart Print App is already installed!</p>
                    <p className="text-xs text-emerald-800 mt-0.5">
                      You can share files directly from WhatsApp using Android Share → KB Print.
                    </p>
                  </div>
                </div>
              ) : isInstallable ? (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={installing}
                    onClick={handleInstallClick}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 transition-colors min-h-[46px]"
                  >
                    <Download className="w-4 h-4" />
                    {installing ? 'Opening Install Prompt…' : 'Install KB Smart Print Now (1-Tap)'}
                  </button>
                  <p className="text-xs text-slate-500">
                    Installs directly on Android, Windows, or Chrome without Play Store storage bloat
                    and unlocks direct WhatsApp Share-to-Print.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs text-slate-700">
                  <p className="font-bold text-slate-900">
                    {isIOS ? 'Install on iPhone / iPad (Safari)' : 'Install on Android (Chrome / Edge)'}
                  </p>
                  {isIOS ? (
                    <ol className="list-decimal list-inside space-y-1">
                      <li>
                        Tap the <strong>Share</strong> icon in Safari&apos;s bottom toolbar.
                      </li>
                      <li>
                        Scroll down and tap <strong>Add to Home Screen</strong>.
                      </li>
                      <li>
                        Tap <strong>Add</strong> to place <strong>KB Print</strong> on your home
                        screen.
                      </li>
                    </ol>
                  ) : (
                    <ol className="list-decimal list-inside space-y-1">
                      <li>
                        Open this link in <strong>Google Chrome</strong> on your Android phone.
                      </li>
                      <li>
                        Tap the <strong>three-dot menu (⋮)</strong> → <strong>Install app</strong>{' '}
                        (or <strong>Add to Home screen</strong>).
                      </li>
                      <li>
                        Confirm <strong>Install</strong> — <strong>KB Print</strong> will appear in
                        your app drawer and WhatsApp Share sheet.
                      </li>
                    </ol>
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-2.5 pt-1">
                <a
                  href={whatsappShareLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 min-h-[40px]"
                >
                  <MessageCircle className="w-4 h-4" />
                  Save / Share Link on WhatsApp
                </a>
                {onOpenFreeTools && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenFreeTools();
                    }}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 min-h-[40px]"
                  >
                    <Wrench className="w-4 h-4 text-blue-600" />
                    Open Free Document Tools
                  </button>
                )}
              </div>
            </div>

            {/* Scannable Mobile Install QR Code */}
            <div className="md:col-span-4 rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col items-center text-center">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <QrCode className="w-3.5 h-3.5 text-blue-600" />
                <span>Scan on Mobile</span>
              </div>
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Scan to open and install KB Smart Print on mobile"
                  className="mt-2.5 w-36 h-36 rounded-lg border border-slate-200 bg-white p-1.5"
                />
              ) : (
                <div className="mt-2.5 w-36 h-36 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-xs text-slate-400">
                  Loading QR…
                </div>
              )}
              <p className="mt-2 text-[11px] text-slate-500">
                Scan with phone camera to install instantly
              </p>
            </div>
          </div>

          {/* Direct WhatsApp File Sending Steps */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Share2 className="w-4 h-4 text-emerald-700" />
              <span>How to Send Files Directly from WhatsApp to KB Smart Print</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-700">
              <div className="rounded-lg bg-white border border-emerald-100 p-3">
                <p className="font-bold text-slate-900">1. Open in WhatsApp</p>
                <p className="mt-1 text-slate-600">
                  Tap any PDF, Word, Excel, PowerPoint, or photo in your WhatsApp chat.
                </p>
              </div>
              <div className="rounded-lg bg-white border border-emerald-100 p-3">
                <p className="font-bold text-slate-900">2. Tap Share → KB Print</p>
                <p className="mt-1 text-slate-600">
                  On Android, pick <strong>KB Print</strong> in the Share menu. Files load straight
                  into Print Studio.
                </p>
              </div>
              <div className="rounded-lg bg-white border border-emerald-100 p-3">
                <p className="font-bold text-slate-900">3. Pick B&amp;W or Colour</p>
                <p className="mt-1 text-slate-600">
                  Choose Black &amp; White or Colour, pay via UPI, and collect at your selected
                  branch.
                </p>
              </div>
            </div>
          </div>

          {/* Easy Free Tools Shortcut Overview */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <FileText className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
              <div className="text-xs text-slate-600">
                <p className="font-bold text-slate-900">
                  Built-in Free Tools (English &amp; Kannada)
                </p>
                <p className="mt-0.5">
                  Long-press the installed KB Print app icon anytime to jump directly into Free Word,
                  Excel, PowerPoint, PDF Merge/Split/Compress, JPG↔PDF, and Photo Crop tools.
                </p>
              </div>
            </div>
            {onOpenAdminWindowsSetup && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAdminWindowsSetup();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                <Monitor className="w-3.5 h-3.5" />
                Shop PC Setup
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
