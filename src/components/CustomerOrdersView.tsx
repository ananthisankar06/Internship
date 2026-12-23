import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  Clock,
  Heart,
  LogOut,
  MapPin,
  MessageSquare,
  Receipt,
  ShoppingBag,
  Star,
  User,
  UtensilsCrossed,
} from 'lucide-react';
import { AppNotification, ComplaintCategory, FoodOrder } from '../types/foodloop';
import { formatINR } from '../lib/smartRules';
import { FoodImage } from './FoodImage';
import { PickupQrBadge } from './PickupQrBadge';

interface CustomerOrdersViewProps {
  orders: FoodOrder[];
  notifications?: AppNotification[];
  mealsRescued: number;
  moneySaved: number;
  loading: boolean;
  displayName?: string;
  favoritesCount?: number;
  onCancelOrder: (orderId: string) => Promise<void>;
  onRateOrder: (orderId: string, rating: number, reviewText: string) => Promise<void>;
  onSubmitSupport?: (input: {
    category: ComplaintCategory;
    restaurantName: string;
    message: string;
  }) => Promise<void>;
  onBrowseDeals: () => void;
  onOpenFavorites?: () => void;
  onOpenDashboard?: () => void;
  onOpenPortals?: () => void;
  onOpenProfile?: () => void;
  onLogout?: () => void;
}

export function CustomerOrdersView({
  orders,
  notifications = [],
  mealsRescued,
  moneySaved,
  loading,
  displayName,
  favoritesCount = 0,
  onCancelOrder,
  onRateOrder,
  onSubmitSupport,
  onBrowseDeals,
  onOpenFavorites,
  onOpenDashboard,
  onOpenPortals,
  onOpenProfile,
  onLogout,
}: CustomerOrdersViewProps) {
  const [filter, setFilter] = useState<
    'all' | 'pending' | 'confirmed' | 'ready' | 'collected' | 'cancelled'
  >('all');
  const [ratingDrafts, setRatingDrafts] = useState<Record<string, { stars: number; text: string }>>({});
  const [openReceiptId, setOpenReceiptId] = useState<string | null>(null);
  const [supportOpen, setSupportOpen] = useState(false);
  const [supportCategory, setSupportCategory] = useState<ComplaintCategory>('Pickup');
  const [supportRestaurant, setSupportRestaurant] = useState('');
  const [supportMsg, setSupportMsg] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const visible = orders.filter((o) => (filter === 'all' ? true : o.status === filter));
  const activeCount = orders.filter((o) =>
    ['pending', 'confirmed', 'ready'].includes(o.status)
  ).length;

  const handleRate = async (orderId: string) => {
    const draft = ratingDrafts[orderId] || { stars: 5, text: '' };
    setBusyId(orderId);
    setError(null);
    try {
      await onRateOrder(orderId, draft.stars, draft.text);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save rating.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (orderId: string) => {
    setBusyId(orderId);
    setError(null);
    try {
      await onCancelOrder(orderId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel order.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitSupport || supportMsg.trim().length < 5) {
      setError('Please enter at least 5 characters describing the issue.');
      return;
    }
    setBusyId('support');
    setError(null);
    setNotice(null);
    try {
      await onSubmitSupport({
        category: supportCategory,
        restaurantName: supportRestaurant,
        message: supportMsg,
      });
      setSupportMsg('');
      setSupportRestaurant('');
      setSupportOpen(false);
      setNotice('Support ticket sent to Admin team.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send complaint.');
    } finally {
      setBusyId(null);
    }
  };

  const statusLabel: Record<FoodOrder['status'], string> = {
    pending: 'Pending confirmation',
    confirmed: 'Confirmed',
    ready: 'Ready for pickup',
    collected: 'Collected',
    cancelled: 'Cancelled',
  };

  return (
    <section className="max-w-6xl mx-auto px-5 md:px-10 pt-24 pb-20 portal-enter">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-black/10">
        <div>
          <div className="text-[11px] font-semibold text-[#12372A] mb-1">
            01 · Customer Portal
          </div>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight mb-2">
            {displayName ? `Welcome, ${displayName.split(' ')[0]}` : 'Customer Portal'}
          </h1>
          <p className="text-sm text-[#575C58]">
            Track your orders, show your pickup code or QR pass at the counter, and download digital receipts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5 md:gap-6 text-sm">
          <div>
            <div className="text-xs text-[#575C58] mb-0.5">Meals Rescued</div>
            <div className="font-mono-num text-2xl font-bold text-[#12372A]">{mealsRescued}</div>
          </div>
          <div className="h-9 w-px bg-black/10" aria-hidden="true" />
          <div>
            <div className="text-xs text-[#575C58] mb-0.5">Money Saved</div>
            <div className="font-mono-num text-2xl font-bold text-[#166534]">
              {formatINR(moneySaved)}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onOpenProfile && (
              <button
                type="button"
                onClick={onOpenProfile}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-black/15 bg-white hover:bg-black/5 cursor-pointer"
              >
                <User className="w-3.5 h-3.5" />
                Profile
              </button>
            )}
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-black/15 text-[#575C58] hover:text-[#141715] hover:bg-black/5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Log Out
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Announcements / Live Notifications */}
      {notifications.length > 0 && (
        <div className="mt-6 bg-[#12372A] text-white p-4 flex items-start gap-3">
          <Bell className="w-4 h-4 text-[#E9B949] shrink-0 mt-0.5" />
          <div className="text-xs space-y-1 flex-1">
            <div className="font-bold text-[#E9B949]">{notifications[0].title}</div>
            <p className="text-white/90 leading-relaxed">{notifications[0].message}</p>
          </div>
        </div>
      )}

      {/* Customer Portal Features List */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 pt-6 pb-2">
        <button
          type="button"
          onClick={onBrowseDeals}
          className="portal-panel portal-card-hover text-left bg-white border border-black/10 p-4 cursor-pointer"
        >
          <UtensilsCrossed className="w-4 h-4 text-[#12372A] mb-2" />
          <div className="text-sm font-bold text-[#141715]">Live Rescue Deals</div>
          <p className="text-[11px] text-[#575C58] mt-0.5">
            Browse surplus meals & apply coupons
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilter('all')}
          className="portal-panel portal-card-hover text-left bg-white border border-black/10 p-4 cursor-pointer"
          style={{ animationDelay: '45ms' }}
        >
          <ShoppingBag className="w-4 h-4 text-[#12372A] mb-2" />
          <div className="text-sm font-bold text-[#141715]">My Orders & QR Codes</div>
          <p className="text-[11px] text-[#575C58] mt-0.5 font-mono-num">
            {activeCount} active · {orders.length} total
          </p>
        </button>

        {onOpenFavorites && (
          <button
            type="button"
            onClick={onOpenFavorites}
            className="portal-panel portal-card-hover text-left bg-white border border-black/10 p-4 cursor-pointer"
            style={{ animationDelay: '90ms' }}
          >
            <Heart className="w-4 h-4 text-[#12372A] mb-2" />
            <div className="text-sm font-bold text-[#141715]">Saved Favorites</div>
            <p className="text-[11px] text-[#575C58] mt-0.5 font-mono-num">
              {favoritesCount} bookmarked meal{favoritesCount === 1 ? '' : 's'}
            </p>
          </button>
        )}

        {onOpenDashboard && (
          <button
            type="button"
            onClick={onOpenDashboard}
            className="portal-panel portal-card-hover text-left bg-white border border-black/10 p-4 cursor-pointer"
            style={{ animationDelay: '135ms' }}
          >
            <BarChart3 className="w-4 h-4 text-[#12372A] mb-2" />
            <div className="text-sm font-bold text-[#141715]">Common Dashboard</div>
            <p className="text-[11px] text-[#575C58] mt-0.5">
              Live community rescue metrics
            </p>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-4 pt-3 pb-1 text-xs font-semibold">
        {onOpenPortals && (
          <button
            type="button"
            onClick={onOpenPortals}
            className="text-[#575C58] hover:text-[#141715] underline underline-offset-4 cursor-pointer"
          >
            View all Login Portals
          </button>
        )}
        {onSubmitSupport && (
          <button
            type="button"
            onClick={() => setSupportOpen((s) => !s)}
            className="inline-flex items-center gap-1.5 text-[#12372A] hover:underline underline-offset-4 cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Customer Support / Report Issue
          </button>
        )}
      </div>

      {supportOpen && onSubmitSupport && (
        <form
          onSubmit={(e) => void handleSupportSubmit(e)}
          className="mt-4 bg-white border border-black/10 p-5 space-y-3 max-w-2xl portal-panel"
        >
          <div className="text-sm font-bold">Submit Support Request / Complaint</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={supportCategory}
              onChange={(e) => setSupportCategory(e.target.value as ComplaintCategory)}
              className="px-3 py-2 text-xs border border-black/15 bg-[#F8F7F4]"
            >
              {(['Safety', 'Quality', 'Pickup', 'Quantity', 'Other'] as const).map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <input
              value={supportRestaurant}
              onChange={(e) => setSupportRestaurant(e.target.value)}
              placeholder="Restaurant name (optional)"
              className="px-3 py-2 text-xs border border-black/15 bg-[#F8F7F4]"
            />
          </div>
          <textarea
            required
            rows={2}
            value={supportMsg}
            onChange={(e) => setSupportMsg(e.target.value)}
            placeholder="Describe your issue or refund request..."
            className="w-full px-3 py-2 text-xs border border-black/15 bg-[#F8F7F4]"
          />
          <button
            type="submit"
            disabled={busyId === 'support'}
            className="px-4 py-2 bg-[#12372A] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {busyId === 'support' ? 'Sending...' : 'Submit Ticket'}
          </button>
        </form>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 py-5 overflow-x-auto">
        {(['all', 'pending', 'confirmed', 'ready', 'collected', 'cancelled'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-4 py-2 text-xs font-semibold capitalize transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              filter === tab
                ? 'bg-[#12372A] text-white'
                : 'bg-white border border-black/10 text-[#575C58] hover:text-[#141715]'
            }`}
          >
            {tab === 'all' ? 'All Orders' : tab}
          </button>
        ))}
      </div>

      {notice && (
        <div className="mb-5 p-3 text-xs text-[#166534] bg-[#DCFCE7] border border-[#BBF7D0]">
          {notice}
        </div>
      )}
      {error && (
        <div className="mb-5 p-3 text-xs text-[#991B1B] bg-[#FEE2E2] border border-[#FECACA]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-28 bg-black/5 animate-pulse" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-white border border-black/10 p-12 text-center">
          <p className="text-sm text-[#575C58] mb-4">
            No {filter === 'all' ? '' : `${filter} `}orders yet.
          </p>
          <button
            type="button"
            onClick={onBrowseDeals}
            className="px-5 py-2.5 bg-[#12372A] text-white text-sm font-semibold hover:bg-[#1E523F] cursor-pointer"
          >
            Explore Live Deals
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {visible.map((order, idx) => {
            const draft = ratingDrafts[order.id] || { stars: order.rating || 5, text: order.reviewText || '' };
            const isActivePickup = ['pending', 'confirmed', 'ready'].includes(order.status);
            const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              order.restaurantName || 'Restaurant'
            )}`;
            return (
              <div
                key={order.id}
                style={{ animationDelay: `${Math.min(idx, 5) * 55}ms` }}
                className="portal-panel portal-card-hover bg-white border border-black/10 p-5 md:p-6 space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                  <div className="flex gap-4 min-w-0">
                    <div className="w-20 h-20 shrink-0 overflow-hidden bg-black/5">
                      <FoodImage
                        src={order.photoUrl}
                        alt={order.listingTitle}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#575C58] mb-1">
                        <span
                          className={`font-semibold ${
                            order.status === 'ready' || order.status === 'confirmed'
                              ? 'text-[#B45309]'
                              : order.status === 'pending'
                              ? 'text-[#1D4ED8]'
                              : order.status === 'collected'
                              ? 'text-[#166534]'
                              : 'text-[#991B1B]'
                          }`}
                        >
                          {statusLabel[order.status]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{order.restaurantName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {order.pickupWindow}
                        </span>
                      </div>
                      <h3 className="text-base font-bold truncate">
                        {order.listingTitle} × {order.quantity}
                      </h3>
                      <div className="flex flex-wrap items-center gap-3 text-xs mt-1.5">
                        <span className="font-mono-num font-semibold">{formatINR(order.totalAmount)}</span>
                        <span className="text-[#166534] font-mono-num">
                          Saved {formatINR(order.savedAmount)}
                        </span>
                        <span className="text-[#575C58] capitalize">
                          {order.paymentMethod.replace('demo_', '').replace(/_/g, ' ')} (demo)
                        </span>
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#12372A] font-semibold hover:underline"
                        >
                          <MapPin className="w-3 h-3" />
                          Directions
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            setOpenReceiptId((prev) => (prev === order.id ? null : order.id))
                          }
                          className="inline-flex items-center gap-1 text-[#575C58] hover:text-[#141715] font-semibold cursor-pointer"
                        >
                          <Receipt className="w-3 h-3" />
                          Receipt
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Pickup code + QR or rating area */}
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 shrink-0">
                    {isActivePickup && (
                      <>
                        <div className="flex items-center gap-2.5 px-3 py-2 bg-[#12372A] text-white">
                          <PickupQrBadge value={`${order.id}-${order.pickupCode}`} size={48} />
                          <div className="text-center pr-1">
                            <div className="text-[10px] opacity-80">Pickup code</div>
                            <div className="font-mono-num text-xl font-bold tracking-[0.2em]">
                              {order.pickupCode}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => handleCancel(order.id)}
                          className="px-3.5 py-2 text-xs font-medium text-[#991B1B] border border-[#FECACA] hover:bg-[#FEE2E2] disabled:opacity-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </>
                    )}

                    {order.status === 'collected' && (
                      <div className="w-full sm:w-72 space-y-2">
                        {order.rating ? (
                          <div className="text-xs text-[#575C58]">
                            <div className="flex items-center gap-1 text-[#B45309] font-semibold mb-1">
                              {Array.from({ length: order.rating }).map((_, starIdx) => (
                                <Star key={starIdx} className="w-3.5 h-3.5 fill-current" />
                              ))}
                              <span className="ml-1 text-[#141715]">Rated {order.rating}/5</span>
                            </div>
                            {order.reviewText && <p className="italic">"{order.reviewText}"</p>}
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-1">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                  key={star}
                                  type="button"
                                  onClick={() =>
                                    setRatingDrafts((prev) => ({
                                      ...prev,
                                      [order.id]: { ...draft, stars: star },
                                    }))
                                  }
                                  aria-label={`Rate ${star} stars`}
                                  className="cursor-pointer p-0.5"
                                >
                                  <Star
                                    className="w-4 h-4"
                                    fill={star <= draft.stars ? '#D97706' : 'none'}
                                    stroke={star <= draft.stars ? '#D97706' : '#9CA3AF'}
                                  />
                                </button>
                              ))}
                            </div>
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={draft.text}
                                onChange={(e) =>
                                  setRatingDrafts((prev) => ({
                                    ...prev,
                                    [order.id]: { ...draft, text: e.target.value },
                                  }))
                                }
                                placeholder="Short note (optional)"
                                className="flex-1 px-2.5 py-1.5 text-xs border border-black/15 bg-[#F8F7F4]"
                              />
                              <button
                                type="button"
                                disabled={busyId === order.id}
                                onClick={() => handleRate(order.id)}
                                className="px-3 py-1.5 text-xs font-semibold bg-[#12372A] text-white cursor-pointer"
                              >
                                Save
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Expandable Digital Order Receipt */}
                {openReceiptId === order.id && (
                  <div className="pt-4 border-t border-black/10 text-xs grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F8F7F4] p-4 font-mono-num">
                    <div>
                      <div className="text-[#575C58] font-sans">Order ID</div>
                      <div className="font-bold">#{order.id.slice(-8).toUpperCase()}</div>
                    </div>
                    <div>
                      <div className="text-[#575C58] font-sans">Unit Price × Qty</div>
                      <div className="font-bold">
                        {formatINR(order.unitDiscountPrice)} × {order.quantity}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#575C58] font-sans">Coupon Discount</div>
                      <div className="font-bold text-[#166534]">
                        {order.couponCode
                          ? `${order.couponCode} (-${formatINR(order.couponDiscount || 0)})`
                          : 'None'}
                      </div>
                    </div>
                    <div className="flex items-end justify-between gap-2">
                      <div>
                        <div className="text-[#575C58] font-sans">Net Paid (Demo)</div>
                        <div className="font-bold text-[#12372A]">{formatINR(order.totalAmount)}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="font-sans px-2.5 py-1 bg-white border border-black/15 text-[11px] font-semibold cursor-pointer hover:bg-black/5"
                      >
                        Print
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
