import React, { useEffect, useState } from 'react';
import { Download, MessageCircle, QrCode, Smartphone, Wrench, X } from 'lucide-react';
import QRCode from 'qrcode';
import { STANDALONE_APP_RELEASE_URL, STANDALONE_APP_REPOSITORY_URL } from '../utils/standaloneApp';

interface AppDownloadModalProps {
  onClose: () => void;
  onOpenFreeTools?: () => void;
}

export const AppDownloadModal: React.FC<AppDownloadModalProps> = ({ onClose, onOpenFreeTools }) => {
  const [qrDataUrl, setQrDataUrl] = useState('');
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(STANDALONE_APP_RELEASE_URL, { width: 200, margin: 1 })
      .then(url => { if (active) setQrDataUrl(url); })
      .catch(() => { if (active) setQrDataUrl(''); });
    return () => { active = false; };
  }, []);

  const whatsappShareLink = `https://wa.me/?text=${encodeURIComponent(
    `Download the standalone KB Smart Print App: ${STANDALONE_APP_RELEASE_URL}`
  )}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog" aria-modal="true" aria-label="KB Smart Print App downloads">
      <div className="w-full max-w-2xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden my-auto">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50 px-6 py-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">KB Smart Print App</h2>
              <p className="mt-0.5 text-xs text-slate-600">Download our new standalone application.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close app downloads"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
            <div className="md:col-span-8 space-y-3">
              <a href={STANDALONE_APP_RELEASE_URL} target="_blank" rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 transition-colors min-h-[46px]">
                <Download className="w-4 h-4" /> Download Latest Release
              </a>
              <p className="text-xs text-slate-600">Open the GitHub release and choose an available download for your device.</p>
              <a href={STANDALONE_APP_REPOSITORY_URL} target="_blank" rel="noopener noreferrer"
                className="inline-flex min-h-[40px] items-center text-xs font-semibold text-blue-700 hover:underline">
                View app repository
              </a>
              <div className="flex flex-wrap gap-2.5">
                <a href={whatsappShareLink} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 min-h-[40px]">
                  <MessageCircle className="w-4 h-4" /> Share on WhatsApp
                </a>
                {onOpenFreeTools && <button type="button" onClick={() => { onClose(); onOpenFreeTools(); }}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 min-h-[40px]">
                  <Wrench className="w-4 h-4 text-blue-600" /> Open Free Document Tools
                </button>}
              </div>
            </div>
            <div className="md:col-span-4 rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col items-center text-center">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <QrCode className="w-3.5 h-3.5 text-blue-600" /> Scan on Mobile
              </div>
              {qrDataUrl && <img src={qrDataUrl} alt="QR code for the latest KB Smart Print App release"
                className="mt-2.5 w-36 h-36 rounded-lg border border-slate-200 bg-white p-1.5" />}
              <p className="mt-2 text-[11px] text-slate-500">Scan to open the release page.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
