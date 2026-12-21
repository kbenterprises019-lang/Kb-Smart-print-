import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import QRCode from 'qrcode';
import { formatINR } from '../shared/pricing';
import type { PrintOrder } from '../shared/types';
import { getCancellationKey } from '../utils/orderAccess';
import { apiUrl, safeReadJson } from '../utils/api';

interface OrderTrackingViewProps {
  initialOrderId?: string;
}

export const OrderTrackingView: React.FC<OrderTrackingViewProps> = ({ initialOrderId = '' }) => {
  const [query, setQuery] = useState(initialOrderId);
  const [orders, setOrders] = useState<PrintOrder[]>([]);
  const [upiUri, setUpiUri] = useState<string>('');
  const [upiQr, setUpiQr] = useState<string>('');
  const [pickupQr, setPickupQr] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelBusy,setCancelBusy]=useState<string|null>(null);
  const [activeQuery,setActiveQuery]=useState('');

  const runSearch = async (searchStr: string) => {
    const trimmed = searchStr.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setActiveQuery(trimmed);
    try {
      const param = `orderId=${encodeURIComponent(trimmed.toUpperCase())}`;
      const res = await fetch(apiUrl(`/api/orders/track?${param}`));
      const data = await safeReadJson<{ orders?: PrintOrder[]; upiUri?: string; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'No matching orders found.');
      setOrders(data.orders || []);
      setUpiUri(data.upiUri || '');
    } catch (err) {
      setOrders([]);
      setError(err instanceof Error ? err.message : 'Unable to track order.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialOrderId) {
      setQuery(initialOrderId);
      runSearch(initialOrderId);
    }
  }, [initialOrderId]);

  useEffect(() => {
    if (!upiUri) {
      setUpiQr('');
      return;
    }
    QRCode.toDataURL(upiUri, { width: 200, margin: 1 }).then(setUpiQr).catch(() => setUpiQr(''));
  }, [upiUri]);

  useEffect(() => {
    if (!orders[0]) {
      setPickupQr('');
      return;
    }
    QRCode.toDataURL(`KB-PICKUP:${orders[0].id}`, { width: 160, margin: 1 })
      .then(setPickupQr)
      .catch(() => setPickupQr(''));
  }, [orders]);

  useEffect(()=>{
    if(!activeQuery)return;
    const timer=setInterval(async()=>{try{const r=await fetch(apiUrl('/api/orders/track?orderId='+encodeURIComponent(activeQuery.toUpperCase())),{cache:'no-store'});const d=await safeReadJson<{orders?:PrintOrder[];upiUri?:string}>(r);if(r.ok){setOrders(d.orders||[]);setUpiUri(d.upiUri||'')}else if(r.status===404){setOrders([]);setError('This order has expired or was removed.')}}catch{/* retain last known status */}},10000);
    return()=>clearInterval(timer)
  },[activeQuery]);
  const cancelOrder=async(order:PrintOrder)=>{
    const cancelKey=getCancellationKey(order.id);if(!cancelKey||cancelBusy)return;
    setCancelBusy(order.id);setError(null);
    try{const r=await fetch(apiUrl('/api/orders/'+encodeURIComponent(order.id)+'/cancel'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cancelKey})});const d=await safeReadJson<{error?:string}>(r);if(!r.ok)throw new Error(d.error||'Cancellation failed.');await runSearch(order.id)}catch(e){setError(e instanceof Error?e.message:'Cancellation failed.')}finally{setCancelBusy(null)}
  };
  const getStatusLabel = (order: PrintOrder) => {
    if(order.printStatus==='CANCELLED')return order.paymentStatus==='VERIFIED'?'Cancelled — contact shop about refund':'Cancelled';
    if (order.paymentStatus === 'REFUNDED') return 'Refunded';
    if (order.paymentStatus === 'AWAITING_PAYMENT') return 'Awaiting UPI Payment';
    if (order.paymentStatus === 'SUBMITTED_PENDING_VERIFICATION')
      return 'Payment Submitted — Awaiting Bank Verification';
    if (order.printStatus === 'QUEUED_AGENT_OFFLINE')
      return 'Payment Verified — Queued (Shop PC Offline)';
    if (order.printStatus === 'QUEUED') return 'Payment Verified — In Active Print Queue';
    if (order.printStatus === 'PRINTING') return 'Printing at Branch';
    if (order.printStatus === 'COMPLETED') return 'Printed & Ready for Pickup';
    if (order.printStatus === 'FAILED') return 'Printer Attention Needed';
    return order.printStatus;
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Track Your Print Order
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Enter your unique Order ID (e.g. KB-20261221-8B2E5A1C9D4F6073) to view live payment verification and
          printer queue progress.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          runSearch(query);
        }}
        className="flex flex-col sm:flex-row gap-3"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Enter Order ID (e.g. KB-20261221-8B2E5A1C9D4F6073)"
            className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-3 text-sm font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition-colors min-h-[46px] whitespace-nowrap"
        >
          {loading ? 'Searching…' : 'Track Order'}
        </button>
      </form>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {orders.length === 0 && !loading && !error && (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <Printer className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-base font-bold text-slate-900">Ready to check your print job</h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Your unique Order ID is generated immediately after uploading documents in the Print
            Studio.
          </p>
        </div>
      )}

      <div className="space-y-6">
        {orders.map((order) => (
          <article
            key={order.id}
            className="rounded-2xl border border-slate-200 bg-white p-6 space-y-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs text-slate-500">Order Reference</p>
                <h2 className="text-xl font-mono font-bold text-slate-900 tabular-nums">
                  {order.id}
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  {order.branchName} · {new Date(order.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => runSearch(order.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh
                </button>
              </div>
            </div>

            {/* Live Status Summary */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <p className="text-xs text-slate-500">Current Status</p>
                <p className="mt-1 font-semibold text-slate-900 flex items-center gap-1.5">
                  {order.printStatus === 'COMPLETED' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : order.printStatus === 'FAILED' ? (
                    <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                  ) : (
                    <Clock className="w-4 h-4 text-blue-600 shrink-0" />
                  )}
                  <span>{getStatusLabel(order)}</span>
                </p>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <p className="text-xs text-slate-500">Payment Verification</p>
                <p className="mt-1 font-semibold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck
                    className={`w-4 h-4 shrink-0 ${
                      order.paymentStatus === 'VERIFIED' ? 'text-emerald-600' : 'text-amber-600'
                    }`}
                  />
                  <span>
                    {order.paymentStatus === 'VERIFIED'
                      ? `Verified`
                      : order.paymentStatus === 'SUBMITTED_PENDING_VERIFICATION'
                        ? `Pending Bank Check`
                        : 'Not Yet Paid'}
                  </span>
                </p>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 tabular-nums">
                <p className="text-xs text-slate-500">Frozen Quoted Total</p>
                <p className="mt-1 font-mono text-lg font-bold text-slate-900">
                  {formatINR(order.totalAmount)}
                </p>
              </div>
            </div>

            {/* Complete Payment / Submit UTR if unpaid */}
            {order.printStatus!=='CANCELLED' && (order.paymentStatus === 'AWAITING_PAYMENT' ||
              order.paymentStatus === 'SUBMITTED_PENDING_VERIFICATION') && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="space-y-2 flex-1 w-full">
                  <p className="text-xs font-semibold text-slate-900">
                    UPI VPA: <span className="font-mono">{order.payment.upiVpa}</span>
                  </p>
                  <p className="text-sm">Pay once. No UTR is needed. The shop will verify receipt.</p>
                  {upiUri&&<a href={upiUri} className="inline-flex rounded-lg bg-blue-600 text-white px-3 py-2 text-sm">Pay with UPI</a>}
                </div>
                {upiQr && (
                  <img
                    src={upiQr}
                    alt="UPI Payment QR"
                    className="w-28 h-28 rounded-lg border border-slate-200 bg-white p-1 shrink-0"
                  />
                )}
              </div>
            )}

            {getCancellationKey(order.id)&&['AWAITING_PAYMENT','QUEUED','QUEUED_AGENT_OFFLINE','FAILED'].includes(order.printStatus)&&order.printAttempts===0&&<div className="flex items-center justify-between gap-3"><p className="text-xs text-slate-600">Cancel before printing starts. For paid orders, contact the shop about your refund.</p><button type="button" disabled={cancelBusy!==null} onClick={()=>cancelOrder(order)} className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 disabled:opacity-50">Cancel Order</button></div>}
            {/* Itemized Documents Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-semibold">Document</th>
                    <th className="py-2 px-3 font-semibold">Settings</th>
                    <th className="py-2 px-3 font-semibold">Printer Routing</th>
                    <th className="py-2 pl-3 text-right font-semibold">Quoted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-800">
                  {order.documents.map((doc) => (
                    <tr key={doc.id}>
                      <td className="py-2.5 pr-3 font-medium">
                        {doc.originalName}
                        {doc.fileDeletedAt && (
                          <span className="block text-[11px] text-slate-400">
                            File purged per privacy retention policy
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {doc.settings.paperSize} · {doc.settings.colorMode.toUpperCase()} ·{' '}
                        {doc.settings.sides} · {doc.settings.copies}× ·{' '}
                        {Math.max(
                          1,
                          Math.ceil(doc.selectedPagesCount / (doc.settings.pagesPerSheet || 1))
                        ) * doc.settings.copies}{' '}
                        page(s)
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{doc.routedPrinterName}</td>
                      <td className="py-2.5 pl-3 text-right font-mono font-semibold">
                        {formatINR(doc.quotedLineTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pickup Pass & Activity Log */}
            <div className="flex flex-col sm:flex-row items-start justify-between gap-6 border-t border-slate-200 pt-4">
              <div className="flex-1 space-y-2">
                <h3 className="text-xs font-bold text-slate-900">Order Audit Timeline</h3>
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {order.auditLog.map((entry, idx) => (
                    <li key={idx} className="flex flex-wrap gap-x-2">
                      <span className="font-mono text-slate-400 tabular-nums">
                        {new Date(entry.timestamp).toLocaleTimeString()}
                      </span>
                      <span className="font-semibold text-slate-800">{entry.actor}:</span>
                      <span>{entry.note}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {pickupQr && orders[0]?.id === order.id && (
                <div className="text-center shrink-0">
                  <img
                    src={pickupQr}
                    alt={`Counter pickup pass for ${order.id}`}
                    className="w-28 h-28 rounded-lg border border-slate-200 p-1 bg-white mx-auto"
                  />
                  <p className="mt-1 text-[11px] font-mono text-slate-500">Counter Pickup QR</p>
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};
