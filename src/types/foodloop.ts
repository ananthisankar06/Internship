export type UserRole = 'customer' | 'restaurant' | 'admin';
export type RestaurantStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type DietType = 'veg' | 'non-veg' | 'vegan';
export type ListingCategory =
  | 'Meals'
  | 'Bakery'
  | 'South Indian'
  | 'Pizza'
  | 'Tandoor'
  | 'Desserts'
  | 'Combos';
export type ListingStatus = 'active' | 'sold_out' | 'expired' | 'removed';
export type OrderStatus = 'pending' | 'confirmed' | 'ready' | 'collected' | 'cancelled';
export type PaymentMethod = 'demo_upi' | 'demo_card' | 'demo_pay_at_pickup';
export type ComplaintCategory = 'Safety' | 'Quality' | 'Pickup' | 'Quantity' | 'Other';
export type ComplaintStatus = 'open' | 'resolved' | 'dismissed';

export type AppView =
  | 'home'
  | 'deals'
  | 'portals'
  | 'orders'
  | 'favorites'
  | 'restaurant'
  | 'admin'
  | 'analytics'
  | 'sql';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  area?: string;
  phone?: string;
  favorites?: string[];
  mealsRescued: number;
  moneySaved: number;
  status: 'active' | 'suspended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Restaurant {
  id: string;
  ownerId: string;
  ownerName?: string;
  contactPhone?: string;
  logoUrl?: string;
  name: string;
  cuisine?: string;
  area: string;
  address: string;
  fssaiNumber: string;
  status: RestaurantStatus;
  lat: number;
  lng: number;
  ratingAvg?: number;
  ratingCount?: number;
  totalSales?: number;
  totalCommission?: number;
  totalUnsoldQty?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FoodListing {
  id: string;
  restaurantId: string;
  restaurantName: string;
  ownerId: string;
  title: string;
  description?: string;
  category: ListingCategory;
  diet: DietType;
  photoUrl?: string;
  area?: string;
  distanceKm?: number;
  lat?: number;
  lng?: number;
  originalPrice: number;
  discountPrice: number;
  quantityLeft: number;
  initialQuantity: number;
  pickupStart: string;
  pickupEnd: string;
  preparedAt?: string;
  bestBefore: string;
  allergens?: string[];
  safeConfirmed: boolean;
  featured?: boolean;
  status: ListingStatus;
  themeBg?: string;
  heroWord?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FoodOrder {
  id: string;
  customerId: string;
  customerName?: string;
  restaurantId: string;
  restaurantName?: string;
  restaurantOwnerId: string;
  listingId: string;
  listingTitle: string;
  photoUrl?: string;
  quantity: number;
  unitOriginalPrice: number;
  unitDiscountPrice: number;
  totalAmount: number;
  savedAmount: number;
  commissionAmount: number;
  restaurantShare: number;
  pickupCode: string;
  pickupCodeUsed: boolean;
  pickupWindow: string;
  paymentMethod: PaymentMethod;
  couponCode?: string;
  couponDiscount?: number;
  status: OrderStatus;
  rating?: number;
  reviewText?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Complaint {
  id: string;
  reporterId: string;
  reporterName?: string;
  listingId?: string;
  orderId?: string;
  restaurantName?: string;
  category: ComplaintCategory;
  message: string;
  status: ComplaintStatus;
  resolutionNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SecurityAlert {
  id: string;
  attemptedUid: string;
  attemptedEmail: string;
  attemptedName?: string;
  portal: UserRole;
  reason: string;
  emailStatus: 'sent' | 'pending_smtp' | 'failed';
  status: 'open' | 'reviewed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  audience: 'all' | 'customer' | 'restaurant';
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CartItem {
  listing: FoodListing;
  quantity: number;
}

export interface SmartEstimate {
  recommendedDiscountPct: number;
  suggestedPrice: number;
  demandLevel: 'High' | 'Moderate' | 'Low';
  demandScore: number;
  rationale: string;
}

export interface HeroScene {
  id: string;
  title: string;
  subtitle: string;
  heroWord: string;
  themeBg: string;
  accentHex: string;
  chipColor: string;
  category: ListingCategory;
  diet: DietType;
  restaurantName: string;
  area: string;
  originalPrice: number;
  discountPrice: number;
  pickupWindow: string;
  quantityLeft: number;
  imageUrl: string;
  ingredients: string[];
}
