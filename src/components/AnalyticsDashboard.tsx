import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import { FoodListing, FoodOrder, Restaurant, UserProfile } from '../types/foodloop';
import { formatINR } from '../lib/smartRules';

interface AnalyticsDashboardProps {
  role: UserProfile['role'] | null;
  orders: FoodOrder[];
  listings: FoodListing[];
  restaurants: Restaurant[];
  usersCount: number;
}

export function AnalyticsDashboard({
  role,
  orders,
  listings,
  restaurants,
  usersCount,
}: AnalyticsDashboardProps) {
  const [days, setDays] = useState<1 | 7 | 30 | 90>(30);
  const isPrivileged = role === 'admin' || role === 'restaurant';

  const filteredOrders = useMemo(() => {
    const cutoff = Date.now() - days * 86400000;
    return orders.filter((o) => {
      if (!o.createdAt) return true;
      const ms =
        typeof o.createdAt === 'string'
          ? new Date(o.createdAt).getTime()
          : (o.createdAt as { toMillis?: () => number }).toMillis?.() ?? Date.now();
      return ms >= cutoff;
    });
  }, [days, orders]);

  // Public safe community metrics (visible to ALL visitors, customers, restaurants & admin)
  const activeListings = useMemo(
    () => listings.filter((l) => l.status === 'active' && l.quantityLeft > 0),
    [listings]
  );
  const totalPortionsLive = activeListings.reduce((s, l) => s + l.quantityLeft, 0);
  const potentialSavingsLive = activeListings.reduce(
    (s, l) => s + Math.max(0, (l.originalPrice - l.discountPrice) * l.quantityLeft),
    0
  );
  const avgDiscountPct = activeListings.length
    ? Math.round(
        activeListings.reduce(
          (s, l) => s + ((l.originalPrice - l.discountPrice) / Math.max(1, l.originalPrice)) * 100,
          0
        ) / activeListings.length
      )
    : 0;
  const approvedKitchensCount = useMemo(() => {
    const fromRestaurants = restaurants.filter((r) => r.status === 'approved').length;
    if (fromRestaurants > 0) return fromRestaurants;
    return new Set(activeListings.map((l) => l.restaurantName)).size;
  }, [activeListings, restaurants]);

  // Privileged metrics (Admin sees platform totals, Restaurant sees its own kitchen)
  const activeOrders = filteredOrders.filter((o) => o.status !== 'cancelled');
  const totalSales = activeOrders.reduce((s, o) => s + o.totalAmount, 0);
  const totalCommission = activeOrders.reduce((s, o) => s + o.commissionAmount, 0);
  const restaurantShare = activeOrders.reduce((s, o) => s + o.restaurantShare, 0);
  const mealsRescued = activeOrders.reduce((s, o) => s + o.quantity, 0);
  const customerSavings = activeOrders.reduce((s, o) => s + o.savedAmount, 0);
  const unsoldQty = listings.reduce((s, l) => s + Math.max(0, l.quantityLeft), 0);

  // Daily orders series (privileged)
  const dailyData = useMemo(() => {
    const buckets: Record<string, { day: string; orders: number; sales: number }> = {};
    activeOrders.forEach((o) => {
      const date = o.createdAt
        ? new Date(
            typeof o.createdAt === 'string'
              ? o.createdAt
              : (o.createdAt as { toMillis?: () => number }).toMillis?.() ?? Date.now()
          )
        : new Date();
      const key = date.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
      if (!buckets[key]) buckets[key] = { day: key, orders: 0, sales: 0 };
      buckets[key].orders += 1;
      buckets[key].sales += o.totalAmount;
    });
    const list = Object.values(buckets);
    return list.length ? list : [{ day: 'Today', orders: 0, sales: 0 }];
  }, [activeOrders]);

  // Public category breakdown from active listings
  const categoryBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    activeListings.forEach((l) => {
      map[l.category] = (map[l.category] || 0) + l.quantityLeft;
    });
    return Object.entries(map)
      .map(([category, qty]) => ({ category, qty }))
      .sort((a, b) => b.qty - a.qty);
  }, [activeListings]);

  // Public area availability breakdown
  const areaBreakdown = useMemo(() => {
    const map: Record<string, { area: string; deals: number; portions: number }> = {};
    activeListings.forEach((l) => {
      const area = l.area || 'Central';
      if (!map[area]) map[area] = { area, deals: 0, portions: 0 };
      map[area].deals += 1;
      map[area].portions += l.quantityLeft;
    });
    return Object.values(map).sort((a, b) => b.portions - a.portions);
  }, [activeListings]);

  // Top foods (orders for privileged, live deal popularity for public)
  const topFoods = useMemo(() => {
    if (isPrivileged && activeOrders.length > 0) {
      const map: Record<string, number> = {};
      activeOrders.forEach((o) => {
        map[o.listingTitle] = (map[o.listingTitle] || 0) + o.quantity;
      });
      return Object.entries(map)
        .map(([name, qty]) => ({ name: name.slice(0, 18), qty }))
        .sort((a, b) => b.qty - a.qty)
        .slice(0, 6);
    }
    return [...activeListings]
      .sort((a, b) => b.initialQuantity - b.quantityLeft - (a.initialQuantity - a.quantityLeft))
      .slice(0, 6)
      .map((l) => ({
        name: l.title.slice(0, 18),
        qty: Math.max(1, l.quantityLeft),
      }));
  }, [activeListings, activeOrders, isPrivileged]);

  // Peak pickup hours
  const peakHours = useMemo(() => {
    const map: Record<string, number> = {
      '6 PM': 0,
      '7 PM': 0,
      '8 PM': 0,
      '9 PM': 0,
      '10 PM': 0,
    };
    const source = isPrivileged && activeOrders.length > 0
      ? activeOrders.map((o) => ({ win: o.pickupWindow, qty: o.quantity }))
      : activeListings.map((l) => ({ win: `${l.pickupStart} - ${l.pickupEnd}`, qty: l.quantityLeft }));
    source.forEach((row) => {
      const match = row.win.match(/(\d+)\s*(:\d+)?\s*(PM|AM)/i);
      if (match) {
        const key = `${match[1]} ${match[3].toUpperCase()}`;
        map[key] = (map[key] || 0) + row.qty;
      } else {
        map['8 PM'] += row.qty;
      }
    });
    return Object.entries(map).map(([hour, ordersCount]) => ({ hour, orders: ordersCount }));
  }, [activeListings, activeOrders, isPrivileged]);

  // Waste Report (privileged only — public shows safe kitchen rescue progress)
  const restaurantReport = useMemo(() => {
    const soldMap: Record<string, number> = {};
    const revMap: Record<string, number> = {};
    activeOrders.forEach((o) => {
      const key = o.restaurantName || 'Kitchen';
      soldMap[key] = (soldMap[key] || 0) + o.quantity;
      revMap[key] = (revMap[key] || 0) + o.totalAmount;
    });
    const unsoldMap: Record<string, number> = {};
    const initialMap: Record<string, number> = {};
    listings.forEach((l) => {
      unsoldMap[l.restaurantName] = (unsoldMap[l.restaurantName] || 0) + l.quantityLeft;
      initialMap[l.restaurantName] = (initialMap[l.restaurantName] || 0) + l.initialQuantity;
    });

    const names = Array.from(new Set([...Object.keys(soldMap), ...Object.keys(unsoldMap)]));
    return names
      .map((name) => {
        const rescued = soldMap[name] || 0;
        const unsold = unsoldMap[name] || 0;
        const total = Math.max(1, initialMap[name] || rescued + unsold);
        const wastePct = Math.round((unsold / total) * 100);
        return {
          name,
          rescued,
          unsold,
          revenue: revMap[name] || 0,
          wastePct,
        };
      })
      .sort((a, b) => b.revenue - a.revenue);
  }, [activeOrders, listings]);

  const exportCsv = () => {
    const headers = [
      'Order ID',
      'Restaurant',
      'Item',
      'Qty',
      'Total INR',
      'Saved INR',
      'Commission INR',
      'Restaurant Share INR',
      'Status',
    ];
    const rows = filteredOrders.map((o) => [
      o.id,
      `"${(o.restaurantName || '').replace(/"/g, '""')}"`,
      `"${o.listingTitle.replace(/"/g, '""')}"`,
      o.quantity,
      o.totalAmount,
      o.savedAmount,
      o.commissionAmount,
      o.restaurantShare,
      o.status,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `foodloop-analytics-${days}d.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const kpis = isPrivileged
    ? [
        { label: 'Orders', value: String(activeOrders.length) },
        { label: 'Gross Sales', value: formatINR(totalSales) },
        {
          label: role === 'admin' ? 'Admin Commission (15%)' : 'Kitchen Share (85%)',
          value: formatINR(role === 'admin' ? totalCommission : restaurantShare),
        },
        { label: 'Meals Rescued', value: String(mealsRescued) },
        { label: 'Customer Savings', value: formatINR(customerSavings) },
        {
          label: role === 'admin' ? 'Users / Kitchens' : 'Unsold Qty',
          value: role === 'admin' ? `${usersCount} / ${restaurants.length}` : String(unsoldQty),
        },
      ]
    : [
        { label: 'Live Deals', value: String(activeListings.length) },
        { label: 'Meals Available', value: String(totalPortionsLive) },
        { label: 'Approved Kitchens', value: String(approvedKitchensCount) },
        { label: 'Avg Discount', value: `${avgDiscountPct}%` },
        { label: 'Community Savings', value: formatINR(potentialSavingsLive) },
        { label: 'Est. CO₂ Prevented', value: `${Math.round(totalPortionsLive * 2.5)} kg` },
      ];

  const maxAreaPortions = Math.max(1, ...areaBreakdown.map((a) => a.portions));

  return (
    <section className="max-w-7xl mx-auto px-5 md:px-10 pt-24 pb-20 space-y-8 portal-enter">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-black/10">
        <div>
          <div className="text-xs font-semibold text-[#12372A] mb-1">
            {role === 'admin'
              ? 'Admin Analytics · Full Platform Access'
              : role === 'restaurant'
              ? 'Common Dashboard + Your Kitchen Metrics'
              : 'Common Dashboard · Open to Everyone'}
          </div>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight mb-1">
            {role === 'admin'
              ? 'Platform Dashboard'
              : role === 'restaurant'
              ? 'FoodLoop & Kitchen Dashboard'
              : 'FoodLoop Live Dashboard'}
          </h1>
          <p className="text-sm text-[#575C58]">
            {isPrivileged
              ? 'Orders, revenue split, rescued meals, and rule-based waste estimates.'
              : 'Aggregated food rescue stats open to all visitors, customers, and kitchens — no private user or financial data is shown.'}
          </p>
        </div>

        {isPrivileged && (
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                [1, 'Daily'],
                [7, 'Weekly'],
                [30, 'Monthly'],
                [90, '90d'],
              ] as const
            ).map(([d, label]) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  days === d
                    ? 'bg-[#12372A] text-white'
                    : 'bg-white border border-black/10 text-[#575C58] hover:text-[#141715]'
                }`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border border-black/15 bg-white hover:bg-black/5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        )}
      </div>

      {/* Rule-Based Insights Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-[#12372A]/6 border border-[#12372A]/15 p-4 text-xs">
        <div>
          <div className="font-bold text-[#12372A] mb-0.5">High-Demand Location (Estimate)</div>
          <p className="text-[#575C58]">
            {areaBreakdown[0]
              ? `${areaBreakdown[0].area} leads with ${areaBreakdown[0].portions} active portions across ${areaBreakdown[0].deals} listing(s).`
              : 'Demand hotspots appear once meals go live.'}
          </p>
        </div>
        <div>
          <div className="font-bold text-[#12372A] mb-0.5">Peak Pickup Window (Estimate)</div>
          <p className="text-[#575C58]">
            {(() => {
              const peak = [...peakHours].sort((a, b) => b.orders - a.orders)[0];
              return peak && peak.orders > 0
                ? `${peak.hour} shows the strongest pickup concentration (${peak.orders} portions/orders).`
                : 'Pickup trends populate as orders are placed.';
            })()}
          </p>
        </div>
        <div>
          <div className="font-bold text-[#12372A] mb-0.5">Discount Guidance (Rule-Based)</div>
          <p className="text-[#575C58]">
            {avgDiscountPct > 0
              ? `Current average discount is ${avgDiscountPct}%. Increase to 50–60% in the final hour to reduce unsold food.`
              : 'Aim for 40–55% off during evening closing windows to maximize pickups.'}
          </p>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {kpis.map((kpi, idx) => (
          <div
            key={kpi.label}
            style={{ animationDelay: `${idx * 45}ms` }}
            className="portal-panel portal-card-hover bg-white border border-black/10 p-4"
          >
            <div className="text-[11px] text-[#575C58] mb-1">{kpi.label}</div>
            <div className="font-mono-num text-xl font-bold text-[#141715]">{kpi.value}</div>
          </div>
        ))}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {isPrivileged ? (
          <div className="portal-panel portal-card-hover bg-white border border-black/10 p-5">
            <h2 className="text-sm font-bold mb-4">Daily Orders</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dailyData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="orders" stroke="#12372A" strokeWidth={2.5} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        ) : (
          <div className="portal-panel portal-card-hover bg-white border border-black/10 p-5">
            <h2 className="text-sm font-bold mb-4">Meals Available by Category</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="qty" fill="#12372A" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        <div className="portal-panel portal-card-hover bg-white border border-black/10 p-5">
          <h2 className="text-sm font-bold mb-4">
            {isPrivileged ? 'Peak Pickup Hours' : 'Popular Pickup Windows'}
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={peakHours}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="hour" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="orders" fill="#B45309" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="portal-panel portal-card-hover bg-white border border-black/10 p-5">
          <h2 className="text-sm font-bold mb-4">
            {isPrivileged && activeOrders.length > 0 ? 'Top Rescued Foods' : 'Trending Surplus Dishes'}
          </h2>
          <div className="h-64">
            {topFoods.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#575C58]">
                Active surplus dishes will appear here automatically.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topFoods} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis dataKey="name" type="category" width={120} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="qty" fill="#166534" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {isPrivileged ? (
          <div className="portal-panel portal-card-hover bg-white border border-black/10 p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold">Food Waste Report per Restaurant</h2>
              <span className="text-[11px] text-[#575C58]">Rule-based estimate</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-black/10 text-[#575C58]">
                  <tr>
                    <th className="py-2 font-medium">Restaurant</th>
                    <th className="py-2 font-medium text-right">Rescued</th>
                    <th className="py-2 font-medium text-right">Unsold</th>
                    <th className="py-2 font-medium text-right">Revenue</th>
                    <th className="py-2 font-medium text-right">Est. Waste %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/6">
                  {restaurantReport.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-[#575C58]">
                        No restaurant activity in this window.
                      </td>
                    </tr>
                  ) : (
                    restaurantReport.slice(0, 6).map((row) => (
                      <tr key={row.name}>
                        <td className="py-2.5 font-medium">{row.name}</td>
                        <td className="py-2.5 text-right font-mono-num text-[#166534]">{row.rescued}</td>
                        <td className="py-2.5 text-right font-mono-num">{row.unsold}</td>
                        <td className="py-2.5 text-right font-mono-num">{formatINR(row.revenue)}</td>
                        <td className="py-2.5 text-right font-mono-num w-28">
                          <div className="flex items-center justify-end gap-2">
                            <div className="w-12 h-1.5 bg-black/8 overflow-hidden">
                              <div
                                className="portal-bar h-full bg-[#B45309]"
                                style={{ width: `${Math.min(100, row.wastePct)}%` }}
                              />
                            </div>
                            <span>{row.wastePct}%</span>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="portal-panel portal-card-hover bg-white border border-black/10 p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold">Surplus Meals by Neighborhood</h2>
              <span className="text-[11px] text-[#575C58]">Live availability</span>
            </div>
            <div className="space-y-4">
              {areaBreakdown.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#575C58]">
                  Neighborhood stats will update once meals go live.
                </div>
              ) : (
                areaBreakdown.slice(0, 6).map((row, idx) => (
                  <div key={row.area} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#141715]">{row.area}</span>
                      <span className="font-mono-num text-[#575C58]">
                        {row.portions} meals · {row.deals} deals
                      </span>
                    </div>
                    <div className="h-2 bg-black/6 overflow-hidden">
                      <div
                        className="portal-bar h-full bg-[#12372A]"
                        style={{
                          width: `${Math.max(8, Math.round((row.portions / maxAreaPortions) * 100))}%`,
                          animationDelay: `${idx * 70}ms`,
                        }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
