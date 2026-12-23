import React, { useEffect, useMemo, useState } from 'react';
import { Bell, Database, Download, Lock, Mail, Search, ShieldAlert, Star, Trash2 } from 'lucide-react';
import {
  AppNotification,
  Complaint,
  FoodListing,
  FoodOrder,
  Restaurant,
  RestaurantStatus,
  SecurityAlert,
  UserProfile,
} from '../types/foodloop';
import {
  deleteNotificationAdmin,
  markSecurityAlertReviewed,
  publishNotificationAdmin,
  removeListingUnsafe,
  resolveComplaintAdmin,
  seedDemoCatalogAsAdmin,
  toggleListingFeatured,
  updateRestaurantStatus,
  updateUserStatusAdmin,
} from '../lib/firestoreService';
import { INITIAL_ADMIN_EMAIL } from '../lib/firebase';
import { formatINR } from '../lib/smartRules';

interface AdminPortalProps {
  adminUid: string;
  restaurants: Restaurant[];
  users: UserProfile[];
  listings: FoodListing[];
  orders: FoodOrder[];
  complaints: Complaint[];
  securityAlerts: SecurityAlert[];
  notifications?: AppNotification[];
  onLockAdmin: () => void;
  onRefresh: () => Promise<void>;
}

export function AdminPortal({
  adminUid,
  restaurants,
  users,
  listings,
  orders,
  complaints,
  securityAlerts,
  notifications = [],
  onLockAdmin,
  onRefresh,
}: AdminPortalProps) {
  const [tab, setTab] = useState<
    | 'commission'
    | 'security'
    | 'restaurants'
    | 'listings'
    | 'users'
    | 'orders'
    | 'complaints'
    | 'announcements'
  >('commission');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteMessage, setNoteMessage] = useState('');
  const [noteAudience, setNoteAudience] = useState<'all' | 'customer' | 'restaurant'>('all');
  const [alertConfig, setAlertConfig] = useState<{
    emailAlertsConfigured: boolean;
    recipientMasked: string;
  } | null>(null);

  useEffect(() => {
    fetch('/api/security/alert-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setAlertConfig(data);
      })
      .catch(() => null);
  }, []);

  const validOrders = useMemo(
    () => orders.filter((o) => o.status !== 'cancelled'),
    [orders]
  );

  const totalSales = validOrders.reduce((acc, o) => acc + o.totalAmount, 0);
  const totalCommission = validOrders.reduce((acc, o) => acc + o.commissionAmount, 0);
  const collectedCommission = validOrders
    .filter((o) => o.status === 'collected')
    .reduce((acc, o) => acc + o.commissionAmount, 0);
  const pendingCommission = Math.max(0, totalCommission - collectedCommission);
  const totalRestaurantShare = validOrders.reduce((acc, o) => acc + o.restaurantShare, 0);

  const commissionByRestaurant = useMemo(() => {
    const map: Record<
      string,
      { name: string; orders: number; sales: number; commission: number; share: number }
    > = {};
    for (const o of validOrders) {
      const key = o.restaurantId || o.restaurantName || 'kitchen';
      if (!map[key]) {
        map[key] = {
          name: o.restaurantName || 'Kitchen',
          orders: 0,
          sales: 0,
          commission: 0,
          share: 0,
        };
      }
      map[key].orders += 1;
      map[key].sales += o.totalAmount;
      map[key].commission += o.commissionAmount;
      map[key].share += o.restaurantShare;
    }
    return Object.values(map).sort((a, b) => b.commission - a.commission);
  }, [validOrders]);

  const exportCommissionCsv = () => {
    const headers = [
      'Order ID',
      'Restaurant',
      'Meal',
      'Qty',
      'Gross INR',
      'Admin Commission 15% INR',
      'Restaurant Share 85% INR',
      'Status',
    ];
    const rows = validOrders.map((o) => [
      o.id,
      `"${(o.restaurantName || '').replace(/"/g, '""')}"`,
      `"${o.listingTitle.replace(/"/g, '""')}"`,
      o.quantity,
      o.totalAmount,
      o.commissionAmount,
      o.restaurantShare,
      o.status,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'foodloop-admin-15pct-commission.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => {
      const hay = `${u.displayName || ''} ${u.email || ''} ${u.phone || ''} ${u.role || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [userSearch, users]);

  const exportTransactionsCsv = () => {
    const headers = [
      'Order ID',
      'Customer',
      'Restaurant',
      'Meal',
      'Qty',
      'Payment Method',
      'Coupon Code',
      'Coupon Discount INR',
      'Total INR',
      'Admin Commission 15% INR',
      'Restaurant Share 85% INR',
      'Status',
    ];
    const rows = orders.map((o) => [
      o.id,
      `"${(o.customerName || '').replace(/"/g, '""')}"`,
      `"${(o.restaurantName || '').replace(/"/g, '""')}"`,
      `"${o.listingTitle.replace(/"/g, '""')}"`,
      o.quantity,
      o.paymentMethod || 'demo_upi',
      o.couponCode || '',
      o.couponDiscount || 0,
      o.totalAmount,
      o.commissionAmount,
      o.restaurantShare,
      o.status,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'foodloop-transactions.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteMessage.trim()) return;
    await runAction(
      async () => {
        await publishNotificationAdmin({
          title: noteTitle,
          message: noteMessage,
          audience: noteAudience,
          createdBy: adminUid,
        });
        setNoteTitle('');
        setNoteMessage('');
        setNoteAudience('all');
      },
      'Announcement published to selected users.'
    );
  };

  const runAction = async (fn: () => Promise<void>, successMsg: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      await onRefresh();
      setNotice(successMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="max-w-7xl mx-auto px-5 md:px-10 pt-24 pb-20 space-y-8 portal-enter">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-black/10">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#166534] mb-1">
            <Lock className="w-3.5 h-3.5" />
            <span>Owner-locked session · {INITIAL_ADMIN_EMAIL}</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight mb-1">Admin Control</h1>
          <p className="text-sm text-[#575C58]">
            Manage approvals, safety reports, unauthorized access alerts, and your 15% commission ledger.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={exportCommissionCsv}
            className="inline-flex items-center gap-2 px-4 py-2.5 border border-black/15 bg-white text-xs font-semibold hover:bg-black/5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export 15% CSV
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              runAction(
                () => seedDemoCatalogAsAdmin(adminUid),
                'Initial 6 verified kitchens and studio deals seeded into Firestore.'
              )
            }
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#12372A] text-white text-xs font-semibold hover:bg-[#1E523F] transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5" />
            Seed 6 Live Kitchens
          </button>
          <button
            type="button"
            onClick={onLockAdmin}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#141715] text-[#E9B949] text-xs font-semibold hover:bg-black transition-colors cursor-pointer whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            Lock & Sign Out
          </button>
        </div>
      </div>

      {/* Highlighted Admin 15% Commission Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="portal-panel portal-card-hover bg-[#141715] text-white p-5 border border-black/10">
          <div className="text-xs text-[#E9B949] font-medium mb-1">
            Admin Commission (15%)
          </div>
          <div className="font-mono-num text-2xl md:text-3xl font-bold">
            {formatINR(totalCommission)}
          </div>
          <div className="text-[11px] text-white/65 mt-1 font-mono-num">
            {validOrders.length} active/completed orders
          </div>
        </div>
        <div className="bg-white border border-black/10 p-5">
          <div className="text-xs text-[#575C58] mb-1">Settled (Collected)</div>
          <div className="font-mono-num text-2xl font-bold text-[#166534]">
            {formatINR(collectedCommission)}
          </div>
          <div className="text-[11px] text-[#575C58] mt-1 font-mono-num">
            Pending pickup: {formatINR(pendingCommission)}
          </div>
        </div>
        <div className="bg-white border border-black/10 p-5">
          <div className="text-xs text-[#575C58] mb-1">Gross Order Sales</div>
          <div className="font-mono-num text-2xl font-bold text-[#141715]">
            {formatINR(totalSales)}
          </div>
          <div className="text-[11px] text-[#575C58] mt-1 font-mono-num">
            Kitchen payout (85%): {formatINR(totalRestaurantShare)}
          </div>
        </div>
        <div className="bg-white border border-black/10 p-5">
          <div className="text-xs text-[#575C58] mb-1">Approvals & Safety</div>
          <div className="font-mono-num text-2xl font-bold text-[#141715]">
            {restaurants.filter((r) => r.status === 'pending').length} /{' '}
            {complaints.filter((c) => c.status === 'open').length}
          </div>
          <div className="text-[11px] text-[#575C58] mt-1">
            Pending kitchens / Open reports
          </div>
        </div>
      </div>

      {notice && (
        <div className="p-3 text-xs bg-[#DCFCE7] text-[#166534] border border-[#BBF7D0]">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3 text-xs bg-[#FEE2E2] text-[#991B1B] border border-[#FECACA]">
          {error}
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {(
          [
            ['commission', `15% Commission (${validOrders.length})`],
            ['security', `Security Alerts (${securityAlerts.filter((a) => a.status === 'open').length})`],
            ['restaurants', `Restaurants (${restaurants.length})`],
            ['listings', `Listings (${listings.length})`],
            ['orders', `Orders (${orders.length})`],
            ['users', `Users (${users.length})`],
            ['complaints', `Complaints (${complaints.length})`],
            ['announcements', `Announcements (${notifications.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-4 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              tab === id
                ? id === 'commission'
                  ? 'bg-[#141715] text-[#E9B949]'
                  : id === 'security'
                  ? 'bg-[#991B1B] text-white'
                  : 'bg-[#12372A] text-white'
                : 'bg-white border border-black/10 text-[#575C58] hover:text-[#141715]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Table Panels */}
      <div key={tab} className="portal-panel bg-white border border-black/10 overflow-x-auto">
        {tab === 'security' && (
          <div>
            <div className="p-5 border-b border-black/10 bg-[#FEF2F2]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs">
                <Mail className="w-4 h-4 text-[#991B1B] shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-[#141715]">
                    Unauthorized Access Email Alerts{' '}
                    {alertConfig?.emailAlertsConfigured ? (
                      <span className="text-[#166534]">· Live SMTP Active</span>
                    ) : (
                      <span className="text-[#B45309]">· SMTP Setup Needed</span>
                    )}
                  </div>
                  <p className="text-[#575C58] mt-0.5 leading-relaxed">
                    {alertConfig?.emailAlertsConfigured
                      ? `Blocked attempts automatically email ${alertConfig.recipientMasked}.`
                      : `Every blocked attempt is logged securely here. Add SMTP_HOST, SMTP_USER, and SMTP_PASS in Settings → Secrets to also send live emails to ${alertConfig?.recipientMasked || INITIAL_ADMIN_EMAIL}.`}
                  </p>
                </div>
              </div>
            </div>
            {securityAlerts.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#575C58]">
                No unauthorized Admin Portal attempts recorded.
              </div>
            ) : (
              <div className="divide-y divide-black/8">
                {securityAlerts.map((alert) => (
                  <div
                    key={alert.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-[#991B1B]">
                          Blocked {alert.portal} attempt
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num text-[#575C58]">
                          {alert.attemptedEmail}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize text-[#575C58]">
                          Email: {alert.emailStatus.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-sm text-[#141715]">{alert.reason}</p>
                    </div>
                    {alert.status === 'open' ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          runAction(
                            () => markSecurityAlertReviewed(alert.id),
                            'Security alert marked as reviewed.'
                          )
                        }
                        className="px-3 py-1.5 text-xs font-semibold bg-[#141715] text-white hover:bg-black cursor-pointer shrink-0"
                      >
                        Mark Reviewed
                      </button>
                    ) : (
                      <span className="text-xs font-semibold text-[#166534] shrink-0">
                        Reviewed
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {tab === 'commission' && (
          <div className="p-5 md:p-6 space-y-6">
            <div>
              <h2 className="text-base font-bold mb-1">15% Commission Breakdown by Restaurant</h2>
              <p className="text-xs text-[#575C58] mb-4">
                Every order automatically splits 15% to Admin and 85% to the Restaurant. Enforced by server pricing and Firestore security rules.
              </p>
              <table className="w-full text-sm text-left">
                <thead className="border-b border-black/10 text-xs text-[#575C58]">
                  <tr>
                    <th className="py-2.5 pr-4 font-medium">Restaurant</th>
                    <th className="py-2.5 px-4 font-medium text-right">Orders</th>
                    <th className="py-2.5 px-4 font-medium text-right">Gross Sales</th>
                    <th className="py-2.5 px-4 font-medium text-right">Admin Fee (15%)</th>
                    <th className="py-2.5 pl-4 font-medium text-right">Kitchen Share (85%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/6">
                  {commissionByRestaurant.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-xs text-[#575C58]">
                        No orders yet. As soon as customers place orders, the 15% Admin commission appears here automatically.
                      </td>
                    </tr>
                  ) : (
                    commissionByRestaurant.map((row) => (
                      <tr key={row.name}>
                        <td className="py-3 pr-4 font-medium">{row.name}</td>
                        <td className="py-3 px-4 text-right font-mono-num">{row.orders}</td>
                        <td className="py-3 px-4 text-right font-mono-num">{formatINR(row.sales)}</td>
                        <td className="py-3 px-4 text-right font-mono-num font-bold text-[#B45309]">
                          {formatINR(row.commission)}
                        </td>
                        <td className="py-3 pl-4 text-right font-mono-num text-[#166534]">
                          {formatINR(row.share)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'restaurants' && (
          <table className="w-full text-sm text-left">
            <thead className="border-b border-black/10 text-xs text-[#575C58]">
              <tr>
                <th className="px-4 py-3 font-medium">Kitchen</th>
                <th className="px-4 py-3 font-medium">Area</th>
                <th className="px-4 py-3 font-medium">FSSAI</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/6">
              {restaurants.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-[#575C58]">
                    No restaurants yet. Click "Seed 6 Live Kitchens" above or register one from Restaurant Login.
                  </td>
                </tr>
              ) : (
                restaurants.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-medium">{r.name}</td>
                    <td className="px-4 py-3 text-[#575C58]">{r.area}</td>
                    <td className="px-4 py-3 font-mono-num text-xs">{r.fssaiNumber}</td>
                    <td className="px-4 py-3 capitalize font-semibold text-xs">{r.status}</td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      {(['approved', 'rejected', 'suspended'] as RestaurantStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={busy || r.status === st}
                          onClick={() =>
                            runAction(() => updateRestaurantStatus(r.id, st), `${r.name} marked ${st}.`)
                          }
                          className={`px-2.5 py-1 text-xs border cursor-pointer disabled:opacity-35 ${
                            st === 'approved'
                              ? 'border-[#BBF7D0] text-[#166534] hover:bg-[#DCFCE7]'
                              : 'border-[#FECACA] text-[#991B1B] hover:bg-[#FEE2E2]'
                          }`}
                        >
                          {st === 'approved' ? 'Approve' : st === 'rejected' ? 'Reject' : 'Suspend'}
                        </button>
                      ))}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {tab === 'listings' && (
          <table className="w-full text-sm text-left">
            <thead className="border-b border-black/10 text-xs text-[#575C58]">
              <tr>
                <th className="px-4 py-3 font-medium">Meal</th>
                <th className="px-4 py-3 font-medium">Kitchen</th>
                <th className="px-4 py-3 font-medium text-right">Price</th>
                <th className="px-4 py-3 font-medium text-right">Qty</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Moderation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/6">
              {listings.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3 font-medium">{item.title}</td>
                  <td className="px-4 py-3 text-[#575C58]">{item.restaurantName}</td>
                  <td className="px-4 py-3 text-right font-mono-num">{formatINR(item.discountPrice)}</td>
                  <td className="px-4 py-3 text-right font-mono-num">{item.quantityLeft}</td>
                  <td className="px-4 py-3 capitalize text-xs font-semibold">{item.status}</td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runAction(
                          () => toggleListingFeatured(item.id, !item.featured),
                          item.featured ? 'Removed from featured.' : 'Marked featured.'
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-black/15 hover:bg-black/5 cursor-pointer"
                    >
                      <Star className="w-3 h-3" fill={item.featured ? '#D97706' : 'none'} />
                      {item.featured ? 'Unfeature' : 'Feature'}
                    </button>
                    {item.status !== 'removed' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          runAction(
                            () => removeListingUnsafe(item.id),
                            'Listing removed as unsafe.'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-[#FECACA] text-[#991B1B] hover:bg-[#FEE2E2] cursor-pointer"
                      >
                        <ShieldAlert className="w-3 h-3" />
                        Remove Unsafe
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'orders' && (
          <div>
            <div className="p-4 border-b border-black/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-[#575C58]">
                {orders.length} total platform orders across all pickup states.
              </div>
              <button
                type="button"
                onClick={exportTransactionsCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-black/15 bg-white text-xs font-semibold hover:bg-black/5 cursor-pointer self-start sm:self-auto"
              >
                <Download className="w-3.5 h-3.5" />
                Export Transactions CSV
              </button>
            </div>
            <table className="w-full text-sm text-left">
              <thead className="border-b border-black/10 text-xs text-[#575C58]">
                <tr>
                  <th className="px-4 py-3 font-medium">Order</th>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">Kitchen</th>
                  <th className="px-4 py-3 font-medium">Payment</th>
                  <th className="px-4 py-3 font-medium text-right">Total</th>
                  <th className="px-4 py-3 font-medium text-right">Admin 15%</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/6">
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-3 font-medium">
                      {o.listingTitle} × {o.quantity}
                    </td>
                    <td className="px-4 py-3 text-[#575C58]">{o.customerName}</td>
                    <td className="px-4 py-3 text-[#575C58]">{o.restaurantName}</td>
                    <td className="px-4 py-3 text-xs text-[#575C58]">
                      {(o.paymentMethod || 'demo_upi').replace(/_/g, ' ')}
                      {o.couponCode ? ` · ${o.couponCode}` : ''}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num">{formatINR(o.totalAmount)}</td>
                    <td className="px-4 py-3 text-right font-mono-num font-bold text-[#B45309]">
                      {formatINR(o.commissionAmount)}
                    </td>
                    <td className="px-4 py-3 capitalize text-xs font-semibold">{o.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'users' && (
          <div>
            <div className="p-4 border-b border-black/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-[#575C58] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search by name, email, or mobile..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8F7F4] border border-black/15 focus:border-[#12372A] focus:outline-none"
                />
              </div>
              <span className="text-xs text-[#575C58]">
                Showing {filteredUsers.length} of {users.length} users
              </span>
            </div>
            <table className="w-full text-sm text-left">
              <thead className="border-b border-black/10 text-xs text-[#575C58]">
                <tr>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Email</th>
                  <th className="px-4 py-3 font-medium">Mobile</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/6">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-[#575C58]">
                      No users match your search.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => (
                    <tr key={u.uid}>
                      <td className="px-4 py-3 font-medium">{u.displayName}</td>
                      <td className="px-4 py-3 text-[#575C58]">{u.email}</td>
                      <td className="px-4 py-3 font-mono-num text-xs text-[#575C58]">
                        {u.phone || '—'}
                      </td>
                      <td className="px-4 py-3 capitalize text-xs font-semibold">{u.role}</td>
                      <td className="px-4 py-3 capitalize text-xs">{u.status}</td>
                      <td className="px-4 py-3 text-right">
                        {u.role !== 'admin' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              runAction(
                                () =>
                                  updateUserStatusAdmin(
                                    u.uid,
                                    u.status === 'active' ? 'suspended' : 'active'
                                  ),
                                `Updated ${u.displayName}.`
                              )
                            }
                            className="px-2.5 py-1 text-xs border border-black/15 hover:bg-black/5 cursor-pointer"
                          >
                            {u.status === 'active' ? 'Block / Suspend' : 'Unblock'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'complaints' && (
          <div className="divide-y divide-black/8">
            {complaints.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#575C58]">No complaints filed.</div>
            ) : (
              complaints.map((c) => (
                <div key={c.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-[#575C58] mb-1">
                      <span className="font-semibold text-[#991B1B]">{c.category}</span> ·{' '}
                      {c.restaurantName || 'General'} · by {c.reporterName || 'User'} ·{' '}
                      <span className="capitalize font-semibold">{c.status}</span>
                    </div>
                    <p className="text-sm">{c.message}</p>
                  </div>
                  {c.status === 'open' && (
                    <div className="flex gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          runAction(
                            () => resolveComplaintAdmin(c.id, 'resolved', 'Reviewed by FoodLoop admin.'),
                            'Complaint resolved.'
                          )
                        }
                        className="px-3 py-1.5 text-xs bg-[#12372A] text-white cursor-pointer"
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          runAction(
                            () => resolveComplaintAdmin(c.id, 'dismissed', 'Insufficient evidence.'),
                            'Complaint dismissed.'
                          )
                        }
                        className="px-3 py-1.5 text-xs border border-black/15 cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'announcements' && (
          <div className="p-5 md:p-6 space-y-6">
            <form onSubmit={handlePublishAnnouncement} className="space-y-3 max-w-2xl">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Bell className="w-4 h-4 text-[#12372A]" />
                <span>Send Platform Announcement</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  required
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder="Headline (e.g. Weekend Rescue Bonus)"
                  className="sm:col-span-2 px-3 py-2 text-xs border border-black/15 bg-[#F8F7F4]"
                />
                <select
                  value={noteAudience}
                  onChange={(e) => setNoteAudience(e.target.value as typeof noteAudience)}
                  className="px-3 py-2 text-xs border border-black/15 bg-[#F8F7F4]"
                >
                  <option value="all">All Users</option>
                  <option value="customer">Customers Only</option>
                  <option value="restaurant">Restaurants Only</option>
                </select>
              </div>
              <textarea
                required
                rows={2}
                value={noteMessage}
                onChange={(e) => setNoteMessage(e.target.value)}
                placeholder="Write a concise update for customers or partner kitchens..."
                className="w-full px-3 py-2 text-xs border border-black/15 bg-[#F8F7F4]"
              />
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 bg-[#12372A] text-white text-xs font-semibold hover:bg-[#1E523F] disabled:opacity-50 cursor-pointer"
              >
                Publish Announcement
              </button>
            </form>

            <div className="border-t border-black/10 pt-5 space-y-3">
              <h3 className="text-xs font-bold text-[#575C58] uppercase tracking-wider">
                Published Announcements ({notifications.length})
              </h3>
              {notifications.length === 0 ? (
                <p className="text-sm text-[#575C58]">No announcements sent yet.</p>
              ) : (
                <div className="divide-y divide-black/8 border border-black/10">
                  {notifications.map((note) => (
                    <div
                      key={note.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-bold text-[#141715]">{note.title}</span>
                          <span className="px-2 py-0.5 text-[10px] font-semibold uppercase bg-[#12372A]/10 text-[#12372A]">
                            {note.audience}
                          </span>
                        </div>
                        <p className="text-xs text-[#575C58]">{note.message}</p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          runAction(
                            () => deleteNotificationAdmin(note.id),
                            'Announcement removed.'
                          )
                        }
                        aria-label={`Delete ${note.title}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#991B1B] border border-[#FECACA] hover:bg-[#FEE2E2] cursor-pointer shrink-0 self-start sm:self-auto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
