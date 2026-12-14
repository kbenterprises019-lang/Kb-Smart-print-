import React, { useCallback, useEffect, useState } from 'react';
import { FileText, Printer, Search, Shield } from 'lucide-react';
import { AdminDashboard, type AdminTab } from './components/AdminDashboard';
import { CustomerPrintPortal } from './components/CustomerPrintPortal';
import { FreeToolsSuite } from './components/FreeToolsSuite';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OrderTrackingView } from './components/OrderTrackingView';
import type {
  PaymentGatewaySettings,
  PricingRule,
  PromotionBanner,
  PublicBranch,
} from './shared/types';

type AppView = 'print' | 'track' | 'tools' | 'admin';

interface PublicBootstrap {
  pricing: PricingRule;
  branches: PublicBranch[];
  promotions: PromotionBanner[];
  paymentSettings: PaymentGatewaySettings;
}

export default function App() {
  const [view, setView] = useState<AppView>('print');
  const [bootstrap, setBootstrap] = useState<PublicBootstrap | null>(null);
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');
  const [trackingOrderId, setTrackingOrderId] = useState<string>('');
  const [incomingShareId, setIncomingShareId] = useState<string | null>(null);
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab>('orders');
  const [loadError, setLoadError] = useState<string | null>(null);

  const openAdminAt = (tab: AdminTab) => {
    setAdminInitialTab(tab);
    setView('admin');
  };

  const fetchPublicBootstrap = useCallback(async () => {
    try {
      const res = await fetch('/api/public/bootstrap');
      if (!res.ok) throw new Error('Unable to reach KB Smart Print cloud backend.');
      const data = (await res.json()) as PublicBootstrap;
      setBootstrap(data);
      setLoadError(null);

      // Honor ?branch=CODE, ?order=ID, ?view=print|track|tools|admin, ?tab=printers, and ?shareId=...
      const params = new URLSearchParams(window.location.search);
      const qrBranch = params.get('branch');
      const qrOrder = params.get('order');
      const targetView = params.get('view');
      const targetTab = params.get('tab');
      const shareId = params.get('shareId');

      if (targetTab === 'printers') {
        setAdminInitialTab('printers');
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

      setSelectedBranchId((prev) => {
        if (qrBranch) {
          const matched = data.branches.find(
            (b) =>
              b.code.toUpperCase() === qrBranch.toUpperCase() ||
              b.id.toLowerCase() === qrBranch.toLowerCase()
          );
          if (matched) return matched.id;
        }
        if (prev && data.branches.some((b) => b.id === prev)) return prev;
        return data.branches[0]?.id || '';
      });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Service temporarily unavailable.');
    }
  }, []);

  useEffect(() => {
    fetchPublicBootstrap();
  }, [fetchPublicBootstrap]);

  const handleSelectBranch = (branchId: string) => {
    setSelectedBranchId(branchId);
    const branch = bootstrap?.branches.find((b) => b.id === branchId);
    if (branch) {
      const url = new URL(window.location.href);
      url.searchParams.set('branch', branch.code);
      window.history.replaceState({}, '', url.toString());
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 pb-16 md:pb-0">
      {/* Top Bar Contract: Exactly 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8 h-14 md:h-16">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setView('print')}
            className="text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            KB Smart Print
          </button>

          {/* Zone 2: 4 Clean Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setView('print')}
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
              onClick={() => setView('track')}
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
              onClick={() => setView('tools')}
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
              onClick={() => setView('admin')}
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
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setView(view === 'print' ? 'track' : 'print')}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
            >
              {view === 'print' ? 'Track Order' : 'Print Files'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {loadError && !bootstrap ? (
          <div className="mx-auto max-w-lg px-4 py-16 text-center space-y-4">
            <p className="text-sm font-semibold text-red-700">{loadError}</p>
            <button
              type="button"
              onClick={fetchPublicBootstrap}
              className="rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white"
            >
              Retry Connection
            </button>
          </div>
        ) : !bootstrap ? (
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
                onOpenFreeTools={() => setView('tools')}
                onOpenAdmin={() => openAdminAt('printers')}
                onOrderCreatedNavigateTrack={(orderId) => {
                  setTrackingOrderId(orderId);
                  setView('track');
                }}
              />
            )}

            {view === 'track' && <OrderTrackingView initialOrderId={trackingOrderId} />}

            {view === 'tools' && <FreeToolsSuite />}

            {view === 'admin' && (
              <AdminDashboard
                initialTab={adminInitialTab}
                onPublicDataChanged={fetchPublicBootstrap}
              />
            )}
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
            <button type="button" onClick={() => setView('print')} className="hover:text-slate-900">
              Print Studio
            </button>
            <button type="button" onClick={() => setView('tools')} className="hover:text-slate-900">
              Free Tools
            </button>
            <button type="button" onClick={() => setView('track')} className="hover:text-slate-900">
              Track Order
            </button>
            <button
              type="button"
              onClick={() => openAdminAt('printers')}
              className="hover:text-slate-900"
            >
              PC &amp; Printer Setup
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
              onClick={() => setView(id)}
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
