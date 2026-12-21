import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Building2,
  CheckCircle2,
  DatabaseBackup,
  Download,
  IndianRupee,
  Lock,
  LogOut,
  Megaphone,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { formatINR } from '../shared/pricing';
import { exportRowsToCsv, exportRowsToXlsx } from '../utils/spreadsheetXlsx';
import type {
  BackupSnapshotMeta,
  Branch,
  CustomerSummary,
  PaymentGatewaySettings,
  PricingRule,
  PrintOrder,
  PromotionBanner,
  StaffMember,
} from '../shared/types';
import { apiUrl, getApiBaseUrl, safeReadJson } from '../utils/api';
import { triggerBlobDownload } from '../utils/officeExporters';
import { SecuritySettings } from './SecuritySettings';
import { AdminConfigPanels } from './AdminConfigPanels';

export type AdminTab =
  | 'orders'
  | 'printers'
  | 'pricing'
  | 'reports'
  | 'branches'
  | 'promotions'
  | 'staff'
  | 'system'
  | 'security';

interface AdminDashboardProps {
  initialTab?: AdminTab;
  onPublicDataChanged: () => void;
}

interface OverviewData {
  pricing: PricingRule;
  paymentSettings: PaymentGatewaySettings;
  branches: Branch[];
  promotions: PromotionBanner[];
  orders: PrintOrder[];
  customers: CustomerSummary[];
  staff: StaffMember[];
  backups: BackupSnapshotMeta[];
}

const ADMIN_SESSION_KEY = 'kb_smart_print_admin_session_v1';
type AdminSession = { token: string; admin: StaffMember; apiBase: string; remembered?: boolean };
const ADMIN_LOGOUT_EVENT = 'kb_smart_print_admin_logout';
const TRUSTED_PREF = 'kb_smart_print_trusted_device';
const hasTrustedPreference = () => { try { return window.localStorage.getItem(TRUSTED_PREF)==='yes'; } catch { return false; } };
function setTrustedPreference(enabled: boolean) { try { if (enabled) window.localStorage.setItem(TRUSTED_PREF,'yes'); else window.localStorage.removeItem(TRUSTED_PREF); } catch { /* storage may be unavailable */ } }
const TRUSTED_SESSION_URL = '/api/trusted-admin-session';
const isShopWebsite = () => window.location.origin === 'https://kb-smart-print.pages.dev';
type TrustedSessionResult = { token?: string; admin?: StaffMember; remembered?: boolean; error?: string; ok?: boolean };
async function trustedSessionAction(body: Record<string, string>): Promise<{res: Response; data: TrustedSessionResult}> {
  const res = await fetch(TRUSTED_SESSION_URL, {
    method: 'POST', credentials: 'same-origin', cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
    headers: { 'Content-Type': 'application/json', 'X-KB-Admin-Session': '1' },
    body: JSON.stringify(body),
  });
  return {res, data: await safeReadJson<TrustedSessionResult>(res)};
}

function clearSavedAdminSession() {
  try { window.sessionStorage.removeItem(ADMIN_SESSION_KEY); } catch { /* storage may be unavailable */ }
}

function readSavedAdminSession(): AdminSession | null {
  try {
    const raw = window.sessionStorage.getItem(ADMIN_SESSION_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as AdminSession;
    if (
      saved.apiBase === getApiBaseUrl() &&
      typeof saved.token === 'string' && saved.token.length > 0 &&
      typeof saved.admin?.id === 'string' && typeof saved.admin.fullName === 'string' &&
      ['owner', 'manager', 'operator'].includes(saved.admin.role)
    ) return saved;
  } catch { /* invalid or unavailable session storage */ }
  clearSavedAdminSession();
  return null;
}

function saveAdminSession(token: string, admin: StaffMember, remembered = false) {
  // Store only the server-issued session and public staff fields in this tab,
  // never the password. The server checks the token's signature and expiry.
  const { id, username, fullName, role, branchIds, isActive, createdAt, lastLoginAt } = admin;
  try {
    const session: AdminSession = { token, admin: { id, username, fullName, role, branchIds, isActive, createdAt, lastLoginAt }, apiBase: getApiBaseUrl(), remembered };
    window.sessionStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
  } catch { /* the current in-memory login still works */ }
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  initialTab = 'orders',
  onPublicDataChanged,
}) => {
  const [restoredSession] = useState(readSavedAdminSession);
  const [token, setToken] = useState<string | null>(restoredSession?.token ?? null);
  const [adminUser, setAdminUser] = useState<StaffMember | null>(restoredSession?.admin ?? null);
  const sessionToken = useRef(token);
  const rememberedRef = useRef(Boolean(restoredSession?.remembered));
  const [remembered, setRemembered] = useState(Boolean(restoredSession?.remembered));
  const [rememberAvailable, setRememberAvailable] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(false);
  const [restoringDevice, setRestoringDevice] = useState(isShopWebsite() && !restoredSession && hasTrustedPreference());
  const [logoutBusy, setLogoutBusy] = useState(false);
  const mounted = useRef(false);
  const overviewFetching = useRef(false);
  const overviewRequest = useRef<AbortController | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [needsFirstRunSetup, setNeedsFirstRunSetup] = useState<boolean | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Login / First-run setup form
  const [username, setUsername] = useState('owner');
  const [fullName, setFullName] = useState('KB Smart Print Owner');
  const [password, setPassword] = useState('');

  // Dashboard state
  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [notice, setNotice] = useState<{ text: string; isError: boolean } | null>(null);

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  // Order filters & modal action inputs
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('pending');
  const [forgotPassword,setForgotPassword]=useState(false);
  const [quickAction,setQuickAction]=useState<string|null>(null);
  const quickInFlight=useRef(false);
  const [orderSearch, setOrderSearch] = useState('');
  const [actionOrder, setActionOrder] = useState<{
    order: PrintOrder;
    mode: 'verify' | 'reprint' | 'refund';
  } | null>(null);
  const [actionInput1, setActionInput1] = useState('');
  const [actionInput2, setActionInput2] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const orderActionInFlight = useRef(false);
  const [actionError, setActionError] = useState<string | null>(null);
  useEffect(() => { setActionError(null); }, [actionOrder]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      overviewRequest.current?.abort();
      overviewRequest.current = null;
      overviewFetching.current = false;
    };
  }, []);

  useEffect(() => {
    fetch(apiUrl('/api/auth/status'), { cache: 'no-store', signal: AbortSignal.timeout(15_000) })
      .then((r) => safeReadJson<{ needsFirstRunSetup?: boolean }>(r))
      .then((data) => {
        setNeedsFirstRunSetup(Boolean(data.needsFirstRunSetup));
      })
      .catch(() => setNeedsFirstRunSetup(false));
  }, []);

  const notify = useCallback((text: string, isError = false) => {
    setNotice({ text, isError });
  }, []);

  const logout = useCallback((message: string | null = null) => {
    sessionToken.current = null;
    rememberedRef.current = false;
    setRemembered(false);
    setTrustedPreference(false);
    overviewRequest.current?.abort();
    overviewRequest.current = null;
    overviewFetching.current = false;
    clearSavedAdminSession();
    setToken(null);
    setAdminUser(null);
    setOverview(null);
    setOverviewError(null);
    setLoadingOverview(false);
    setPassword('');
    setAuthError(message);
    setNotice(null);
    setActionOrder(null);
    setActionInput1('');
    setActionInput2('');
  }, []);

  const startSession = useCallback((nextToken: string, nextAdmin: StaffMember, remember = false) => {
    if (!mounted.current) return;
    sessionToken.current = nextToken;
    rememberedRef.current = remember;
    setRemembered(remember);
    setTrustedPreference(remember);
    saveAdminSession(nextToken, nextAdmin, remember);
    setToken(nextToken);
    setAdminUser(nextAdmin);
    setOverview(null);
    setOverviewError(null);
    setPassword('');
    setNeedsFirstRunSetup(false);
  }, []);

  // Only the first-party production website can restore a trusted device.
  useEffect(() => {
    if (!isShopWebsite()) return;
    let cancelled = false;
    (async () => {
      try {
        const status = await fetch(TRUSTED_SESSION_URL, { cache: 'no-store', credentials: 'same-origin', headers: { 'X-KB-Admin-Session': '1' }, signal: AbortSignal.timeout(12_000) });
        const supported = status.ok && (await safeReadJson<{supported?: boolean}>(status)).supported === true;
        if (cancelled || !mounted.current) return;
        setRememberAvailable(supported);
        if (supported && !sessionToken.current && hasTrustedPreference()) {
          const {res,data} = await trustedSessionAction({action:'restore'});
          if (!cancelled && mounted.current && !sessionToken.current && res.ok && data.token && data.admin && data.remembered) {
            startSession(data.token,data.admin,true);
          } else if (!cancelled && (res.status === 401 || res.status === 403)) setTrustedPreference(false);
        }
      } catch { /* normal sign-in remains available even if trusted login is unavailable */ }
      finally { if (!cancelled && mounted.current) setRestoringDevice(false); }
    })();
    return () => { cancelled = true; };
  }, [startSession]);

  useEffect(() => {
    const listener = (event: StorageEvent) => {
      if (event.key === ADMIN_LOGOUT_EVENT) logout('You signed out in another tab.');
    };
    window.addEventListener('storage',listener);
    return () => window.removeEventListener('storage',listener);
  }, [logout]);

  const handleLogout = async () => {
    if (logoutBusy) return;
    setLogoutBusy(true);
    try {
      if (isShopWebsite() && (rememberedRef.current || hasTrustedPreference())) {
        const {res,data} = await trustedSessionAction({action:'logout'});
        if (!res.ok || !data.ok) throw new Error(data.error || 'Could not securely sign out. Please retry.');
      }
      logout();
      try { window.localStorage.setItem(ADMIN_LOGOUT_EVENT, String(Date.now())); } catch { /* no sensitive data is stored here */ }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Logout failed. Please retry.';
      notify(message, true);
      if (!overview) setOverviewError(message);
    } finally { setLogoutBusy(false); }
  };

  const loadOverview = useCallback(async () => {
    if (!token || sessionToken.current !== token || overviewFetching.current) return;
    overviewFetching.current = true;
    const controller = new AbortController();
    overviewRequest.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 20_000);
    setLoadingOverview(true);
    setOverviewError(null);
    try {
      const res = await fetch(apiUrl('/api/admin/overview'), {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!mounted.current || sessionToken.current !== token || overviewRequest.current !== controller) return;
      if (res.status === 401 || res.status === 403) {
        if (res.status === 401 && rememberedRef.current && isShopWebsite()) {
          const restored = await trustedSessionAction({action:'restore'});
          if (!mounted.current || sessionToken.current !== token || overviewRequest.current !== controller) return;
          if (restored.res.ok && restored.data.token && restored.data.admin && restored.data.remembered) {
            startSession(restored.data.token, restored.data.admin, true);
            return;
          }
          if (restored.res.status !== 401 && restored.res.status !== 403) throw new Error(restored.data.error || 'Trusted session temporarily unavailable. Please retry.');
        }
        logout('Your session has expired or access has changed. Please sign in again.');
        return;
      }
      const data = await safeReadJson<OverviewData & { error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Could not load dashboard.');
      if (!data || !data.pricing || !data.paymentSettings ||
          ![data.branches, data.promotions, data.orders, data.customers, data.staff, data.backups].every(Array.isArray)) {
        throw new Error('The server returned an incomplete dashboard. Retry to load the latest data.');
      }
      if (!mounted.current || sessionToken.current !== token || overviewRequest.current !== controller) return;
      setOverview(data);
      onPublicDataChanged();
    } catch (err) {
      if (!mounted.current || sessionToken.current !== token || overviewRequest.current !== controller) return;
      setOverviewError(err instanceof Error && err.name === 'AbortError'
        ? 'The dashboard server took too long to respond. Please retry.'
        : err instanceof Error ? err.message : 'Failed to load admin overview.');
    } finally {
      window.clearTimeout(timer);
      if (overviewRequest.current === controller) {
        overviewRequest.current = null;
        overviewFetching.current = false;
        setLoadingOverview(false);
      }
    }
  }, [token, logout, onPublicDataChanged, startSession]);

  useEffect(() => {
    if (token) loadOverview();
  }, [token, loadOverview]);

  useEffect(() => {
    if (!token || (activeTab !== 'printers' && activeTab !== 'orders') || actionOrder) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadOverview();
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [token, activeTab, actionOrder, loadOverview]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await fetch(apiUrl('/api/auth/bootstrap'), {
        method: 'POST',
        signal: AbortSignal.timeout(20_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, fullName, password }),
      });
      const data = await safeReadJson<{
        token?: string;
        admin?: StaffMember;
        error?: string;
      }>(res);
      if (!res.ok || !data.token || !data.admin) throw new Error(data.error || 'Owner setup failed.');
      startSession(data.token, data.admin);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Owner setup failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      if (rememberDevice && rememberAvailable) {
        const {res, data} = await trustedSessionAction({action:'login', username, password});
        if (!res.ok || !data.token || !data.admin || !data.remembered) throw new Error(data.error || 'Trusted-device sign-in failed. Please retry.');
        startSession(data.token, data.admin, true);
        return;
      }
      // Switching back to normal login must revoke any still-active remembered device.
      if (rememberAvailable && hasTrustedPreference()) {
        const ended = await trustedSessionAction({action:'logout'});
        if (!ended.res.ok || !ended.data.ok) throw new Error(ended.data.error || 'Please retry to end the previous trusted session.');
        setTrustedPreference(false);
      }
      const res = await fetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        signal: AbortSignal.timeout(20_000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await safeReadJson<{
        token?: string;
        admin?: StaffMember;
        error?: string;
      }>(res);
      if (!res.ok || !data.token || !data.admin) throw new Error(data.error || 'Invalid credentials.');
      startSession(data.token, data.admin);
    } catch (err) {
      setAuthError(err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError') ? 'The sign-in server took too long to respond. Please try again.' : err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleOrderActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionOrder || !token || orderActionInFlight.current) return;
    const { order, mode } = actionOrder;
    orderActionInFlight.current = true;
    setActionBusy(true);
    setActionError(null);

    try {
      let endpoint = '';
      let body: Record<string, string> = {};
      if (mode === 'verify') {
        const bankUtr = actionInput1.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
        if (bankUtr.length < 8 || bankUtr.length > 36) throw new Error('Enter the matching bank UTR/RRN (8–36 letters or digits).');
        // Refresh the authoritative order list before manual release; never
        // treat an amount or customer-supplied reference as a bank confirmation.
        const latestRes = await fetch(apiUrl('/api/admin/overview'), { headers: { Authorization: `Bearer ${token}` } });
        const latest = await safeReadJson<OverviewData & { error?: string }>(latestRes);
        if (!latestRes.ok || !Array.isArray(latest.orders)) throw new Error(latest.error || 'Unable to refresh payment records.');
        const current = latest.orders.find((item) => item.id === order.id);
        if (!current || !['AWAITING_PAYMENT', 'SUBMITTED_PENDING_VERIFICATION'].includes(current.paymentStatus) || current.totalAmount !== order.totalAmount) {
          setOverview(latest);
          throw new Error('Order or payment status changed. Close this window and review it again.');
        }
        const reused = latest.orders.find((item) => item.id !== order.id && (item.payment.verifiedBankUtr || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase() === bankUtr);
        if (reused) throw new Error(`This UTR was already used for order ${reused.id}. Do not release a second order for the same payment.`);
        endpoint = `/api/admin/orders/${encodeURIComponent(order.id)}/verify-payment`;
        body = { bankUtr };
      } else if (mode === 'reprint') {
        endpoint = `/api/admin/orders/${encodeURIComponent(order.id)}/reprint`;
        body = { reason: actionInput1 };
      } else {
        endpoint = `/api/admin/orders/${encodeURIComponent(order.id)}/refund`;
        body = { refundReference: actionInput1, reason: actionInput2 };
      }

      const res = await fetch(apiUrl(endpoint), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
      const data = await safeReadJson<{ error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Action failed.');
      setActionOrder(null);
      setActionInput1('');
      setActionInput2('');
      await loadOverview();
      notify(mode === 'verify' ? `Payment confirmed for ${order.id}. Order released to the print queue.` : `Order ${order.id} updated successfully.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Order action failed.';
      setActionError(message);
      notify(message, true);
    } finally {
      orderActionInFlight.current = false;
      setActionBusy(false);
    }
  };

  const handleMarkCounterDone = async (orderId: string) => {
    if (!token || !window.confirm('Confirm that all physical pages for ' + orderId + ' have already come out of the printer. This does NOT send a print job.')) return;
    try {
      const res = await fetch(
        apiUrl(`/api/admin/orders/${encodeURIComponent(orderId)}/mark-counter-completed`),
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ physicalOutputConfirmed: true, note: 'Physical print completed and verified at counter.' }),
        }
      );
      const data = await safeReadJson<{ error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Could not update order.');
      await loadOverview();
      notify(`Order ${orderId} marked as completed.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', true);
    }
  };

  const quickOrderAction=async(order:PrintOrder,action:'approve-print'|'cancel')=>{
    if(!token||quickInFlight.current)return;quickInFlight.current=true;setQuickAction(order.id);
    try{const r=await fetch(apiUrl('/api/admin/orders/'+encodeURIComponent(order.id)+'/'+action),{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(action==='approve-print'?{paymentConfirmed:true}:{})});const d=await safeReadJson<{error?:string;printStatus?:string}>(r);if(!r.ok)throw new Error(d.error||'Order action failed.');await loadOverview();notify(action==='cancel'?'Order cancelled. Check refunds for any received payment.':d.printStatus==='QUEUED_AGENT_OFFLINE'?'Approved — waiting for the branch PC to reconnect.':d.printStatus==='COMPLETED'?'This order has already completed.':'Approved — automatic printing requested. No further approval required.')}catch(e){notify(e instanceof Error?e.message:'Action failed.',true)}finally{quickInFlight.current=false;setQuickAction(null)}
  };

  const filteredOrders = useMemo(() => {
    if (!overview) return [];
    const q = orderSearch.trim().toLowerCase();
    return overview.orders.filter((o) => {
      if (branchFilter !== 'all' && o.branchId !== branchFilter) return false;
      if (statusFilter==='pending') {if(['COMPLETED','CANCELLED','REFUNDED'].includes(o.printStatus))return false;}
      else if(statusFilter==='cancelled'){if(!['CANCELLED','REFUNDED'].includes(o.printStatus))return false;}
      else if (statusFilter === 'pending-payment') {
        if (!['AWAITING_PAYMENT', 'SUBMITTED_PENDING_VERIFICATION'].includes(o.paymentStatus)) return false;
      } else if (statusFilter !== 'all' && o.printStatus !== statusFilter && o.paymentStatus !== statusFilter) {
        return false;
      }
      if (q) {
        const amount = q.replace(/^₹\s*/, '');
        const exactAmount = /^\d+(?:\.\d{1,2})?$/.test(amount) && Math.round(Number(amount) * 100) === Math.round(o.totalAmount * 100);
        return (
          exactAmount || o.id.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerPhone.toLowerCase().includes(q) ||
          (o.payment.customerSubmittedUtr || '').toLowerCase().includes(q) ||
          (o.payment.verifiedBankUtr || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [overview, branchFilter, statusFilter, orderSearch]);

  const reportMetrics = useMemo(() => {
    const orders = overview?.orders || [];
    const verified = orders.filter((o) => o.paymentStatus === 'VERIFIED');
    const revenue = verified.reduce((acc, o) => acc + o.totalAmount, 0);
    const totalSheets = verified.reduce(
      (acc, o) => acc + o.documents.reduce((s, d) => s + d.effectiveSheets, 0),
      0
    );
    const pendingVerify = orders.filter(
      (o) =>
        o.paymentStatus === 'AWAITING_PAYMENT' ||
        o.paymentStatus === 'SUBMITTED_PENDING_VERIFICATION'
    ).length;
    const activeQueue = orders.filter(
      (o) =>
        o.printStatus === 'QUEUED' ||
        o.printStatus === 'QUEUED_AGENT_OFFLINE' ||
        o.printStatus === 'PRINTING'
    ).length;
    return { revenue, verifiedCount: verified.length, totalSheets, pendingVerify, activeQueue };
  }, [overview]);

  const handleExportSalesReport = async (format: 'xlsx' | 'csv') => {
    if (!overview) return;
    const headers = [
      'OrderID',
      'CreatedAt',
      'Branch',
      'CustomerName',
      'Mobile',
      'Documents',
      'Sheets',
      'SubtotalINR',
      'DiscountINR',
      'TotalINR',
      'PaymentStatus',
      'VerifiedUTR',
      'PrintStatus',
      'PrintAttempts',
    ];
    const dataRows = overview.orders.map((o) => [
      o.id,
      new Date(o.createdAt).toLocaleString(),
      o.branchName,
      o.customerName,
      o.customerPhone,
      o.documents.length,
      o.documents.reduce((s, d) => s + d.effectiveSheets, 0),
      o.subtotal,
      o.discountAmount,
      o.totalAmount,
      o.paymentStatus,
      o.payment.verifiedBankUtr || '',
      o.printStatus,
      o.printAttempts,
    ]);

    const allRows = [headers, ...dataRows];
    const stamp = new Date().toISOString().slice(0, 10);

    if (format === 'csv') {
      triggerBlobDownload(exportRowsToCsv(allRows), `kb-sales-${stamp}.csv`);
    } else {
      const blob = await exportRowsToXlsx(allRows, 'KB_Smart_Print_Sales');
      triggerBlobDownload(blob, `kb-sales-${stamp}.xlsx`);
    }
    notify(`Exported ${dataRows.length} order(s) to ${format.toUpperCase()}.`);
  };

  // =========================================================================
  // AUTH GATE (FIRST-RUN OWNER CLAIM OR STAFF LOGIN)
  // =========================================================================
  if (!token || !adminUser) {
    if(forgotPassword)return <div className="mx-auto max-w-md px-4 py-10 space-y-3"><SecuritySettings onSignInAgain={()=>setForgotPassword(false)}/><button type="button" className="text-blue-700 text-sm font-semibold" onClick={()=>setForgotPassword(false)}>Back to sign in</button></div>;
    if (restoringDevice) return <div className="mx-auto max-w-md px-4 py-14 text-sm text-slate-600" role="status">Checking saved admin session…</div>;
    return (
      <div className="mx-auto max-w-md px-4 py-14">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-xs space-y-6">
          <div className="space-y-1.5">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="pt-2 text-xl font-bold text-slate-900">
              {needsFirstRunSetup ? 'First-Run Owner Setup' : 'Admin & Staff Sign In'}
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              {needsFirstRunSetup
                ? 'Claim the Owner account for KB Smart Print. Once created, this first-run setup locks permanently.'
                : 'Sign in with your Owner, Branch Manager, or Print Operator account.'}
            </p>
          </div>

          <form onSubmit={needsFirstRunSetup ? handleBootstrap : handleLogin} className="space-y-4">
            {needsFirstRunSetup && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Owner Full Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
              <input
                type="text"
                required
                minLength={3}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                placeholder="owner"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {needsFirstRunSetup ? 'Create Strong Password (8+ chars)' : 'Password'}
              </label>
              <input
                type="password"
                required
                minLength={needsFirstRunSetup ? 8 : 4}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={needsFirstRunSetup ? 'new-password' : 'current-password'}
                placeholder="••••••••"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>

            {!needsFirstRunSetup && rememberAvailable && (
              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 cursor-pointer">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-blue-700" checked={rememberDevice} onChange={e => setRememberDevice(e.target.checked)} />
                <span className="text-xs text-slate-600"><strong className="block text-slate-900 text-sm">Keep me signed in for 30 days</strong>Use only on your own trusted shop PC. Logout ends this saved session.</span>
              </label>
            )}
            {authError && <p role="alert" className="text-xs font-medium text-red-600">{authError}</p>}

            <button
              type="submit"
              disabled={authBusy}
              className="w-full rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 min-h-[46px]"
            >
              {authBusy
                ? 'Authenticating…'
                : needsFirstRunSetup
                  ? 'Claim Owner Account & Open Dashboard'
                  : 'Sign In to Admin Dashboard'}
            </button>
          </form>
          {!needsFirstRunSetup&&<button type="button" onClick={()=>setForgotPassword(true)} className="text-sm font-semibold text-blue-700">Forgot password?</button>}
        </div>
      </div>
    );
  }

  const NAV_ITEMS: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'orders', label: 'Orders & Queue', icon: <ShieldCheck className="w-4 h-4" /> },
    { id: 'printers', label: 'PC & Printer Setup', icon: <Printer className="w-4 h-4" /> },
    { id: 'pricing', label: 'Printing Prices', icon: <IndianRupee className="w-4 h-4" /> },
    { id: 'reports', label: 'Customers & Reports', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'branches', label: 'Branches & Printers', icon: <Building2 className="w-4 h-4" /> },
    { id: 'promotions', label: 'Promotion Updates', icon: <Megaphone className="w-4 h-4" /> },
    { id: 'staff', label: 'Staff Permissions', icon: <Users className="w-4 h-4" /> },
    { id: 'security', label: 'Security / Account Settings', icon: <Lock className="w-4 h-4" /> },
    { id: 'system', label: 'UPI & Backups', icon: <DatabaseBackup className="w-4 h-4" /> },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Top Admin Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <p className="text-xs text-slate-500">
            Signed in as <strong className="text-slate-800">{adminUser.fullName}</strong> · Role:{' '}
            <span className="capitalize font-medium">{adminUser.role}</span>{remembered && <span className="ml-2 text-emerald-700 font-semibold">Trusted PC · 30-day session</span>}
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            Central Owner &amp; Operations Dashboard
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadOverview}
            disabled={loadingOverview}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[40px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingOverview ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleLogout}
            disabled={logoutBusy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 min-h-[40px]"
          >
            <LogOut className="w-3.5 h-3.5" />
            {logoutBusy ? 'Logging out…' : 'Logout'}
          </button>
        </div>
      </div>

      {!overview ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3" role="status">
          <h2 className="font-semibold text-slate-900">{overviewError ? 'Dashboard could not load' : 'Opening your dashboard…'}</h2>
          <p className="text-sm text-slate-600">{overviewError || 'Checking your session and loading the latest orders and printer status.'}</p>
          {overviewError && <button type="button" onClick={loadOverview} disabled={loadingOverview} className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-semibold disabled:opacity-50">Retry dashboard</button>}
        </div>
      ) : (
      <>
      {overviewError && (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Dashboard refresh failed. Displayed data may be outdated. {overviewError}
          <button type="button" onClick={loadOverview} disabled={loadingOverview} className="ml-3 underline font-semibold">Retry</button>
        </div>
      )}
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Verified Revenue</p>
          <p className="mt-1 text-2xl font-mono font-bold text-slate-900">
            {formatINR(reportMetrics.revenue)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {reportMetrics.verifiedCount} verified paid order(s)
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Pending Payment Verify</p>
          <p className="mt-1 text-2xl font-mono font-bold text-amber-700">
            {reportMetrics.pendingVerify}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Held until bank/UPI confirmation</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Active Print Queue</p>
          <p className="mt-1 text-2xl font-mono font-bold text-blue-700">
            {reportMetrics.activeQueue}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Ready for Windows Print Agent</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Verified Sheets Printed</p>
          <p className="mt-1 text-2xl font-mono font-bold text-slate-900">
            {reportMetrics.totalSheets}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {overview?.branches.length || 0} active branch(es)
          </p>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between ${
            notice.isError
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-bold ml-4">
            Dismiss
          </button>
        </div>
      )}

      {/* Sidebar + Content Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-3 flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                const url = new URL(window.location.href);
                url.searchParams.set('tab', item.id);
                window.history.replaceState(window.history.state, '', url.toString());
              }}
              className={`inline-flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[42px] ${
                activeTab === item.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </aside>

        <section className="lg:col-span-9 space-y-6 min-w-0">
          {activeTab==='security'&&<SecuritySettings token={token} onSignInAgain={()=>{setTrustedPreference(false);logout('Password changed. Sign in again.')}}/>}
          {/* ORDERS & PRINT QUEUE TAB */}
          {activeTab === 'orders' && overview && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">SoundPod payment confirmation</p>
                  <p className="mt-1 text-xs text-slate-600">Match the received SoundPod payment to this order and click Approve & Print once. The branch PC sends the job directly to its printer, without a print dialog. Only failed or uncertain jobs need attention. Never approve unpaid orders or reuse a payment.</p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button type="button" onClick={() => { setStatusFilter('pending-payment'); setOrderSearch(''); }} className="rounded-lg bg-blue-600 px-3 py-2 text-xs text-white font-semibold hover:bg-blue-700">Pending payments ({reportMetrics.pendingVerify})</button>
                  <a href="https://pay.google.com/g4b/signup" target="_blank" rel="noopener noreferrer" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Google Pay transactions</a>
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search amount (e.g. 25.00), Order ID or UTR…"
                  className="flex-1 min-w-[200px] rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs"
                />
                <select
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                >
                  <option value="all">All Branches</option>
                  {overview.branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                >
                  <option value="pending">Pending Orders</option><option value="cancelled">Cancelled Orders</option><option value="all">All Statuses</option>
                  <option value="pending-payment">All pending payments</option>
                  <option value="AWAITING_PAYMENT">Awaiting Payment</option>
                  <option value="SUBMITTED_PENDING_VERIFICATION">UTR Submitted (Verify)</option>
                  <option value="QUEUED">Queued for Print</option>
                  <option value="QUEUED_AGENT_OFFLINE">Queued (Agent Offline)</option>
                  <option value="PRINTING">Printing</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="FAILED">Failed</option>
                  <option value="REFUNDED">Refunded</option>
                </select>
              </div>

              <div role="group" aria-label="Order lifecycle" className="grid grid-cols-3 gap-2">{[['pending','Pending Orders'],['COMPLETED','Printed Orders'],['cancelled','Cancelled Orders']].map(([id,label])=><button key={id} type="button" onClick={()=>setStatusFilter(id)} className={`rounded-lg px-2 py-3 text-xs sm:text-sm font-semibold ${statusFilter===id?'bg-slate-900 text-white':'border bg-white text-slate-700'}`}>{label}</button>)}</div>
              {filteredOrders.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                  No print orders match the current filter. Orders submitted by customers appear
                  here in real time.
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredOrders.map((order) => (
                    <article
                      key={order.id}
                      className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-bold text-slate-900">{order.id}</span>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-600">{order.branchName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-slate-500">
                              {new Date(order.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <p className="mt-1 text-sm font-semibold text-slate-900">
                            {order.customerName}
                            {order.customerPhone ? (
                              <span className="font-mono text-xs font-normal text-slate-500">
                                {' '}
                                ({order.customerPhone})
                              </span>
                            ) : null}
                          </p>
                        </div>

                        <div className="text-right font-mono tabular-nums">
                          <p className="text-base font-bold text-slate-900">
                            {formatINR(order.totalAmount)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Payment: <strong>{order.paymentStatus}</strong> · Queue:{' '}
                            <strong>{order.printStatus}</strong>
                          </p>
                        </div>
                      </div>

                      {order.payment.customerSubmittedUtr && order.paymentStatus !== 'VERIFIED' && (
                        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                          Customer submitted UTR:{' '}
                          <strong className="font-mono">{order.payment.customerSubmittedUtr}</strong>
                          . Check your Kotak Bank / Google Pay Business statement before verifying.
                        </p>
                      )}

                      {order.lastPrinterError && (
                        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                          Printer Error: {order.lastPrinterError}
                        </p>
                      )}

                      <div className="space-y-1.5 text-xs text-slate-600">
                        {order.documents.map((doc) => (
                          <div
                            key={doc.id}
                            className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 rounded-lg px-3 py-2"
                          >
                            <span className="font-medium text-slate-800 truncate max-w-md">
                              {doc.originalName} ({doc.settings.paperSize} ·{' '}
                              {doc.settings.colorMode.toUpperCase()} · {doc.settings.sides} ·{' '}
                              {doc.settings.copies}× · {doc.effectiveSheets} sheet(s))
                            </span>
                            <span className="font-mono text-slate-600">
                              {doc.routedPrinterName} · {formatINR(doc.quotedLineTotal)}
                            </span>
                          </div>
                        ))}
                      </div>

                      {/* Admin Action Controls */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {((['AWAITING_PAYMENT','SUBMITTED_PENDING_VERIFICATION'].includes(order.paymentStatus)&&order.printStatus==='AWAITING_PAYMENT')||(order.paymentStatus==='VERIFIED'&&['AWAITING_PAYMENT','FAILED'].includes(order.printStatus)))&&!order.activeClaimToken&&order.printAttempts===0&&(adminUser.role==='owner'||adminUser.role==='manager')&&<button type="button" disabled={quickAction!==null} onClick={()=>quickOrderAction(order,'approve-print')} className="rounded-lg bg-emerald-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50" title={order.paymentStatus==='VERIFIED'?'Release an already-paid order that has never been submitted.':'Click only after confirming the actual payment received.'}>{quickAction===order.id?'Sending…':order.paymentStatus==='VERIFIED'?'Print Now':'Approve & Print'} · {formatINR(order.totalAmount)}</button>}
                        {order.paymentStatus==='VERIFIED'&&['QUEUED','QUEUED_AGENT_OFFLINE','PRINTING'].includes(order.printStatus)&&<span role="status" className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800">{order.printStatus==='QUEUED_AGENT_OFFLINE'?'Waiting for branch PC — resumes automatically':order.printStatus==='PRINTING'?'Printing automatically — no further action':'Released to printer — no further approval'}</span>}
                        {order.paymentStatus==='VERIFIED'&&order.printStatus==='FAILED'&&order.printAttempts>0&&<p className="w-full text-xs font-medium text-amber-800">Printing was attempted. Check the printer before using either recovery action to avoid duplicate pages.</p>}
                        {['AWAITING_PAYMENT','QUEUED','QUEUED_AGENT_OFFLINE','FAILED'].includes(order.printStatus)&&!order.activeClaimToken&&order.printAttempts===0&&(adminUser.role==='owner'||adminUser.role==='manager')&&<button type="button" disabled={quickAction!==null} onClick={()=>quickOrderAction(order,'cancel')} className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700">Cancel Order</button>}
                        {order.paymentStatus === 'VERIFIED' &&
                          ['QUEUED_AGENT_OFFLINE','FAILED'].includes(order.printStatus) && !order.activeClaimToken && (
                            <button
                              type="button"
                              onClick={() => handleMarkCounterDone(order.id)}
                              className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                            >
                              Confirm Already Printed (Manual)
                            </button>
                          )}

                        {order.paymentStatus === 'VERIFIED' && ['COMPLETED','FAILED'].includes(order.printStatus) &&
                          (adminUser.role === 'owner' || adminUser.role === 'manager') && (
                            <button
                              type="button"
                              onClick={() => {
                                setActionOrder({ order, mode: 'reprint' });
                                setActionInput1('');
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Controlled Reprint ({order.reprintAuthorizedCount})
                            </button>
                          )}

                        {order.paymentStatus === 'VERIFIED' && order.printStatus!=='PRINTING' && !order.activeClaimToken &&
                          (adminUser.role === 'owner' || adminUser.role === 'manager') && (
                            <button
                              type="button"
                              onClick={() => {
                                setActionOrder({ order, mode: 'refund' });
                                setActionInput1('');
                                setActionInput2('');
                              }}
                              className="rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                            >
                              Issue Refund
                            </button>
                          )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* CUSTOMERS & SALES REPORTS TAB */}
          {activeTab === 'reports' && overview && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Sales Reports &amp; Accounting Exports
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Export itemized verified orders, UTR references, branch breakdowns, and sheet
                    counts to Excel (.xlsx) or CSV.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleExportSalesReport('xlsx')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportSalesReport('csv')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export CSV
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                <div className="border-b border-slate-200 px-5 py-3.5">
                  <h3 className="text-sm font-bold text-slate-900">
                    Customer Directory ({overview.customers.length})
                  </h3>
                </div>
                {overview.customers.length === 0 ? (
                  <p className="p-6 text-xs text-slate-500">
                    Customer records populate automatically once orders are placed.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse tabular-nums">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                          <th className="py-2.5 px-4 font-semibold">Customer</th>
                          <th className="py-2.5 px-4 font-semibold">Mobile</th>
                          <th className="py-2.5 px-4 text-right font-semibold">Orders</th>
                          <th className="py-2.5 px-4 text-right font-semibold">Verified Spend</th>
                          <th className="py-2.5 px-4 font-semibold">Last Order</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {overview.customers.map((c) => (
                          <tr key={c.phone}>
                            <td className="py-2.5 px-4 font-semibold text-slate-900">{c.name}</td>
                            <td className="py-2.5 px-4 font-mono text-slate-600">{c.phone}</td>
                            <td className="py-2.5 px-4 text-right font-mono">{c.totalOrders}</td>
                            <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900">
                              {formatINR(c.verifiedSpend)}
                            </td>
                            <td className="py-2.5 px-4 font-mono text-slate-500">
                              {new Date(c.lastOrderAt).toLocaleDateString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* CONFIG PANELS (Printers, Pricing, Branches, Promotions, Staff, System/Backups) */}
          {overview &&
            (activeTab === 'printers' ||
              activeTab === 'pricing' ||
              activeTab === 'branches' ||
              activeTab === 'promotions' ||
              activeTab === 'staff' ||
              activeTab === 'system') && (
              <AdminConfigPanels
                activeSection={activeTab}
                role={adminUser.role}
                token={token}
                branches={overview.branches}
                pricing={overview.pricing}
                promotions={overview.promotions}
                paymentSettings={overview.paymentSettings}
                staff={overview.staff}
                backups={overview.backups}
                onRefresh={loadOverview}
                onNotify={notify}
              />
            )}
        </section>
      </div>

      </>
      )}

      {/* Order Action Modal (Verify Bank Payment / Controlled Reprint / Refund) */}
      {actionOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleOrderActionSubmit}
            className="w-full max-w-md max-h-[calc(100dvh_-_2rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">
              {actionOrder.mode === 'verify'
                ? `Confirm payment — ${actionOrder.order.id}`
                : actionOrder.mode === 'reprint'
                  ? `Authorize Controlled Reprint — ${actionOrder.order.id}`
                  : `Issue Refund — ${actionOrder.order.id}`}
            </h3>

            {actionOrder.mode === 'verify' && (
              <>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <p className="text-xs text-emerald-800">Amount to match with SoundPod and actual transaction</p>
                  <p className="mt-1 text-3xl font-mono font-bold text-slate-900">{formatINR(actionOrder.order.totalAmount)}</p>
                  <p className="mt-1 text-xs text-slate-600">{actionOrder.order.branchName}</p>
                </div>
                <p className="text-xs text-slate-600">Use <a href="https://pay.google.com/g4b/signup" target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-700 underline">Google Pay transactions on this PC</a> or your Kotak account to match the successful incoming payment. A sound announcement alone does not identify an order; do not reuse a transaction.</p>
                <label className="block text-xs font-semibold text-slate-700" htmlFor="confirmed-bank-utr">Verified bank UTR / RRN</label>
                {actionOrder.order.payment.customerSubmittedUtr && <p className="text-xs text-amber-800">Customer reference: {actionOrder.order.payment.customerSubmittedUtr}. Check that this matches the actual received payment.</p>}
                <input
                  id="confirmed-bank-utr"
                  type="text"
                  required
                  minLength={8}
                  maxLength={36}
                  disabled={actionBusy}
                  value={actionInput1}
                  onChange={(e) => setActionInput1(e.target.value)}
                  placeholder="Matching bank UTR / RRN"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-mono"
                />
              </>
            )}

            {actionOrder.mode === 'reprint' && (
              <>
                <p className="text-xs text-slate-600">
                  Duplicate-print protection requires an audited reason before re-queuing a paid
                  order.
                </p>
                <input
                  type="text"
                  required
                  minLength={4}
                  value={actionInput1}
                  onChange={(e) => setActionInput1(e.target.value)}
                  placeholder="Reason (e.g. Paper jam on Canon 6575 III)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                />
              </>
            )}

            {actionOrder.mode === 'refund' && (
              <>
                <input
                  type="text"
                  required
                  minLength={4}
                  value={actionInput1}
                  onChange={(e) => setActionInput1(e.target.value)}
                  placeholder="UPI / Bank Refund Reference ID"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-mono"
                />
                <input
                  type="text"
                  required
                  minLength={4}
                  value={actionInput2}
                  onChange={(e) => setActionInput2(e.target.value)}
                  placeholder="Refund Reason"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                />
              </>
            )}

            {actionError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">{actionError}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setActionOrder(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionBusy}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {actionBusy ? 'Processing…' : actionOrder.mode === 'verify' ? 'Confirm verified payment & print' : 'Confirm'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
