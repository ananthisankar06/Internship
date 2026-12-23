import React, { useEffect, useRef, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Download,
  Edit3,
  LogOut,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  AppNotification,
  FoodListing,
  FoodOrder,
  ListingCategory,
  Restaurant,
  UserProfile,
} from '../types/foodloop';
import { ALLERGENS_LIST, AREAS, HERO_SCENES } from '../data/showcase';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  deleteListingDoc,
  registerRestaurant,
  saveFoodListing,
  toggleListingSoldOut,
  updateOrderStatusByRestaurant,
  verifyAndCollectOrder,
} from '../lib/firestoreService';
import {
  calculateDiscountPct,
  estimateOptimalDiscount,
  formatINR,
  isListingExpired,
} from '../lib/smartRules';
import { FoodImage } from './FoodImage';
import { compressFoodPhoto, isUploadedDataPhoto } from '../lib/imageUpload';

interface RestaurantPortalProps {
  profile: UserProfile;
  restaurants: Restaurant[];
  listings: FoodListing[];
  notifications?: AppNotification[];
  onOpenProfile?: () => void;
  onLogout?: () => void;
  onRefresh: () => Promise<void>;
}

const PHOTO_PRESETS = HERO_SCENES.map((s) => ({ label: s.heroWord, url: s.imageUrl, bg: s.themeBg }));

export function RestaurantPortal({
  profile,
  restaurants,
  listings,
  notifications = [],
  onOpenProfile,
  onLogout,
  onRefresh,
}: RestaurantPortalProps) {
  const [liveOrders, setLiveOrders] = useState<FoodOrder[]>([]);
  const [codeInputs, setCodeInputs] = useState<Record<string, string>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [orderBusyId, setOrderBusyId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  // Restaurant registration form
  const [regName, setRegName] = useState('');
  const [regOwnerName, setRegOwnerName] = useState(profile.displayName || '');
  const [regContactPhone, setRegContactPhone] = useState(profile.phone || '');
  const [regLogoUrl, setRegLogoUrl] = useState('');
  const [regLogoName, setRegLogoName] = useState<string | null>(null);
  const [regCuisine, setRegCuisine] = useState('');
  const [regArea, setRegArea] = useState('Indiranagar');
  const [regAddress, setRegAddress] = useState('');
  const [regFssai, setRegFssai] = useState('');

  // Food listing form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ListingCategory>('Meals');
  const [diet, setDiet] = useState<FoodListing['diet']>('veg');
  const [photoUrl, setPhotoUrl] = useState(PHOTO_PRESETS[0].url);
  const [themeBg, setThemeBg] = useState(PHOTO_PRESETS[0].bg);
  const [originalPrice, setOriginalPrice] = useState('320');
  const [discountPrice, setDiscountPrice] = useState('149');
  const [quantity, setQuantity] = useState('6');
  const [pickupStart, setPickupStart] = useState('8:30 PM');
  const [pickupEnd, setPickupEnd] = useState('10:15 PM');
  const [preparedAt, setPreparedAt] = useState('5:30 PM');
  const [bestBeforeHours, setBestBeforeHours] = useState('3');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [safeConfirmed, setSafeConfirmed] = useState(false);
  const [smartHint, setSmartHint] = useState<string | null>(null);

  const myRestaurant = restaurants[0] || null;
  const isApproved = myRestaurant?.status === 'approved';

  // Realtime incoming orders listener for this restaurant owner
  useEffect(() => {
    if (!profile.uid || !auth.currentUser || auth.currentUser.uid !== profile.uid) {
      setLiveOrders([]);
      return;
    }
    const q = query(
      collection(db, 'orders'),
      where('restaurantOwnerId', '==', profile.uid),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setLiveOrders(snap.docs.map((d) => d.data() as FoodOrder));
      },
      (err) => {
        if (!auth.currentUser) return;
        handleFirestoreError(err, OperationType.LIST, 'orders');
      }
    );
    return unsub;
  }, [profile.uid]);

  const grossSales = liveOrders
    .filter((o) => o.status !== 'cancelled')
    .reduce((acc, o) => acc + o.totalAmount, 0);
  const totalCommission = liveOrders
    .filter((o) => o.status !== 'cancelled')
    .reduce((acc, o) => acc + o.commissionAmount, 0);
  const restaurantShare = liveOrders
    .filter((o) => o.status !== 'cancelled')
    .reduce((acc, o) => acc + o.restaurantShare, 0);

  const activeListingsCount = listings.filter(
    (item) => item.status === 'active' && item.quantityLeft > 0 && !isListingExpired(item)
  ).length;
  const pendingOrdersCount = liveOrders.filter(
    (o) => o.status === 'pending' || o.status === 'confirmed' || o.status === 'ready'
  ).length;
  const completedOrdersCount = liveOrders.filter((o) => o.status === 'collected').length;
  const lowStockListings = listings.filter(
    (item) => item.status === 'active' && !isListingExpired(item) && item.quantityLeft <= 2
  );
  const expiringSoonListings = listings.filter((item) => {
    if (item.status !== 'active' || isListingExpired(item)) return false;
    const msLeft = new Date(item.bestBefore).getTime() - Date.now();
    return msLeft > 0 && msLeft <= 60 * 60 * 1000;
  });

  const exportEarningsCsv = () => {
    const headers = [
      'Order ID',
      'Meal',
      'Customer',
      'Qty',
      'Gross INR',
      'Platform Fee 15% INR',
      'Restaurant Share 85% INR',
      'Payment Method',
      'Coupon',
      'Status',
    ];
    const rows = liveOrders.map((o) => [
      o.id,
      `"${o.listingTitle.replace(/"/g, '""')}"`,
      `"${(o.customerName || 'Customer').replace(/"/g, '""')}"`,
      o.quantity,
      o.totalAmount,
      o.commissionAmount,
      o.restaurantShare,
      o.paymentMethod || 'demo_upi',
      o.couponCode || '',
      o.status,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'foodloop-restaurant-earnings.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    setUploadingLogo(true);
    try {
      const compressed = await compressFoodPhoto(file);
      setRegLogoUrl(compressed);
      setRegLogoName(file.name);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to upload logo.');
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) {
        logoInputRef.current.value = '';
      }
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    const cleanFssai = regFssai.replace(/\D/g, '');
    if (cleanFssai.length < 10) {
      setErrorMessage('Enter a valid 10–14 digit FSSAI license number.');
      return;
    }
    setSubmitting(true);
    try {
      await registerRestaurant({
        ownerId: profile.uid,
        ownerName: regOwnerName.trim() || profile.displayName,
        contactPhone: regContactPhone.trim() || undefined,
        logoUrl: regLogoUrl || undefined,
        name: regName,
        cuisine: regCuisine,
        area: regArea,
        address: regAddress,
        fssaiNumber: cleanFssai,
        lat: 12.9716,
        lng: 77.5946,
      });
      setStatusMessage('Kitchen registered! Waiting for admin approval before listings go live.');
      setRegName('');
      setRegCuisine('');
      setRegAddress('');
      setRegFssai('');
      setRegLogoUrl('');
      setRegLogoName(null);
      await onRefresh();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to register kitchen.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSuggestDiscount = async () => {
    const orig = Number(originalPrice) || 300;
    const qty = Number(quantity) || 5;
    const mins = (Number(bestBeforeHours) || 3) * 60;
    try {
      const resp = await fetch('/api/smart/discount', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originalPrice: orig,
          quantityLeft: qty,
          minutesRemaining: mins,
          pastOrderCount: liveOrders.length,
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        setDiscountPrice(String(data.suggestedPrice));
        setSmartHint(
          `Estimate: ${data.recommendedDiscountPct}% off (${formatINR(data.suggestedPrice)}) · Demand ${data.demandLevel}. ${data.rationale}`
        );
        return;
      }
    } catch {
      // Fallback to identical pure rule calculation
    }
    const local = estimateOptimalDiscount({
      originalPrice: orig,
      quantityLeft: qty,
      minutesRemaining: mins,
      pastOrderCount: liveOrders.length,
    });
    setDiscountPrice(String(local.suggestedPrice));
    setSmartHint(
      `Estimate: ${local.recommendedDiscountPct}% off (${formatINR(local.suggestedPrice)}) · Demand ${local.demandLevel}. ${local.rationale}`
    );
  };

  const resetListingForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setCategory('Meals');
    setDiet('veg');
    setOriginalPrice('320');
    setDiscountPrice('149');
    setQuantity('6');
    setAllergens([]);
    setSafeConfirmed(false);
    setSmartHint(null);
    setUploadedFileName(null);
    setPhotoUrl(PHOTO_PRESETS[0].url);
    setThemeBg(PHOTO_PRESETS[0].bg);
  };

  const handleSaveListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myRestaurant || !isApproved) {
      setErrorMessage('Your restaurant must be approved by an admin before publishing meals.');
      return;
    }
    if (!safeConfirmed) {
      setErrorMessage('Please confirm that this food is safe to consume before publishing.');
      return;
    }
    const orig = Number(originalPrice);
    const disc = Number(discountPrice);
    const qty = Number(quantity);
    if (!orig || disc > orig || disc < 0 || qty < 0) {
      setErrorMessage('Check prices (discount <= original) and quantity (>= 0).');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const bestBefore = new Date(Date.now() + Number(bestBeforeHours || 3) * 3600 * 1000).toISOString();
      await saveFoodListing({
        id: editingId || undefined,
        restaurant: myRestaurant,
        title,
        description,
        category,
        diet,
        photoUrl,
        originalPrice: orig,
        discountPrice: disc,
        quantityLeft: qty,
        initialQuantity: Math.max(qty, 1),
        pickupStart,
        pickupEnd,
        preparedAt,
        bestBefore,
        allergens,
        safeConfirmed,
        themeBg,
        heroWord: category.toUpperCase(),
      });
      setStatusMessage(editingId ? 'Meal listing updated.' : 'Surplus meal published live.');
      resetListingForm();
      await onRefresh();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save meal listing.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (item: FoodListing) => {
    setEditingId(item.id);
    setTitle(item.title);
    setDescription(item.description || '');
    setCategory(item.category);
    setDiet(item.diet);
    setPhotoUrl(item.photoUrl || PHOTO_PRESETS[0].url);
    setThemeBg(item.themeBg || PHOTO_PRESETS[0].bg);
    setOriginalPrice(String(item.originalPrice));
    setDiscountPrice(String(item.discountPrice));
    setQuantity(String(item.quantityLeft));
    setPickupStart(item.pickupStart);
    setPickupEnd(item.pickupEnd);
    setPreparedAt(item.preparedAt || '5:30 PM');
    setAllergens(item.allergens || []);
    setSafeConfirmed(item.safeConfirmed);
    setUploadedFileName(item.photoUrl && isUploadedDataPhoto(item.photoUrl) ? 'Uploaded photo' : null);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setUploadingPhoto(true);
    try {
      const compressed = await compressFoodPhoto(file);
      setPhotoUrl(compressed);
      setUploadedFileName(file.name);
      setStatusMessage('Food photo uploaded and optimized for fast loading.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleOrderStatusChange = async (
    orderId: string,
    nextStatus: 'confirmed' | 'ready' | 'cancelled',
    successText: string
  ) => {
    setErrorMessage(null);
    setStatusMessage(null);
    setOrderBusyId(orderId);
    try {
      await updateOrderStatusByRestaurant(orderId, nextStatus);
      setStatusMessage(successText);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not update order status.');
    } finally {
      setOrderBusyId(null);
    }
  };

  const handleToggleSoldOut = async (item: FoodListing) => {
    setErrorMessage(null);
    setStatusMessage(null);
    const shouldMarkSoldOut = item.status === 'active' && item.quantityLeft > 0;
    try {
      await toggleListingSoldOut(item.id, shouldMarkSoldOut, Math.max(1, item.initialQuantity));
      setStatusMessage(
        shouldMarkSoldOut
          ? `${item.title} marked as sold out.`
          : `${item.title} reactivated with stock.`
      );
      await onRefresh();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not update stock status.');
    }
  };

  const handleVerifyPickup = async (orderId: string) => {
    const code = (codeInputs[orderId] || '').trim();
    if (code.length !== 4) {
      setErrorMessage('Enter the 4-digit pickup code shown by the customer.');
      return;
    }
    setErrorMessage(null);
    setStatusMessage(null);
    setOrderBusyId(orderId);
    try {
      await verifyAndCollectOrder(orderId, code);
      setStatusMessage('Pickup code verified once and order marked collected.');
      setCodeInputs((prev) => ({ ...prev, [orderId]: '' }));
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Code verification failed.');
    } finally {
      setOrderBusyId(null);
    }
  };

  return (
    <section className="max-w-7xl mx-auto px-5 md:px-10 pt-24 pb-20 space-y-10 portal-enter">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-black/10">
        <div className="flex items-start gap-4">
          {myRestaurant?.logoUrl && (
            <div className="w-14 h-14 shrink-0 border border-black/10 bg-white overflow-hidden">
              <FoodImage
                src={myRestaurant.logoUrl}
                alt={`${myRestaurant.name} logo`}
                className="w-full h-full object-cover"
              />
            </div>
          )}
          <div>
            <h1 className="text-3xl md:text-4xl font-bold tracking-tight mb-1">
              Restaurant Portal
            </h1>
            <p className="text-sm text-[#575C58]">
              Manage surplus meals, accept and prepare pickup orders, verify single-use codes, and track your 85% earnings share.
            </p>
            {myRestaurant && (
              <div className="text-xs text-[#575C58] mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold text-[#141715]">{myRestaurant.name}</span>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-semibold capitalize ${
                    myRestaurant.status === 'approved'
                      ? 'text-[#166534]'
                      : myRestaurant.status === 'pending'
                      ? 'text-[#B45309]'
                      : 'text-[#991B1B]'
                  }`}
                >
                  {myRestaurant.status}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">FSSAI {myRestaurant.fssaiNumber}</span>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={exportEarningsCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-black/15 bg-white text-xs font-semibold hover:bg-black/5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Earnings CSV
          </button>
          {onOpenProfile && (
            <button
              type="button"
              onClick={onOpenProfile}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-black/15 bg-white text-xs font-semibold hover:bg-black/5 cursor-pointer whitespace-nowrap"
            >
              <User className="w-3.5 h-3.5" />
              Profile
            </button>
          )}
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-black/15 bg-[#141715] text-white text-xs font-semibold hover:bg-black cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Log Out
            </button>
          )}
        </div>
      </div>

      {/* Announcements Banner */}
      {notifications.length > 0 && (
        <div className="bg-[#12372A]/6 border border-[#12372A]/15 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#12372A]">
            <Bell className="w-4 h-4 shrink-0" />
            <span>Platform Announcements</span>
          </div>
          <div className="space-y-1.5">
            {notifications.slice(0, 3).map((note) => (
              <div key={note.id} className="text-xs text-[#141715]">
                <span className="font-semibold">{note.title}:</span>{' '}
                <span className="text-[#575C58]">{note.message}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Low-stock & Expiring Soon Strip */}
      {(lowStockListings.length > 0 || expiringSoonListings.length > 0) && (
        <div className="bg-amber-50 border border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center gap-2 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
          <div className="space-y-0.5">
            {lowStockListings.length > 0 && (
              <div>
                <strong>Low stock alert:</strong>{' '}
                {lowStockListings.map((l) => `${l.title} (${l.quantityLeft} left)`).join(', ')}
              </div>
            )}
            {expiringSoonListings.length > 0 && (
              <div>
                <strong>Expiring within 1 hour:</strong>{' '}
                {expiringSoonListings.map((l) => l.title).join(', ')}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6 KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {[
          { label: 'Total Listings', value: String(listings.length) },
          { label: 'Active Listings', value: String(activeListingsCount) },
          { label: 'Total Orders', value: String(liveOrders.length) },
          { label: 'Pending Orders', value: String(pendingOrdersCount) },
          { label: 'Completed Orders', value: String(completedOrdersCount) },
          {
            label: 'Your Share (85%)',
            value: formatINR(restaurantShare),
            sub: `Gross ${formatINR(grossSales)} · Fee ${formatINR(totalCommission)}`,
            accent: true,
          },
        ].map((metric) => (
          <div key={metric.label} className="bg-white border border-black/10 p-4">
            <div className="text-[11px] text-[#575C58] mb-1">{metric.label}</div>
            <div
              className={`font-mono-num text-xl font-bold ${
                metric.accent ? 'text-[#166534]' : 'text-[#141715]'
              }`}
            >
              {metric.value}
            </div>
            {'sub' in metric && metric.sub && (
              <div className="text-[10px] text-[#575C58] mt-1 font-mono-num truncate">
                {metric.sub}
              </div>
            )}
          </div>
        ))}
      </div>

      {statusMessage && (
        <div className="p-3.5 text-sm text-[#166534] bg-[#DCFCE7] border border-[#BBF7D0] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}
      {errorMessage && (
        <div className="p-3.5 text-sm text-[#991B1B] bg-[#FEE2E2] border border-[#FECACA]">
          {errorMessage}
        </div>
      )}

      {/* Register kitchen if none */}
      {!myRestaurant ? (
        <form onSubmit={handleRegister} className="bg-white border border-black/10 p-6 md:p-8 max-w-2xl space-y-4">
          <h2 className="text-xl font-bold">Register Your Kitchen (Free)</h2>
          <p className="text-sm text-[#575C58]">
            Submit your FSSAI license number. Our admin team reviews and approves kitchens before surplus deals appear to diners.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1 text-xs font-semibold text-[#141715]">
              <span>Restaurant Name *</span>
              <input
                required
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="e.g. SS Biryani"
                className="w-full px-3 py-2.5 text-sm font-normal border border-black/15 bg-[#F8F7F4]"
              />
            </label>
            <label className="block space-y-1 text-xs font-semibold text-[#141715]">
              <span>Owner Name *</span>
              <input
                required
                value={regOwnerName}
                onChange={(e) => setRegOwnerName(e.target.value)}
                placeholder="Full name of owner/manager"
                className="w-full px-3 py-2.5 text-sm font-normal border border-black/15 bg-[#F8F7F4]"
              />
            </label>
            <label className="block space-y-1 text-xs font-semibold text-[#141715]">
              <span>Contact Phone *</span>
              <input
                required
                type="tel"
                value={regContactPhone}
                onChange={(e) => setRegContactPhone(e.target.value)}
                placeholder="e.g. 9876543210"
                className="w-full px-3 py-2.5 text-sm font-normal border border-black/15 bg-[#F8F7F4] font-mono-num"
              />
            </label>
            <label className="block space-y-1 text-xs font-semibold text-[#141715]">
              <span>Cuisine / Category *</span>
              <input
                required
                value={regCuisine}
                onChange={(e) => setRegCuisine(e.target.value)}
                placeholder="e.g. Restaurant, Bakery, Café"
                className="w-full px-3 py-2.5 text-sm font-normal border border-black/15 bg-[#F8F7F4]"
              />
            </label>
            <label className="block space-y-1 text-xs font-semibold text-[#141715]">
              <span>Neighborhood Area *</span>
              <select
                value={regArea}
                onChange={(e) => setRegArea(e.target.value)}
                className="w-full px-3 py-2.5 text-sm font-normal border border-black/15 bg-[#F8F7F4]"
              >
                {AREAS.filter((a) => a !== 'All Areas').map((area) => (
                  <option key={area} value={area}>
                    {area}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-semibold text-[#141715]">
              <span>FSSAI License Number (10–14 digits) *</span>
              <input
                required
                value={regFssai}
                onChange={(e) => setRegFssai(e.target.value)}
                placeholder="e.g. 12423001001234"
                className="w-full px-3 py-2.5 text-sm font-normal border border-black/15 bg-[#F8F7F4] font-mono-num"
              />
            </label>
          </div>
          <label className="block space-y-1 text-xs font-semibold text-[#141715]">
            <span>Full Pickup Street Address *</span>
            <input
              required
              value={regAddress}
              onChange={(e) => setRegAddress(e.target.value)}
              placeholder="Door no, street, landmark, city"
              className="w-full px-3 py-2.5 text-sm font-normal border border-black/15 bg-[#F8F7F4]"
            />
          </label>
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#141715]">
              Restaurant Logo (Optional)
            </label>
            <div className="flex items-center gap-3 p-3 border border-dashed border-black/25 bg-[#F8F7F4]">
              {regLogoUrl ? (
                <div className="w-12 h-12 shrink-0 overflow-hidden border border-black/10 bg-white">
                  <FoodImage src={regLogoUrl} alt="Logo preview" className="w-full h-full object-cover" />
                </div>
              ) : (
                <div className="w-12 h-12 shrink-0 bg-black/5 flex items-center justify-center text-[10px] text-[#575C58]">
                  Logo
                </div>
              )}
              <div className="flex-1 min-w-0 space-y-1">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/*"
                  onChange={(e) => void handleLogoUpload(e)}
                  className="sr-only"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingLogo}
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#12372A] text-white text-xs font-semibold hover:bg-[#1E523F] disabled:opacity-50 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingLogo ? 'Uploading...' : regLogoUrl ? 'Change Logo' : 'Upload Logo'}
                  </button>
                  {regLogoUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setRegLogoUrl('');
                        setRegLogoName(null);
                      }}
                      className="text-xs text-[#991B1B] hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-[#575C58] truncate">
                  {regLogoName || 'JPG, PNG, or WebP square logo'}
                </p>
              </div>
            </div>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-3 bg-[#12372A] text-white text-sm font-semibold hover:bg-[#1E523F] disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Submitting...' : 'Submit for Admin Approval'}
          </button>
        </form>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Add/Edit Food Listing Form */}
          <form
            onSubmit={handleSaveListing}
            className="lg:col-span-5 bg-white border border-black/10 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">
                {editingId ? 'Edit Meal Listing' : 'Add Surplus Food'}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={resetListingForm}
                  className="text-xs text-[#575C58] underline cursor-pointer"
                >
                  Cancel edit
                </button>
              )}
            </div>

            {!isApproved && (
              <div className="p-3 text-xs bg-amber-50 border border-amber-200 text-amber-800">
                Your kitchen status is <strong className="capitalize">{myRestaurant.status}</strong>. Publishing unlocks once an admin approves your FSSAI license.
              </div>
            )}

            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Food title (e.g. Evening Biryani Rescue Box)"
              className="w-full px-3 py-2 text-sm border border-black/15 bg-[#F8F7F4]"
            />
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description of what's inside"
              rows={2}
              className="w-full px-3 py-2 text-sm border border-black/15 bg-[#F8F7F4]"
            />

            <div className="grid grid-cols-2 gap-3">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ListingCategory)}
                className="px-3 py-2 text-sm border border-black/15 bg-[#F8F7F4]"
              >
                {['Meals', 'Bakery', 'South Indian', 'Pizza', 'Tandoor', 'Desserts', 'Combos'].map(
                  (c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  )
                )}
              </select>
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value as FoodListing['diet'])}
                className="px-3 py-2 text-sm border border-black/15 bg-[#F8F7F4]"
              >
                <option value="veg">Veg</option>
                <option value="non-veg">Non-Veg</option>
                <option value="vegan">Vegan</option>
              </select>
            </div>

            {/* Food Photo Upload (Device / Camera) + Presets / URL */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[#141715]">
                  Food Photo *
                </label>
                {uploadedFileName && (
                  <button
                    type="button"
                    onClick={() => {
                      setUploadedFileName(null);
                      setPhotoUrl(PHOTO_PRESETS[0].url);
                      setThemeBg(PHOTO_PRESETS[0].bg);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#991B1B] hover:underline cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    Remove
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3 p-3 border border-dashed border-black/25 bg-[#F8F7F4]">
                <div
                  className="w-16 h-16 shrink-0 overflow-hidden bg-black/5 border border-black/10"
                  style={{ backgroundColor: themeBg }}
                >
                  <FoodImage
                    src={photoUrl}
                    alt={title || 'Food preview'}
                    fallbackBg={themeBg}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/*"
                    onChange={(e) => void handlePhotoUpload(e)}
                    className="sr-only"
                    id="food-photo-upload"
                  />
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#12372A] text-white text-xs font-semibold hover:bg-[#1E523F] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingPhoto ? 'Uploading...' : uploadedFileName ? 'Change Photo' : 'Upload Food Photo'}
                  </button>
                  <p className="text-[11px] text-[#575C58] truncate">
                    {uploadedFileName
                      ? `Uploaded: ${uploadedFileName}`
                      : 'JPG, PNG, or WebP from phone camera or computer'}
                  </p>
                </div>
              </div>

              <div className="text-[11px] text-[#575C58]">Or pick a quick preset / paste HTTPS URL:</div>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {PHOTO_PRESETS.map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => {
                      setUploadedFileName(null);
                      setPhotoUrl(preset.url);
                      setThemeBg(preset.bg);
                    }}
                    className={`w-9 h-9 rounded-full overflow-hidden shrink-0 cursor-pointer ${
                      photoUrl === preset.url ? 'ring-2 ring-[#12372A] ring-offset-2' : 'opacity-70'
                    }`}
                    title={preset.label}
                  >
                    <FoodImage src={preset.url} alt={preset.label} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
              {!isUploadedDataPhoto(photoUrl) && (
                <input
                  value={photoUrl}
                  onChange={(e) => {
                    setUploadedFileName(null);
                    setPhotoUrl(e.target.value);
                  }}
                  placeholder="https://... photo URL (optional)"
                  className="w-full px-3 py-1.5 text-xs border border-black/15 bg-[#F8F7F4]"
                />
              )}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="text-[11px] text-[#575C58] block mb-1">Original ₹</label>
                <input
                  required
                  type="number"
                  min={1}
                  value={originalPrice}
                  onChange={(e) => setOriginalPrice(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm border border-black/15 bg-[#F8F7F4] font-mono-num"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#575C58] block mb-1">Discount ₹</label>
                <input
                  required
                  type="number"
                  min={0}
                  value={discountPrice}
                  onChange={(e) => setDiscountPrice(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm border border-black/15 bg-[#F8F7F4] font-mono-num"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#575C58] block mb-1">Qty left</label>
                <input
                  required
                  type="number"
                  min={0}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm border border-black/15 bg-[#F8F7F4] font-mono-num"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleSuggestDiscount}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#12372A] hover:underline cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Suggest discount price (rule-based estimate)
            </button>
            {smartHint && (
              <p className="text-[11px] text-[#12372A] bg-[#12372A]/8 p-2.5 leading-relaxed">
                {smartHint}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="text-[11px] text-[#575C58] block mb-1">Pickup start</label>
                <input
                  value={pickupStart}
                  onChange={(e) => setPickupStart(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-black/15 bg-[#F8F7F4]"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#575C58] block mb-1">Pickup end</label>
                <input
                  value={pickupEnd}
                  onChange={(e) => setPickupEnd(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-black/15 bg-[#F8F7F4]"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#575C58] block mb-1">Prepared time</label>
                <input
                  value={preparedAt}
                  onChange={(e) => setPreparedAt(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-black/15 bg-[#F8F7F4]"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#575C58] block mb-1">Best before (hrs)</label>
                <input
                  type="number"
                  min={1}
                  max={24}
                  value={bestBeforeHours}
                  onChange={(e) => setBestBeforeHours(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-black/15 bg-[#F8F7F4] font-mono-num"
                />
              </div>
            </div>

            <div>
              <div className="text-[11px] text-[#575C58] mb-1.5">Allergens</div>
              <div className="flex flex-wrap gap-1.5">
                {ALLERGENS_LIST.map((item) => {
                  const active = allergens.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() =>
                        setAllergens((prev) =>
                          active ? prev.filter((a) => a !== item) : [...prev, item]
                        )
                      }
                      className={`px-2.5 py-1 text-[11px] border cursor-pointer ${
                        active
                          ? 'bg-[#12372A] text-white border-[#12372A]'
                          : 'bg-white text-[#575C58] border-black/15'
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#141715] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={safeConfirmed}
                onChange={(e) => setSafeConfirmed(e.target.checked)}
                className="mt-0.5 accent-[#12372A]"
              />
              <span className="leading-relaxed">
                <ShieldCheck className="w-3.5 h-3.5 inline mr-1 text-[#166534]" />
                I confirm this food is freshly stored, hygienic, and safe to consume during the pickup window.
              </span>
            </label>

            <button
              type="submit"
              disabled={!isApproved || submitting}
              className="w-full py-3 bg-[#12372A] text-white text-sm font-semibold hover:bg-[#1E523F] disabled:opacity-45 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{editingId ? 'Save Changes' : 'Publish Surplus Meal'}</span>
            </button>
          </form>

          {/* Right Column: Live Incoming Orders + Active Listings */}
          <div className="lg:col-span-7 space-y-8">
            <div className="bg-white border border-black/10 p-6">
              <h2 className="text-lg font-bold mb-4">Incoming Orders (Realtime)</h2>
              {liveOrders.length === 0 ? (
                <p className="text-sm text-[#575C58] py-4">
                  No incoming orders yet. New rescues appear here automatically.
                </p>
              ) : (
                <div className="space-y-3">
                  {liveOrders.map((order) => (
                    <div
                      key={order.id}
                      className="p-4 border border-black/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="text-sm space-y-0.5">
                        <div className="font-semibold flex flex-wrap items-center gap-2">
                          <span>
                            {order.listingTitle} × {order.quantity}
                          </span>
                          <span
                            className={`text-[10px] font-bold uppercase px-1.5 py-0.5 border ${
                              order.status === 'collected'
                                ? 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]'
                                : order.status === 'cancelled'
                                ? 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]'
                                : order.status === 'ready'
                                ? 'bg-[#12372A] text-white border-[#12372A]'
                                : order.status === 'confirmed'
                                ? 'bg-blue-50 text-blue-800 border-blue-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {order.status}
                          </span>
                        </div>
                        <div className="text-xs text-[#575C58]">
                          {order.customerName || 'Customer'} · {order.pickupWindow} ·{' '}
                          <span className="font-mono-num font-semibold text-[#141715]">
                            {formatINR(order.totalAmount)}
                          </span>{' '}
                          (Share {formatINR(order.restaurantShare)})
                          {order.couponCode ? ` · Coupon ${order.couponCode}` : ''}
                        </div>
                      </div>

                      {order.status === 'pending' ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={orderBusyId === order.id}
                            onClick={() =>
                              void handleOrderStatusChange(
                                order.id,
                                'confirmed',
                                'Order accepted and confirmed.'
                              )
                            }
                            className="px-3 py-2 text-xs font-semibold bg-[#12372A] text-white hover:bg-[#1E523F] disabled:opacity-50 cursor-pointer"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={orderBusyId === order.id}
                            onClick={() =>
                              void handleOrderStatusChange(
                                order.id,
                                'cancelled',
                                'Order rejected and marked cancelled.'
                              )
                            }
                            className="px-3 py-2 text-xs font-semibold border border-[#FECACA] text-[#991B1B] hover:bg-[#FEE2E2] disabled:opacity-50 cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      ) : order.status === 'confirmed' ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={orderBusyId === order.id}
                            onClick={() =>
                              void handleOrderStatusChange(
                                order.id,
                                'ready',
                                'Order marked Ready for Pickup.'
                              )
                            }
                            className="px-3 py-2 text-xs font-semibold bg-[#12372A] text-white hover:bg-[#1E523F] disabled:opacity-50 cursor-pointer"
                          >
                            Mark Ready
                          </button>
                          <button
                            type="button"
                            disabled={orderBusyId === order.id}
                            onClick={() =>
                              void handleOrderStatusChange(
                                order.id,
                                'cancelled',
                                'Order cancelled.'
                              )
                            }
                            className="px-3 py-2 text-xs font-semibold border border-[#FECACA] text-[#991B1B] hover:bg-[#FEE2E2] disabled:opacity-50 cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      ) : order.status === 'ready' && !order.pickupCodeUsed ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="text"
                            maxLength={4}
                            value={codeInputs[order.id] || ''}
                            onChange={(e) =>
                              setCodeInputs((prev) => ({
                                ...prev,
                                [order.id]: e.target.value.replace(/\D/g, ''),
                              }))
                            }
                            placeholder="4-digit code"
                            className="w-28 px-2.5 py-2 text-xs border border-black/20 font-mono-num text-center tracking-widest bg-[#F8F7F4]"
                          />
                          <button
                            type="button"
                            disabled={orderBusyId === order.id}
                            onClick={() => void handleVerifyPickup(order.id)}
                            className="px-3.5 py-2 text-xs font-semibold bg-[#12372A] text-white hover:bg-[#1E523F] disabled:opacity-50 cursor-pointer"
                          >
                            Verify
                          </button>
                        </div>
                      ) : (
                        <span
                          className={`text-xs font-semibold capitalize shrink-0 ${
                            order.status === 'collected' ? 'text-[#166534]' : 'text-[#991B1B]'
                          }`}
                        >
                          {order.status === 'collected' ? 'Collected (code used)' : order.status}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-black/10 p-6">
              <h2 className="text-lg font-bold mb-4">Your Food Listings</h2>
              {listings.length === 0 ? (
                <p className="text-sm text-[#575C58]">No meals listed yet.</p>
              ) : (
                <div className="divide-y divide-black/8">
                  {listings.map((item) => {
                    const expired = isListingExpired(item);
                    const pct = calculateDiscountPct(item.originalPrice, item.discountPrice);
                    return (
                      <div key={item.id} className="py-3.5 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-12 h-12 shrink-0 overflow-hidden bg-black/5">
                            <FoodImage src={item.photoUrl} alt={item.title} className="w-full h-full object-cover" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold truncate">{item.title}</div>
                            <div className="text-xs text-[#575C58] font-mono-num">
                              {formatINR(item.discountPrice)} ({pct}% off) · {item.quantityLeft} left ·{' '}
                              <span
                                className={`capitalize font-semibold ${
                                  expired || item.status !== 'active' ? 'text-[#991B1B]' : 'text-[#166534]'
                                }`}
                              >
                                {expired ? 'expired' : item.status.replace('_', ' ')}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {!expired && item.status !== 'removed' && (
                            <button
                              type="button"
                              onClick={() => void handleToggleSoldOut(item)}
                              className={`px-2.5 py-1 text-[11px] font-semibold border cursor-pointer whitespace-nowrap ${
                                item.status === 'active' && item.quantityLeft > 0
                                  ? 'border-amber-300 text-amber-800 hover:bg-amber-50'
                                  : 'border-[#BBF7D0] text-[#166534] hover:bg-[#DCFCE7]'
                              }`}
                            >
                              {item.status === 'active' && item.quantityLeft > 0
                                ? 'Sold Out'
                                : 'Reactivate'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleEdit(item)}
                            aria-label={`Edit ${item.title}`}
                            className="p-2 text-[#575C58] hover:text-[#12372A] cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteListingDoc(item.id);
                              await onRefresh();
                            }}
                            aria-label={`Delete ${item.title}`}
                            className="p-2 text-[#575C58] hover:text-[#991B1B] cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
