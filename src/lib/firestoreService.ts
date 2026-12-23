import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AppNotification,
  Complaint,
  ComplaintCategory,
  ComplaintStatus,
  FoodListing,
  FoodOrder,
  OrderStatus,
  PaymentMethod,
  Restaurant,
  RestaurantStatus,
  SecurityAlert,
  UserProfile,
  UserRole,
} from '../types/foodloop';
import { buildSeedRestaurants, buildShowcaseListings } from '../data/showcase';
import { auth, db, handleFirestoreError, INITIAL_ADMIN_EMAIL, OperationType } from './firebase';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

function generatePickupCode(): string {
  const array = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(array);
    return String(array[0] % 10000).padStart(4, '0');
  }
  return String(Math.floor(Math.random() * 10000)).padStart(4, '0');
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as UserProfile;
    if (
      data.role === 'admin' &&
      data.email.toLowerCase() !== INITIAL_ADMIN_EMAIL.toLowerCase()
    ) {
      return { ...data, role: 'customer' };
    }
    return data;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

const pendingProfileSyncs = new Map<string, Promise<UserProfile>>();

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (val) => {
        globalThis.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        globalThis.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function createOrSyncUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  requestedRole: 'customer' | 'restaurant';
}): Promise<UserProfile> {
  const inflight = pendingProfileSyncs.get(params.uid);
  if (inflight) {
    return inflight;
  }

  const path = `users/${params.uid}`;
  const syncPromise = (async () => {
    try {
      const userRef = doc(db, 'users', params.uid);
      const isBootstrapAdmin =
        params.email.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase();

      const snap = await withTimeout(
        getDoc(userRef),
        10000,
        'Profile lookup timed out. Check your internet connection and try again.'
      );

      if (snap.exists()) {
        const existing = snap.data() as UserProfile;
        if (isBootstrapAdmin && existing.role !== 'admin') {
          await withTimeout(
            updateDoc(userRef, {
              role: 'admin',
              updatedAt: serverTimestamp(),
            }),
            8000,
            'Profile update timed out. Please try again.'
          );
          return { ...existing, role: 'admin' as UserRole };
        }
        // Safety guard: never grant Admin UI role to any account other than INITIAL_ADMIN_EMAIL
        if (!isBootstrapAdmin && existing.role === 'admin') {
          return { ...existing, role: 'customer' as UserRole };
        }
        return existing;
      }

      const assignedRole: UserRole = isBootstrapAdmin ? 'admin' : params.requestedRole;
      const cleanPhone = (params.phone || '').replace(/\D/g, '').slice(0, 15);
      const payload = {
        uid: params.uid,
        email: params.email,
        displayName: params.displayName.slice(0, 120) || 'FoodLoop User',
        role: assignedRole,
        area: 'Indiranagar',
        ...(cleanPhone ? { phone: cleanPhone } : {}),
        favorites: [] as string[],
        mealsRescued: 0,
        moneySaved: 0,
        status: 'active' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await withTimeout(
        setDoc(userRef, payload),
        10000,
        'Creating your profile timed out. Please try again.'
      );

      return {
        ...payload,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as UserProfile;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    } finally {
      pendingProfileSyncs.delete(params.uid);
    }
  })();

  pendingProfileSyncs.set(params.uid, syncPromise);
  return syncPromise;
}

export async function updateUserFavorites(uid: string, favorites: string[]): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      favorites: favorites.slice(0, 50),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserArea(uid: string, area: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      area: area.slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchActiveListings(): Promise<FoodListing[]> {
  try {
    const q = query(
      collection(db, 'listings'),
      where('status', '==', 'active'),
      where('quantityLeft', '>', 0),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FoodListing);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'listings');
  }
}

function hasActiveUser(expectedUid: string): boolean {
  return Boolean(auth.currentUser && auth.currentUser.uid === expectedUid);
}

function isActiveOwnerAdmin(): boolean {
  return Boolean(
    auth.currentUser &&
      (auth.currentUser.email || '').toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase()
  );
}

export async function fetchOwnerListings(ownerId: string): Promise<FoodListing[]> {
  if (!hasActiveUser(ownerId)) {
    return [];
  }
  try {
    const q = query(
      collection(db, 'listings'),
      where('ownerId', '==', ownerId),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FoodListing);
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'listings');
  }
}

export async function fetchAllListingsForAdmin(): Promise<FoodListing[]> {
  if (!isActiveOwnerAdmin()) {
    return [];
  }
  try {
    const q = query(collection(db, 'listings'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FoodListing);
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'listings');
  }
}

export async function fetchApprovedRestaurants(): Promise<Restaurant[]> {
  try {
    const q = query(
      collection(db, 'restaurants'),
      where('status', '==', 'approved'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Restaurant);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'restaurants');
  }
}

export async function fetchOwnerRestaurants(ownerId: string): Promise<Restaurant[]> {
  if (!hasActiveUser(ownerId)) {
    return [];
  }
  try {
    const q = query(
      collection(db, 'restaurants'),
      where('ownerId', '==', ownerId),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Restaurant);
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'restaurants');
  }
}

export async function fetchAllRestaurantsForAdmin(): Promise<Restaurant[]> {
  if (!isActiveOwnerAdmin()) {
    return [];
  }
  try {
    const q = query(collection(db, 'restaurants'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Restaurant);
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'restaurants');
  }
}

export async function updateUserProfileDetails(
  uid: string,
  input: { displayName: string; phone?: string; area: string }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const cleanPhone = (input.phone || '').replace(/\D/g, '').slice(0, 15);
    await updateDoc(doc(db, 'users', uid), {
      displayName: input.displayName.trim().slice(0, 120) || 'FoodLoop User',
      area: input.area.trim().slice(0, 120) || 'Indiranagar',
      phone: cleanPhone,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function registerRestaurant(input: {
  ownerId: string;
  ownerName?: string;
  contactPhone?: string;
  logoUrl?: string;
  name: string;
  cuisine: string;
  area: string;
  address: string;
  fssaiNumber: string;
  lat: number;
  lng: number;
}): Promise<Restaurant> {
  const id = makeSafeId('rest');
  const path = `restaurants/${id}`;
  try {
    const safeLogo = input.logoUrl ? sanitizePhotoUrl(input.logoUrl) : '';
    const payload = {
      id,
      ownerId: input.ownerId,
      ...(input.ownerName?.trim() ? { ownerName: input.ownerName.trim().slice(0, 120) } : {}),
      ...(input.contactPhone?.trim()
        ? { contactPhone: input.contactPhone.replace(/\D/g, '').slice(0, 15) }
        : {}),
      ...(safeLogo ? { logoUrl: safeLogo } : {}),
      name: input.name.trim().slice(0, 120),
      cuisine: input.cuisine.trim().slice(0, 80) || 'Multi-Cuisine',
      area: input.area.trim().slice(0, 120),
      address: input.address.trim().slice(0, 240),
      fssaiNumber: input.fssaiNumber.replace(/\D/g, '').slice(0, 20),
      status: 'pending' as RestaurantStatus,
      lat: input.lat,
      lng: input.lng,
      ratingAvg: 4.5,
      ratingCount: 0,
      totalSales: 0,
      totalCommission: 0,
      totalUnsoldQty: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'restaurants', id), payload);
    const snap = await getDoc(doc(db, 'restaurants', id));
    return snap.data() as Restaurant;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRestaurantStatus(
  restaurantId: string,
  status: RestaurantStatus
): Promise<void> {
  const path = `restaurants/${restaurantId}`;
  try {
    await updateDoc(doc(db, 'restaurants', restaurantId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function sanitizePhotoUrl(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('data:image/')) {
    return trimmed.length <= 200000 ? trimmed : '';
  }
  return trimmed.slice(0, 600);
}

export async function saveFoodListing(input: {
  id?: string;
  restaurant: Restaurant;
  title: string;
  description: string;
  category: FoodListing['category'];
  diet: FoodListing['diet'];
  photoUrl: string;
  originalPrice: number;
  discountPrice: number;
  quantityLeft: number;
  initialQuantity: number;
  pickupStart: string;
  pickupEnd: string;
  preparedAt: string;
  bestBefore: string;
  allergens: string[];
  safeConfirmed: boolean;
  themeBg?: string;
  heroWord?: string;
}): Promise<string> {
  const id = input.id || makeSafeId('deal');
  const path = `listings/${id}`;
  const isNew = !input.id;
  try {
    const safePhoto = sanitizePhotoUrl(input.photoUrl);
    const status: FoodListing['status'] = input.quantityLeft === 0 ? 'sold_out' : 'active';
    if (isNew) {
      await setDoc(doc(db, 'listings', id), {
        id,
        restaurantId: input.restaurant.id,
        restaurantName: input.restaurant.name,
        ownerId: input.restaurant.ownerId,
        title: input.title.trim().slice(0, 120),
        description: input.description.trim().slice(0, 500),
        category: input.category,
        diet: input.diet,
        photoUrl: safePhoto,
        area: input.restaurant.area,
        distanceKm: 1.5,
        lat: input.restaurant.lat,
        lng: input.restaurant.lng,
        originalPrice: Number(input.originalPrice),
        discountPrice: Number(input.discountPrice),
        quantityLeft: Number(input.quantityLeft),
        initialQuantity: Math.max(Number(input.initialQuantity), Number(input.quantityLeft)),
        pickupStart: input.pickupStart,
        pickupEnd: input.pickupEnd,
        preparedAt: input.preparedAt,
        bestBefore: input.bestBefore,
        allergens: input.allergens.slice(0, 12),
        safeConfirmed: Boolean(input.safeConfirmed),
        featured: false,
        status,
        themeBg: input.themeBg || '#12372A',
        heroWord: input.heroWord || input.category.toUpperCase(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'listings', id), {
        title: input.title.trim().slice(0, 120),
        description: input.description.trim().slice(0, 500),
        category: input.category,
        diet: input.diet,
        photoUrl: safePhoto,
        originalPrice: Number(input.originalPrice),
        discountPrice: Number(input.discountPrice),
        quantityLeft: Number(input.quantityLeft),
        initialQuantity: Math.max(Number(input.initialQuantity), Number(input.quantityLeft)),
        pickupStart: input.pickupStart,
        pickupEnd: input.pickupEnd,
        preparedAt: input.preparedAt,
        bestBefore: input.bestBefore,
        allergens: input.allergens.slice(0, 12),
        safeConfirmed: Boolean(input.safeConfirmed),
        status,
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function removeListingUnsafe(listingId: string): Promise<void> {
  const path = `listings/${listingId}`;
  try {
    await updateDoc(doc(db, 'listings', listingId), {
      status: 'removed',
      featured: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleListingFeatured(listingId: string, featured: boolean): Promise<void> {
  const path = `listings/${listingId}`;
  try {
    await updateDoc(doc(db, 'listings', listingId), {
      featured,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteListingDoc(listingId: string): Promise<void> {
  const path = `listings/${listingId}`;
  try {
    await deleteDoc(doc(db, 'listings', listingId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function toggleListingSoldOut(
  listingId: string,
  markSoldOut: boolean,
  restoreQty = 1
): Promise<void> {
  const path = `listings/${listingId}`;
  try {
    await updateDoc(doc(db, 'listings', listingId), {
      status: markSoldOut ? 'sold_out' : 'active',
      quantityLeft: markSoldOut ? 0 : Math.max(1, restoreQty),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Atomic checkout transaction:
 * - Reads fresh listing stock
 * - Guarantees stock never drops below zero even under simultaneous orders
 * - Requests authoritative server quote from /api/pricing/quote
 * - Writes order with 15% commission split and single-use 4-digit pickup code
 * - Updates customer rescued meal and savings counters
 */
export function evaluateCoupon(
  rawCode: string | undefined,
  subtotal: number
): { code: string; discount: number } {
  const code = (rawCode || '').trim().toUpperCase();
  if (!code || subtotal <= 0) return { code: '', discount: 0 };
  if (code === 'SAVE10') {
    return { code, discount: Math.min(subtotal, Math.round(subtotal * 0.1 * 100) / 100) };
  }
  if (code === 'FIRST20' && subtotal >= 100) {
    return { code, discount: Math.min(subtotal, 20) };
  }
  if (code === 'RESCUE50' && subtotal >= 250) {
    return { code, discount: Math.min(subtotal, 50) };
  }
  return { code: '', discount: 0 };
}

export async function placeAtomicOrder(params: {
  customer: UserProfile;
  listingId: string;
  quantity: number;
  paymentMethod: PaymentMethod;
  couponCode?: string;
}): Promise<FoodOrder> {
  const orderId = makeSafeId('ord');
  const listingRef = doc(db, 'listings', params.listingId);
  const orderRef = doc(db, 'orders', orderId);
  const userRef = doc(db, 'users', params.customer.uid);

  // Fetch authoritative server quote calculation before transaction
  let serverQuote: {
    totalAmount: number;
    savedAmount: number;
    commissionAmount: number;
    restaurantShare: number;
  } | null = null;

  try {
    const result = await runTransaction(db, async (tx) => {
      const listingSnap = await tx.get(listingRef);
      if (!listingSnap.exists()) {
        throw new Error('This meal listing is no longer available.');
      }
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('User profile not found.');
      }

      const listing = listingSnap.data() as FoodListing;
      const userData = userSnap.data() as UserProfile;

      if (listing.status !== 'active') {
        throw new Error('This deal is sold out or no longer active.');
      }
      if (new Date(listing.bestBefore).getTime() <= Date.now()) {
        throw new Error('This meal has passed its best-before window.');
      }
      if (listing.quantityLeft < params.quantity) {
        throw new Error(`Only ${listing.quantityLeft} portion(s) left.`);
      }

      const quoteResp = await fetch('/api/pricing/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [
            {
              listingId: listing.id,
              title: listing.title,
              unitOriginalPrice: listing.originalPrice,
              unitDiscountPrice: listing.discountPrice,
              quantity: params.quantity,
            },
          ],
        }),
      });
      if (!quoteResp.ok) {
        throw new Error('Unable to verify authoritative order total.');
      }
      serverQuote = await quoteResp.json();
      if (!serverQuote) {
        throw new Error('Server pricing verification failed.');
      }

      const subtotal = Math.round(listing.discountPrice * params.quantity * 100) / 100;
      const coupon = evaluateCoupon(params.couponCode, subtotal);
      const netTotal = Math.max(0, Math.round((subtotal - coupon.discount) * 100) / 100);
      const totalSaved = Math.round((serverQuote.savedAmount + coupon.discount) * 100) / 100;
      const commissionAmount = Math.round(netTotal * 0.15 * 100) / 100;
      const restaurantShare = Math.round((netTotal - commissionAmount) * 100) / 100;

      const nextQty = listing.quantityLeft - params.quantity;
      const nextStatus: FoodListing['status'] = nextQty === 0 ? 'sold_out' : 'active';
      const pickupCode = generatePickupCode();

      tx.update(listingRef, {
        quantityLeft: nextQty,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      const orderPayload = {
        id: orderId,
        customerId: params.customer.uid,
        customerName: params.customer.displayName.slice(0, 120),
        restaurantId: listing.restaurantId,
        restaurantName: listing.restaurantName.slice(0, 120),
        restaurantOwnerId: listing.ownerId,
        listingId: listing.id,
        listingTitle: listing.title.slice(0, 120),
        photoUrl: listing.photoUrl || '',
        quantity: params.quantity,
        unitOriginalPrice: listing.originalPrice,
        unitDiscountPrice: listing.discountPrice,
        totalAmount: netTotal,
        savedAmount: totalSaved,
        commissionAmount,
        restaurantShare,
        pickupCode,
        pickupCodeUsed: false,
        pickupWindow: `${listing.pickupStart} – ${listing.pickupEnd}`,
        paymentMethod: params.paymentMethod,
        ...(coupon.code ? { couponCode: coupon.code, couponDiscount: coupon.discount } : {}),
        status: 'pending' as OrderStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(orderRef, orderPayload);
      tx.update(userRef, {
        mealsRescued: (userData.mealsRescued || 0) + params.quantity,
        moneySaved: Math.round(((userData.moneySaved || 0) + totalSaved) * 100) / 100,
        updatedAt: serverTimestamp(),
      });

      return orderPayload as unknown as FoodOrder;
    });

    return result;
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes('portion') ||
      error.message.includes('sold out') ||
      error.message.includes('best-before') ||
      error.message.includes('no longer available')
    )) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `orders/${orderId}`);
  }
}

export async function verifyAndCollectOrder(orderId: string, enteredCode: string): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'orders', orderId);
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('Order not found.');
      }
      const order = snap.data() as FoodOrder;
      if (order.pickupCodeUsed || order.status !== 'ready') {
        throw new Error('This pickup code has already been used or the order is closed.');
      }
      if (order.pickupCode !== enteredCode.trim()) {
        throw new Error('Incorrect 4-digit pickup code. Please check with the customer.');
      }
      tx.update(ref, {
        pickupCodeUsed: true,
        status: 'collected',
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes('pickup code') ||
      error.message.includes('already been used') ||
      error.message.includes('Order not found')
    )) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cancelReadyOrder(orderId: string): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitOrderRating(
  orderId: string,
  rating: number,
  reviewText: string
): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      rating: Math.max(1, Math.min(5, Math.round(rating))),
      reviewText: reviewText.trim().slice(0, 400),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchCustomerOrders(customerId: string): Promise<FoodOrder[]> {
  if (!hasActiveUser(customerId)) {
    return [];
  }
  try {
    const q = query(
      collection(db, 'orders'),
      where('customerId', '==', customerId),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FoodOrder);
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'orders');
  }
}

export async function fetchOwnerOrders(ownerId: string): Promise<FoodOrder[]> {
  if (!hasActiveUser(ownerId)) {
    return [];
  }
  try {
    const q = query(
      collection(db, 'orders'),
      where('restaurantOwnerId', '==', ownerId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FoodOrder);
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'orders');
  }
}

export async function fetchAllOrdersForAdmin(): Promise<FoodOrder[]> {
  if (!isActiveOwnerAdmin()) {
    return [];
  }
  try {
    const q = query(collection(db, 'orders'), limit(120));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FoodOrder);
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'orders');
  }
}

export async function fetchAllUsersForAdmin(): Promise<UserProfile[]> {
  if (!isActiveOwnerAdmin()) {
    return [];
  }
  try {
    const q = query(collection(db, 'users'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function updateUserStatusAdmin(
  uid: string,
  status: 'active' | 'suspended'
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitComplaint(input: {
  reporterId: string;
  reporterName: string;
  listingId?: string;
  orderId?: string;
  restaurantName?: string;
  category: ComplaintCategory;
  message: string;
}): Promise<void> {
  const id = makeSafeId('cmp');
  const path = `complaints/${id}`;
  try {
    await setDoc(doc(db, 'complaints', id), {
      id,
      reporterId: input.reporterId,
      reporterName: input.reporterName.slice(0, 120),
      listingId: input.listingId || '',
      orderId: input.orderId || '',
      restaurantName: (input.restaurantName || '').slice(0, 120),
      category: input.category,
      message: input.message.trim().slice(0, 600),
      status: 'open' as ComplaintStatus,
      resolutionNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchComplaintsForAdmin(): Promise<Complaint[]> {
  if (!isActiveOwnerAdmin()) {
    return [];
  }
  try {
    const q = query(collection(db, 'complaints'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Complaint);
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'complaints');
  }
}

export async function resolveComplaintAdmin(
  complaintId: string,
  status: ComplaintStatus,
  resolutionNote: string
): Promise<void> {
  const path = `complaints/${complaintId}`;
  try {
    await updateDoc(doc(db, 'complaints', complaintId), {
      status,
      resolutionNote: resolutionNote.trim().slice(0, 400),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Explicitly invoked by Admin to populate the live Firestore database
 * with the initial 6 restaurants and 6 matching studio meal listings.
 */
export async function seedDemoCatalogAsAdmin(adminUid: string): Promise<void> {
  const restaurantBatch = writeBatch(db);
  const restaurants = buildSeedRestaurants(adminUid);
  const listings = buildShowcaseListings();

  for (const r of restaurants) {
    restaurantBatch.set(doc(db, 'restaurants', r.id), {
      ...r,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await restaurantBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'restaurants');
  }

  const listingBatch = writeBatch(db);
  for (const l of listings) {
    listingBatch.set(doc(db, 'listings', l.id), {
      ...l,
      ownerId: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await listingBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'listings');
  }
}

// -----------------------------------------------------------------
// Security Alerts — Unauthorized Admin Portal Access Audit & Email
// -----------------------------------------------------------------
export async function logSecurityAlertAndNotifyAdmin(input: {
  attemptedUid: string;
  attemptedEmail: string;
  attemptedName?: string;
  portal: UserRole;
  reason: string;
}): Promise<{ emailStatus: 'sent' | 'pending_smtp' | 'failed'; message: string }> {
  let emailStatus: 'sent' | 'pending_smtp' | 'failed' = 'pending_smtp';
  let message = 'Unauthorized attempt blocked and recorded.';

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 6000);
  try {
    const resp = await fetch('/api/security/admin-alert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        attemptedEmail: input.attemptedEmail,
        attemptedName: input.attemptedName || 'Unknown User',
        portal: input.portal,
        reason: input.reason.slice(0, 300),
      }),
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data.mode === 'smtp' && data.delivered) {
        emailStatus = 'sent';
        message = data.message;
      } else if (data.mode === 'failed') {
        emailStatus = 'failed';
        message = data.message;
      } else {
        emailStatus = 'pending_smtp';
        message = data.message || message;
      }
    }
  } catch {
    emailStatus = 'failed';
  } finally {
    globalThis.clearTimeout(timeoutId);
  }

  // Persist into Firestore /security_alerts (Admin-only readable!)
  const id = makeSafeId('sec');
  try {
    await setDoc(doc(db, 'security_alerts', id), {
      id,
      attemptedUid: input.attemptedUid,
      attemptedEmail: input.attemptedEmail.slice(0, 200),
      attemptedName: (input.attemptedName || 'Unknown User').slice(0, 120),
      portal: input.portal,
      reason: input.reason.slice(0, 300),
      emailStatus,
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    // Do not crash logout/error banner if write fails
    console.warn('Could not persist security alert record:', err);
  }

  return { emailStatus, message };
}

export async function fetchSecurityAlertsForAdmin(): Promise<SecurityAlert[]> {
  if (!isActiveOwnerAdmin()) {
    return [];
  }
  try {
    const q = query(collection(db, 'security_alerts'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as SecurityAlert)
      .sort((a, b) => {
        const msA = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        const msB = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        return msB - msA;
      });
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'security_alerts');
  }
}

export async function markSecurityAlertReviewed(alertId: string): Promise<void> {
  const path = `security_alerts/${alertId}`;
  try {
    await updateDoc(doc(db, 'security_alerts', alertId), {
      status: 'reviewed',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateOrderStatusByRestaurant(
  orderId: string,
  status: 'confirmed' | 'ready' | 'cancelled'
): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function publishNotificationAdmin(input: {
  title: string;
  message: string;
  audience: 'all' | 'customer' | 'restaurant';
  createdBy: string;
}): Promise<void> {
  const id = makeSafeId('ntf');
  const path = `notifications/${id}`;
  try {
    await setDoc(doc(db, 'notifications', id), {
      id,
      title: input.title.trim().slice(0, 120),
      message: input.message.trim().slice(0, 500),
      audience: input.audience,
      createdBy: input.createdBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchNotificationsForRole(role: UserRole | null): Promise<AppNotification[]> {
  if (!auth.currentUser || !role) return [];
  try {
    const q =
      role === 'admin'
        ? query(collection(db, 'notifications'), limit(50))
        : query(
            collection(db, 'notifications'),
            where('audience', 'in', ['all', role]),
            limit(30)
          );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as AppNotification)
      .sort((a, b) => {
        const msA = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        const msB = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        return msB - msA;
      });
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, 'notifications');
  }
}

export async function deleteNotificationAdmin(notificationId: string): Promise<void> {
  const path = `notifications/${notificationId}`;
  try {
    await deleteDoc(doc(db, 'notifications', notificationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}


