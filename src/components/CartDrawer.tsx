import { useEffect, useState } from 'react';
import { CheckCircle2, Info, Minus, Plus, Trash2, X } from 'lucide-react';
import { CartItem, FoodOrder, PaymentMethod } from '../types/foodloop';
import { formatINR } from '../lib/smartRules';
import { FoodImage } from './FoodImage';
import { PickupQrBadge } from './PickupQrBadge';
import { evaluateCoupon } from '../lib/firestoreService';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  onClose: () => void;
  onUpdateQty: (listingId: string, quantity: number) => void;
  onRemoveItem: (listingId: string) => void;
  onCheckout: (paymentMethod: PaymentMethod, couponCode?: string) => Promise<FoodOrder[]>;
  isSignedIn: boolean;
  onOpenAuth: () => void;
}

interface ServerQuote {
  totalAmount: number;
  savedAmount: number;
  commissionAmount: number;
  restaurantShare: number;
}

export function CartDrawer({
  open,
  items,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onCheckout,
  isSignedIn,
  onOpenAuth,
}: CartDrawerProps) {
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('demo_upi');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<string>('');
  const [couponFeedback, setCouponFeedback] = useState<string | null>(null);
  const [quote, setQuote] = useState<ServerQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedOrders, setConfirmedOrders] = useState<FoodOrder[] | null>(null);

  useEffect(() => {
    if (!open || items.length === 0) {
      setQuote(null);
      return;
    }

    let cancelled = false;
    setQuoteError(null);
    fetch('/api/pricing/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: items.map((item) => ({
          listingId: item.listing.id,
          title: item.listing.title,
          unitOriginalPrice: item.listing.originalPrice,
          unitDiscountPrice: item.listing.discountPrice,
          quantity: item.quantity,
        })),
      }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to calculate totals');
        return res.json();
      })
      .then((data) => {
        if (!cancelled) {
          setQuote({
            totalAmount: data.totalAmount,
            savedAmount: data.savedAmount,
            commissionAmount: data.commissionAmount,
            restaurantShare: data.restaurantShare,
          });
        }
      })
      .catch(() => {
        if (!cancelled) setQuoteError('Server quote unavailable; retrying on checkout.');
      });

    return () => {
      cancelled = true;
    };
  }, [items, open]);

  if (!open) return null;

  const couponPreview = quote ? evaluateCoupon(appliedCoupon, quote.totalAmount) : { code: '', discount: 0 };
  const netPayable = quote ? Math.max(0, Math.round((quote.totalAmount - couponPreview.discount) * 100) / 100) : 0;
  const netCommission = Math.round(netPayable * 0.15 * 100) / 100;
  const netRestaurantShare = Math.round((netPayable - netCommission) * 100) / 100;

  const handleApplyCoupon = () => {
    if (!quote) return;
    const candidate = couponInput.trim().toUpperCase();
    const res = evaluateCoupon(candidate, quote.totalAmount);
    if (!candidate) {
      setAppliedCoupon('');
      setCouponFeedback(null);
      return;
    }
    if (res.discount > 0) {
      setAppliedCoupon(res.code);
      setCouponFeedback(`Applied ${res.code} · saved ${formatINR(res.discount)}`);
    } else {
      setAppliedCoupon('');
      setCouponFeedback('Try SAVE10 (10% off), FIRST20 (orders ₹100+), or RESCUE50 (orders ₹250+).');
    }
  };

  const handleConfirm = async () => {
    if (!isSignedIn) {
      onOpenAuth();
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const created = await onCheckout(paymentMethod, couponPreview.code || undefined);
      setConfirmedOrders(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetAndClose = () => {
    setConfirmedOrders(null);
    setError(null);
    setCouponInput('');
    setAppliedCoupon('');
    setCouponFeedback(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Rescue bag and checkout"
    >
      <div className="w-full max-w-md h-full bg-[#F8F7F4] text-[#141715] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-6 py-5 border-b border-black/10">
          <h2 className="text-lg font-bold tracking-tight">
            {confirmedOrders ? 'Pickup Code Ready' : 'Your Rescue Bag'}
          </h2>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close bag"
            className="w-9 h-9 flex items-center justify-center text-[#575C58] hover:text-[#141715] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {confirmedOrders ? (
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            <div className="flex items-center gap-3 text-[#166534]">
              <CheckCircle2 className="w-6 h-6 shrink-0" />
              <div>
                <div className="font-semibold text-base">Order placed (demo payment)</div>
                <div className="text-xs text-[#575C58]">
                  Show this single-use 4-digit code at pickup.
                </div>
              </div>
            </div>

            {confirmedOrders.map((order) => (
              <div key={order.id} className="bg-white border border-black/10 p-5 space-y-3">
                <div className="text-xs text-[#575C58] font-mono-num">
                  Receipt #{order.id.slice(-8).toUpperCase()} · {order.status}
                </div>
                <div className="text-xs text-[#575C58]">
                  {order.restaurantName} · {order.pickupWindow}
                </div>
                <div className="font-semibold text-sm">{order.listingTitle} × {order.quantity}</div>
                <div className="flex items-center gap-3 p-3 bg-[#12372A] text-white">
                  <PickupQrBadge value={`${order.id}-${order.pickupCode}`} size={64} />
                  <div className="flex-1 text-center">
                    <div className="text-[11px] opacity-80 mb-1">Single-use pickup code</div>
                    <div className="font-mono-num text-3xl font-semibold tracking-[0.24em]">
                      {order.pickupCode}
                    </div>
                  </div>
                </div>
                {order.couponCode && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#575C58]">Coupon ({order.couponCode})</span>
                    <span className="font-mono-num text-[#166534] font-semibold">
                      -{formatINR(order.couponDiscount || 0)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-[#575C58]">Total paid (demo)</span>
                  <span className="font-mono-num font-semibold">{formatINR(order.totalAmount)}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#575C58]">Money saved</span>
                  <span className="font-mono-num font-semibold text-[#166534]">
                    {formatINR(order.savedAmount)}
                  </span>
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={resetAndClose}
              className="w-full py-3 bg-[#12372A] text-white text-sm font-semibold hover:bg-[#1E523F] cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {items.length === 0 ? (
                <div className="py-16 text-center text-sm text-[#575C58]">
                  Your bag is empty. Add a surplus meal before closing time to save up to 70%.
                </div>
              ) : (
                items.map(({ listing, quantity }) => (
                  <div
                    key={listing.id}
                    className="flex gap-3.5 pb-4 border-b border-black/10"
                  >
                    <div className="w-16 h-16 shrink-0 overflow-hidden bg-black/5">
                      <FoodImage
                        src={listing.photoUrl}
                        alt={listing.title}
                        fallbackBg={listing.themeBg}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold truncate">{listing.title}</h3>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(listing.id)}
                          aria-label={`Remove ${listing.title}`}
                          className="text-[#575C58] hover:text-[#991B1B] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="text-xs text-[#575C58] mb-2">
                        {listing.restaurantName} · {listing.pickupStart}–{listing.pickupEnd}
                      </div>
                      <div className="flex items-center justify-between">
                        <div className="inline-flex items-center border border-black/15 bg-white">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(listing.id, Math.max(1, quantity - 1))}
                            aria-label="Decrease quantity"
                            className="w-7 h-7 flex items-center justify-center hover:bg-black/5 cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-7 text-center text-xs font-mono-num font-semibold">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateQty(listing.id, Math.min(listing.quantityLeft, quantity + 1))
                            }
                            aria-label="Increase quantity"
                            className="w-7 h-7 flex items-center justify-center hover:bg-black/5 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <span className="font-mono-num text-sm font-semibold">
                          {formatINR(listing.discountPrice * quantity)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}

              {items.length > 0 && (
                <div className="space-y-4 pt-2">
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-[#141715]">Coupon Code</div>
                    <div className="flex gap-2">
                      <input
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                        placeholder="SAVE10, FIRST20, or RESCUE50"
                        className="flex-1 px-3 py-2 text-xs uppercase border border-black/15 bg-white font-mono-num"
                      />
                      <button
                        type="button"
                        onClick={handleApplyCoupon}
                        className="px-4 py-2 text-xs font-semibold bg-[#141715] text-white hover:bg-black cursor-pointer"
                      >
                        Apply
                      </button>
                    </div>
                    {couponFeedback && (
                      <p
                        className={`text-[11px] ${
                          couponPreview.discount > 0 ? 'text-[#166534]' : 'text-[#575C58]'
                        }`}
                      >
                        {couponFeedback}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-[#141715]">Demo Payment Method</div>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'demo_upi', label: 'Demo UPI' },
                        { id: 'demo_card', label: 'Demo Card' },
                        { id: 'demo_pay_at_pickup', label: 'Pay at Pickup' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setPaymentMethod(opt.id as PaymentMethod)}
                          className={`py-2 px-2 text-xs font-medium border cursor-pointer transition-colors ${
                            paymentMethod === opt.id
                              ? 'border-[#12372A] bg-[#12372A] text-white'
                              : 'border-black/15 bg-white text-[#575C58] hover:border-black/30'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-start gap-2 text-[11px] text-[#575C58] bg-amber-50 border border-amber-200 p-2.5">
                      <Info className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                      <span>Demo checkout only — no real payment is processed or charged.</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {items.length > 0 && (
              <div className="p-6 border-t border-black/10 bg-white space-y-3">
                {quoteError && (
                  <p className="text-xs text-amber-700">{quoteError}</p>
                )}
                {error && (
                  <div className="p-2.5 text-xs text-[#991B1B] bg-[#FEE2E2] border border-[#FECACA]">
                    {error}
                  </div>
                )}

                <div className="space-y-1.5 text-sm">
                  {couponPreview.discount > 0 && (
                    <div className="flex justify-between text-[#166534] text-xs font-semibold">
                      <span>Coupon ({couponPreview.code})</span>
                      <span className="font-mono-num">-{formatINR(couponPreview.discount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#575C58] text-xs">
                    <span>Total savings</span>
                    <span className="font-mono-num text-[#166534] font-semibold">
                      {quote ? formatINR(quote.savedAmount + couponPreview.discount) : 'Calculating...'}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#575C58] text-xs">
                    <span>Kitchen share (85%) / Fee (15%)</span>
                    <span className="font-mono-num">
                      {quote
                        ? `${formatINR(netRestaurantShare)} / ${formatINR(netCommission)}`
                        : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-base pt-2 border-t border-black/8">
                    <span>Payable total</span>
                    <span className="font-mono-num">
                      {quote ? formatINR(netPayable) : '...'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleConfirm}
                  disabled={submitting}
                  className="w-full py-3.5 bg-[#12372A] text-white text-sm font-semibold hover:bg-[#1E523F] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {!isSignedIn
                    ? 'Sign in to reserve meal'
                    : submitting
                    ? 'Reserving atomically...'
                    : `Confirm Demo Order · ${quote ? formatINR(netPayable) : ''}`}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
