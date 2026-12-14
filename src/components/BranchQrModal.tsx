import React, { useEffect, useState } from 'react';
import { Check, Download, MapPin, QrCode, X } from 'lucide-react';
import QRCode from 'qrcode';
import type { PublicBranch } from '../shared/types';

interface BranchQrModalProps {
  branches: PublicBranch[];
  selectedBranchId: string;
  onSelectBranch: (branchId: string) => void;
  onClose: () => void;
}

export const BranchQrModal: React.FC<BranchQrModalProps> = ({
  branches,
  selectedBranchId,
  onSelectBranch,
  onClose,
}) => {
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [manualCode, setManualCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);

  useEffect(() => {
    const origin = window.location.origin;
    Promise.all(
      branches.map(async (b) => {
        const url = `${origin}/?branch=${encodeURIComponent(b.code)}`;
        const dataUrl = await QRCode.toDataURL(url, { width: 220, margin: 1 });
        return [b.id, dataUrl] as const;
      })
    ).then((entries) => {
      setQrMap(Object.fromEntries(entries));
    });
  }, [branches]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim().toUpperCase();
    const found = branches.find(
      (b) => b.code.toUpperCase() === cleaned || b.id.toUpperCase() === cleaned
    );
    if (!found) {
      setCodeError(`No active branch found for code "${cleaned}".`);
      return;
    }
    setCodeError(null);
    onSelectBranch(found.id);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <QrCode className="w-5 h-5 text-blue-600" />
            <div>
              <h3 className="text-base font-bold text-slate-900">Select Print Branch or Scan Counter QR</h3>
              <p className="text-xs text-slate-500">
                Scan the QR code posted at any KB Smart Print counter or choose your pickup branch below.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close branch selector"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Manual Branch Code entry */}
          <form onSubmit={handleManualSubmit} className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Enter Branch Code (e.g. KB-MAIN or KB-CAMPUS)"
              className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Switch Branch
            </button>
          </form>
          {codeError && <p className="text-xs font-medium text-red-600">{codeError}</p>}

          {/* Branches Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {branches.map((branch) => {
              const isSelected = branch.id === selectedBranchId;
              return (
                <div
                  key={branch.id}
                  className={`rounded-xl border p-4 transition-colors ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-mono font-semibold text-blue-700">{branch.code}</p>
                      <h4 className="mt-0.5 text-sm font-bold text-slate-900">{branch.name}</h4>
                      <p className="mt-1 flex items-start gap-1.5 text-xs text-slate-600">
                        <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-400" />
                        <span>{branch.address}</span>
                      </p>
                      <p className="mt-2 text-xs text-slate-600">
                        Print Agent:{' '}
                        <strong
                          className={
                            branch.agentStatus === 'online' ? 'text-emerald-700' : 'text-amber-700'
                          }
                        >
                          {branch.agentStatus === 'online'
                            ? 'Online (Auto-Release Active)'
                            : 'Offline (Cloud Queue Active)'}
                        </strong>
                      </p>
                    </div>
                    {qrMap[branch.id] && (
                      <img
                        src={qrMap[branch.id]}
                        alt={`QR code for ${branch.name}`}
                        className="w-20 h-20 rounded-lg border border-slate-200 bg-white p-1 shrink-0"
                      />
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 pt-3 border-t border-slate-200/80">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectBranch(branch.id);
                        onClose();
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors min-h-[38px] ${
                        isSelected
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                      {isSelected ? 'Selected Branch' : 'Use This Branch'}
                    </button>

                    {qrMap[branch.id] && (
                      <a
                        href={qrMap[branch.id]}
                        download={`kb-branch-qr-${branch.code.toLowerCase()}.png`}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download QR
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
