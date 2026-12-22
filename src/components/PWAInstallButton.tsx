import React from 'react';
import { Download } from 'lucide-react';
import { STANDALONE_APP_RELEASE_URL } from '../utils/standaloneApp';

interface PWAInstallButtonProps {
  compact?: boolean;
  label?: string;
}

// The existing install action now opens the standalone app's release page.
export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  label,
}) => (
  <a
    href={STANDALONE_APP_RELEASE_URL}
    target="_blank"
    rel="noopener noreferrer"
    aria-label="Install KB Smart Print App (opens in a new tab)"
    title="Download the standalone KB Smart Print App"
    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
  >
    <Download className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
    {label || (compact ? 'Install App' : 'Install KB Smart Print App')}
  </a>
);
