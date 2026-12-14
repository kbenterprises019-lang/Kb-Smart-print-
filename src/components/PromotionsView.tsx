import React, { useState } from 'react';
import { ArrowRight, Check, Copy, Megaphone, Percent, Printer, Tag } from 'lucide-react';
import type { PricingRule, PromotionBanner } from '../shared/types';
import { resolveAssetUrl } from '../utils/api';

interface PromotionsViewProps {
  promotions: PromotionBanner[];
  pricing: PricingRule;
  onApplyPromoAndPrint: (discountCode: string) => void;
}

export const PromotionsView: React.FC<PromotionsViewProps> = ({
  promotions,
  pricing,
  onApplyPromoAndPrint,
}) => {
  const [filter, setFilter] = useState<'all' | 'discounts' | 'announcements'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const visiblePromos = promotions.filter((p) => {
    if (filter === 'discounts') return Boolean(p.discountCode) && p.discountPercent > 0;
    if (filter === 'announcements') return !p.discountCode || p.mediaType !== 'image';
    return true;
  });

  const handleCopyCode = (id: string, code: string) => {
    navigator.clipboard?.writeText(code);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
  };

  return (
    <section aria-label="Shop Promotions" className="border-t border-slate-200 pt-8 space-y-6">
      {/* Header & Filter Tabs */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            KB Smart Print Shop Offers · Managed Directly by Our Print Centres
          </p>
          <h2 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Shop Promotions &amp; Discounts
          </h2>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200 shrink-0">
          {(
            [
              ['all', 'All Offers'],
              ['discounts', 'Discount Codes'],
              ['announcements', 'Updates'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[38px] ${
                filter === id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Automatic Bulk Volume Offer Banner */}
      {pricing.bulkDiscountPercent > 0 && pricing.bulkDiscountMinSheets > 0 && (
        <section className="rounded-2xl border border-blue-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Percent className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-blue-700">Automatic Volume Savings</p>
              <h2 className="mt-0.5 text-base font-bold text-slate-900">
                Save {pricing.bulkDiscountPercent}% Automatically on{' '}
                <span className="font-mono tabular-nums">{pricing.bulkDiscountMinSheets}+</span>{' '}
                Sheets
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                No coupon code required — applies automatically at checkout for theses, notes, and
                bulk office batches.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onApplyPromoAndPrint('')}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap min-h-[42px]"
          >
            <Printer className="w-4 h-4" />
            Start Bulk Print
          </button>
        </section>
      )}

      {/* Promotions Grid */}
      {visiblePromos.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center space-y-2">
          <Megaphone className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-base font-bold text-slate-900">No promotions in this category</h2>
          <p className="text-sm text-slate-500">
            Check back soon for new KB Smart Print seasonal offers or switch to All Offers.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {visiblePromos.map((promo) => (
            <article
              key={promo.id}
              className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between"
            >
              <div>
                {/* Media Slot */}
                <div className="relative aspect-[16/9] bg-slate-900 overflow-hidden">
                  {promo.mediaType === 'video' && promo.mediaUrl ? (
                    <video
                      src={resolveAssetUrl(promo.mediaUrl)}
                      controls
                      muted
                      playsInline
                      className="h-full w-full object-cover"
                    />
                  ) : promo.mediaUrl ? (
                    <img
                      src={resolveAssetUrl(promo.mediaUrl)}
                      alt={promo.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="h-full w-full flex flex-col items-center justify-center bg-slate-900 text-slate-200 p-6 text-center">
                      <Megaphone className="w-7 h-7 text-blue-400 mb-2" />
                      <span className="text-xs font-medium text-slate-300">
                        KB Smart Print Announcement
                      </span>
                    </div>
                  )}
                </div>

                {/* Copy */}
                <div className="p-5 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>
                      {promo.mediaType === 'video'
                        ? 'Video Offer'
                        : promo.mediaType === 'announcement'
                          ? 'Service Notice'
                          : 'Shop Offer'}
                    </span>
                    {promo.discountPercent > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                          {promo.discountPercent}% Off
                        </span>
                      </>
                    )}
                  </div>

                  <h3 className="text-base font-bold text-slate-900">{promo.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{promo.subtitle}</p>
                </div>
              </div>

              {/* Action Footer */}
              <div className="px-5 pb-5 pt-2 space-y-3">
                {promo.discountCode && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Tag className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span className="font-mono text-xs font-bold text-slate-900 truncate">
                        {promo.discountCode}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyCode(promo.id, promo.discountCode)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 whitespace-nowrap"
                    >
                      {copiedId === promo.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => onApplyPromoAndPrint(promo.discountCode || '')}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors min-h-[42px]"
                >
                  <span>
                    {promo.discountCode
                      ? `${promo.ctaLabel || 'Apply Offer'} & Print`
                      : promo.ctaLabel || 'Start Printing'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
