import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { FileText, Info, Link2, Printer, RefreshCw, Search, Shield } from 'lucide-react';
import type { AdminTab } from './components/AdminDashboard';
import { CustomerPrintPortal } from './components/CustomerPrintPortal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  STATIC_FALLBACK_BOOTSTRAP,
  apiUrl,
  clearApiBaseUrl,
  getApiBaseUrl,
  getSavedApiBaseUrl,
  normalizeBackendUrl,
  safeReadJson,
  setApiBaseUrl,
  type PublicBootstrap,
} from './utils/api';

const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const FreeToolsSuite = lazy(() =>
  import('./components/FreeToolsSuite').then((m) => ({ default: m.FreeToolsSuite }))
);
const OrderTrackingView = lazy(() =>
  import('./components/OrderTrackingView').then((m) => ({ default: m.OrderTrackingView }))
);

type AppView = 'print' | 'track' | 'tools' | 'admin';

export default function App() {
  const [view, setView] = useState<AppView>('print');
  const [bootstrap, setBootstrap] = useState<PublicBootstrap | null>(null);
  const [staticHostMode, setStaticHostMode] = useState(false);
  const [retryingBackend, setRetryingBackend] = useState(false);
  const [backendCheckError, setBackendCheckError] = useState<string | null>(null);
  const [showBackendForm, setShowBackendForm] = useState(false);
  const [backendUrlInput, setBackendUrlInput] = useState(() => getApiBaseUrl());
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');
  const [qrWarning,setQrWarning]=useState('');
  const [trackingOrderId, setTrackingOrderId] = useState<string>('');
  const [incomingShareId, setIncomingShareId] = useState<string | null>(null);
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab>('orders');
  const pendingPrintUploads = useRef(false);
  const initialUrlApplied = useRef(false);
  const updatePendingPrintUploads = useCallback((pending: boolean) => { pendingPrintUploads.current = pending; }, []);
  const navigateView = (next: AppView) => {
    if (view === 'print' && next !== 'print' && pendingPrintUploads.current &&
        !window.confirm('Are you sure you want to leave Print Studio? Your uploaded documents and print settings will be lost.')) return false;
    // Keep the address in sync so refreshing the admin does not return to Print Studio.
    const url = new URL(window.location.href);
    url.searchParams.set('view', next);
    if (next !== 'admin') url.searchParams.delete('tab');
    if (next !== 'track') url.searchParams.delete('order');
    if (next !== 'print') url.searchParams.delete('shareId');
    window.history.replaceState(window.history.state, '', url.toString());
    setView(next);
    return true;
  };

  const openAdminAt = (tab: AdminTab) => {
    if (navigateView('admin')) {
      setAdminInitialTab(tab);
      const url = new URL(window.location.href);
      url.searchParams.set('tab', tab);
      window.history.replaceState(window.history.state, '', url.toString());
    }
  };

  const applyUrlParams = useCallback((branches: PublicBootstrap['branches']) => {
    const params = new URLSearchParams(window.location.search);
    const qrBranch = params.get('branch');
    const qrOrder = params.get('order');
    const targetView = params.get('view');
    const targetTab = params.get('tab');
    const shareId = params.get('shareId');

    // Deep links are consumed once. Background catalog/printer refreshes must
    // never change the current screen, replay a share, or reset the admin tab.
    if (!initialUrlApplied.current) {
      initialUrlApplied.current = true;
      if (targetTab && ['orders', 'printers', 'pricing', 'reports', 'branches', 'promotions', 'staff', 'system', 'security'].includes(targetTab)) {
        setAdminInitialTab(targetTab as AdminTab);
      }

      if (shareId && /^[a-f0-9]{32}$/.test(shareId)) {
        setIncomingShareId(shareId);
        setView('print');
        const cleanedUrl = new URL(window.location.href);
        cleanedUrl.searchParams.delete('shareId');
        window.history.replaceState({}, '', cleanedUrl.toString());
      } else if (qrOrder) {
        setTrackingOrderId(qrOrder.toUpperCase());
        setView('track');
      } else if (
        targetView === 'print' ||
        targetView === 'track' ||
        targetView === 'tools' ||
        targetView === 'admin'
      ) {
        setView(targetView);
      }
    }

    setSelectedBranchId((prev) => {
      if (!prev && qrBranch) {
        const matched = branches.find(
          (b) =>
            b.code.toUpperCase() === qrBranch.toUpperCase() ||
            b.id.toLowerCase() === qrBranch.toLowerCase()
        );
        if (matched) return matched.id;
      }
      if (prev && branches.some((b) => b.id === prev)) return prev;
      return branches[0]?.id || '';
    });
  }, []);

  const fetchPublicBootstrap = useCallback(
    async (isManualRetry = false) => {
      if (isManualRetry) {
        setRetryingBackend(true);
        setBackendCheckError(null);
      }
      const targetUrl = apiUrl('/api/public/bootstrap');
      try {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 10_000);
        let res: Response;
        try {
          res = await fetch(targetUrl, {
            cache: 'no-store',
            signal: controller.signal,
          });
        } finally {
          window.clearTimeout(timeoutId);
        }
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) {
          throw new Error(
            getApiBaseUrl()
              ? `Backend at ${getApiBaseUrl()} responded with HTTP ${res.status} (expected JSON). Verify the Worker/server URL and ALLOWED_ORIGINS.`
              : 'No backend API detected on this static host. Click "Connect Backend URL" to link your Cloudflare Worker or Node.js server.'
          );
        }
        const data = await safeReadJson<PublicBootstrap>(res);
        if (!data || !Array.isArray(data.branches) || !data.pricing) {
          throw new Error('Backend returned unexpected catalog format.');
        }
        setBootstrap(data);
        setStaticHostMode(false);
        setBackendCheckError(null);
        setShowBackendForm(false);
        applyUrlParams(data.branches);
      } catch (err) {
        setBootstrap((prev) => prev || STATIC_FALLBACK_BOOTSTRAP);
        setStaticHostMode(true);
        if (isManualRetry) {
          const msg =
            err instanceof Error && err.name === 'AbortError'
              ? 'Backend check timed out after 10 seconds.'
              : err instanceof Error
                ? err.message
                : 'Could not reach backend server.';
          setBackendCheckError(msg);
        }
        applyUrlParams(STATIC_FALLBACK_BOOTSTRAP.branches);
      } finally {
        if (isManualRetry) {
          setRetryingBackend(false);
        }
      }
    },
    [applyUrlParams]
  );

  useEffect(() => {
    // Allow deep-linking a backend URL via ?api=https://kb-smart-print.yourname.workers.dev
    const params = new URLSearchParams(window.location.search);
    const apiParam = params.get('api');
    if (apiParam && !['kb-smart-print.pages.dev','print.kbenterprisess.co.in'].includes(location.hostname) && normalizeBackendUrl(apiParam)) {
      try {
        const saved = setApiBaseUrl(apiParam);
        setBackendUrlInput(saved);
        const cleaned = new URL(window.location.href);
        cleaned.searchParams.delete('api');
        window.history.replaceState({}, '', cleaned.toString());
      } catch {
        // ignore invalid query param
      }
    }
    fetchPublicBootstrap(false);
  }, [fetchPublicBootstrap]);

  const handleSaveBackendUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setBackendCheckError(null);
    try {
      const normalized = setApiBaseUrl(backendUrlInput);
      setBackendUrlInput(normalized);
      await fetchPublicBootstrap(true);
    } catch (err) {
      setBackendCheckError(err instanceof Error ? err.message : 'Invalid backend URL.');
    }
  };

  const handleResetBackendUrl = async () => {
    clearApiBaseUrl();
    setBackendUrlInput(getApiBaseUrl());
    setBackendCheckError(null);
    await fetchPublicBootstrap(true);
  };

  useEffect(()=>{
    const params=new URLSearchParams(location.search),qr=params.get('qr'),branch=params.get('branch');
    if(!qr||!branch||!bootstrap||staticHostMode)return;
    let active=true;
    fetch(apiUrl('/api/public/branch-qr?branch='+encodeURIComponent(branch)+'&token='+encodeURIComponent(qr)),{cache:'no-store'})
      .then(async r=>{const data=await safeReadJson<{valid?:boolean}>(r);if(active&&(!r.ok||!data.valid)){setQrWarning('This counter QR has expired. Please choose your branch below or scan its latest QR.');setSelectedBranchId('')}})
      .catch(()=>{if(active)setQrWarning('Could not verify this counter QR. Choose your branch manually before ordering.')});
    return()=>{active=false};
  },[bootstrap,staticHostMode]);
  const handleSelectBranch = (branchId: string) => {
    setSelectedBranchId(branchId);
    const branch = bootstrap?.branches.find((b) => b.id === branchId);
    if (branch) {
      const url = new URL(window.location.href);
      url.searchParams.set('branch', branch.code);
      url.searchParams.delete('qr');
      setQrWarning('');
      window.history.replaceState({}, '', url.toString());
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 pb-16 md:pb-0">
      {/* Top Bar Contract: Exactly 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 md:gap-5 px-3 sm:px-6 lg:px-8 h-14 md:h-16">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigateView('print')}
            className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            KB Smart Print
          </button>

          {/* Zone 2: 4 Clean Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => navigateView('print')}
              className={`transition-colors whitespace-nowrap shrink-0 py-1 ${
                view === 'print'
                  ? 'text-slate-900 border-b-2 border-blue-600 font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              Print Studio
            </button>
            <button
              type="button"
              onClick={() => navigateView('track')}
              className={`transition-colors whitespace-nowrap shrink-0 py-1 ${
                view === 'track'
                  ? 'text-slate-900 border-b-2 border-blue-600 font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              Track Order
            </button>
            <button
              type="button"
              onClick={() => navigateView('tools')}
              className={`transition-colors whitespace-nowrap shrink-0 py-1 ${
                view === 'tools'
                  ? 'text-slate-900 border-b-2 border-blue-600 font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              Free Tools
            </button>
            <button
              type="button"
              onClick={() => navigateView('admin')}
              className={`transition-colors whitespace-nowrap shrink-0 py-1 ${
                view === 'admin'
                  ? 'text-slate-900 border-b-2 border-blue-600 font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              Admin
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact label="Install App" />
            <button
              type="button"
              onClick={() => navigateView(view === 'print' ? 'track' : 'print')}
              className="hidden sm:inline-flex rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
            >
              {view === 'print' ? 'Track Order' : 'Print Files'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {staticHostMode && (
          <div className="border-b border-amber-200 bg-amber-50">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-2.5 space-y-2.5 text-xs text-amber-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Info className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    <strong>Static Frontend Mode:</strong> Free Document Tools &amp; price
                    estimation work right here. To enable live orders, UPI verification, Admin
                    Dashboard, and Windows Print Agent, connect your Cloudflare Worker or Node.js
                    backend URL (or set{' '}
                    <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">
                      VITE_API_BASE_URL
                    </code>
                    ).
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowBackendForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-amber-900 px-2.5 py-1 font-semibold text-white hover:bg-amber-950 transition-colors cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    {showBackendForm ? 'Hide Setup' : 'Connect Backend URL'}
                  </button>
                  <button
                    type="button"
                    disabled={retryingBackend}
                    onClick={() => fetchPublicBootstrap(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100 transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${retryingBackend ? 'animate-spin' : ''}`} />
                    {retryingBackend ? 'Checking...' : 'Retry Backend'}
                  </button>
                </div>
              </div>

              {showBackendForm && (
                <form
                  onSubmit={handleSaveBackendUrl}
                  className="flex flex-wrap items-center gap-2 pt-1 border-t border-amber-200/80"
                >
                  <input
                    type="url"
                    value={backendUrlInput}
                    onChange={(e) => setBackendUrlInput(e.target.value)}
                    placeholder="https://kb-smart-print.yourname.workers.dev"
                    className="flex-1 min-w-[240px] rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={retryingBackend || !backendUrlInput.trim()}
                    className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                  >
                    {retryingBackend ? 'Connecting...' : 'Save & Connect'}
                  </button>
                  {getSavedApiBaseUrl() && (
                    <button
                      type="button"
                      disabled={retryingBackend}
                      onClick={handleResetBackendUrl}
                      className="rounded-md border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </form>
              )}

              {backendCheckError && (
                <p className="text-[11px] font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5">
                  {backendCheckError}
                </p>
              )}
            </div>
          </div>
        )}

        {qrWarning&&<div role="alert" className="mx-auto max-w-7xl rounded-lg bg-amber-50 text-amber-900 px-4 py-3">{qrWarning}</div>}
        {!bootstrap ? (
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 space-y-4">
            <div className="h-8 w-64 rounded-lg bg-slate-200 animate-pulse" />
            <div className="h-44 w-full rounded-2xl bg-slate-200 animate-pulse" />
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 h-64 rounded-2xl bg-slate-200 animate-pulse" />
              <div className="lg:col-span-4 h-64 rounded-2xl bg-slate-200 animate-pulse" />
            </div>
          </div>
        ) : (
          <>
            {view === 'print' && (
              <CustomerPrintPortal
                branches={bootstrap.branches}
                selectedBranchId={selectedBranchId}
                onSelectBranch={handleSelectBranch}
                pricing={bootstrap.pricing}
                promotions={bootstrap.promotions}
                paymentSettings={bootstrap.paymentSettings}
                incomingShareId={incomingShareId}
                onShareConsumed={() => setIncomingShareId(null)}
                onPendingUploadsChange={updatePendingPrintUploads}
                onOpenFreeTools={() => navigateView('tools')}
                onOrderCreatedNavigateTrack={(orderId) => {
                  if (navigateView('track')) {setTrackingOrderId(orderId);const url=new URL(location.href);url.searchParams.set('order',orderId);history.replaceState(history.state,'',url.toString());}
                }}
              />
            )}

            <Suspense
              fallback={
                <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 space-y-4">
                  <div className="h-8 w-56 rounded-lg bg-slate-200 animate-pulse" />
                  <div className="h-64 w-full rounded-2xl bg-slate-200 animate-pulse" />
                </div>
              }
            >
              {view === 'track' && <OrderTrackingView initialOrderId={trackingOrderId} />}

              {view === 'tools' && <FreeToolsSuite />}

              {view === 'admin' && (
                <AdminDashboard
                  initialTab={adminInitialTab}
                  onPublicDataChanged={fetchPublicBootstrap}
                />
              )}
            </Suspense>
          </>
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>
            © {new Date().getFullYear()} KB Smart Print – Smart Print &amp; Digital Services ·
            print.kbenterprisess.co.in
          </p>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => navigateView('print')} className="hover:text-slate-900">
              Print Studio
            </button>
            <button type="button" onClick={() => navigateView('tools')} className="hover:text-slate-900">
              Free Tools
            </button>
            <a href="/privacy.html" className="hover:text-slate-900">Privacy Policy</a>
            <a href="/terms.html" className="hover:text-slate-900">Terms of Service</a>
            <button type="button" onClick={() => navigateView('track')} className="hover:text-slate-900">
              Track Order
            </button>
            <button
              type="button"
              onClick={() => openAdminAt('orders')}
              className="hover:text-slate-900"
            >
              Staff Login
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Thumb-Zone Navigation Bar (compact h-14, keeps total sticky < 15% height) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md grid grid-cols-4 h-14"
      >
        {(
          [
            ['print', 'Print', Printer],
            ['track', 'Track', Search],
            ['tools', 'Tools', FileText],
            ['admin', 'Admin', Shield],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = view === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => navigateView(id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                active ? 'text-blue-600' : 'text-slate-500'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <OfflineIndicator />
    </div>
  );
}
