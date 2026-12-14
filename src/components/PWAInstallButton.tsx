import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { AppDownloadModal } from './AppDownloadModal';

interface PWAInstallButtonProps {
  compact?: boolean;
  label?: string;
  branchCode?: string;
  branchName?: string;
  onOpenFreeTools?: () => void;
  onOpenAdminWindowsSetup?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  label,
  branchCode,
  branchName,
  onOpenFreeTools,
  onOpenAdminWindowsSetup,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
      >
        <Download className="w-3.5 h-3.5 text-blue-400" />
        {label || (compact ? 'Install App' : 'Install Mobile App')}
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
      >
        <Smartphone className="w-3.5 h-3.5 text-blue-600" />
        {label || (compact ? 'Mobile App' : isIOS ? 'Install on iPhone' : 'Download Mobile App')}
      </button>

      {showGuide && (
        <AppDownloadModal
          branchCode={branchCode}
          branchName={branchName}
          onClose={() => setShowGuide(false)}
          onOpenFreeTools={onOpenFreeTools}
          onOpenAdminWindowsSetup={onOpenAdminWindowsSetup}
        />
      )}
    </>
  );
};
