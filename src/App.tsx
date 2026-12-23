import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  BarChart3,
  Clock,
  Heart,
  LocateFixed,
  MapPin,
  Search,
  ShieldCheck,
  ShoppingBag,
  Store,
  UtensilsCrossed,
} from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { HeroSceneSlider } from './components/HeroSceneSlider';
import { MarqueeStrip } from './components/MarqueeStrip';
import { FoodImage } from './components/FoodImage';
import { FoodDetailsModal } from './components/FoodDetailsModal';
import { CartDrawer } from './components/CartDrawer';
import { AuthModal } from './components/AuthModal';
import { ProfileModal } from './components/ProfileModal';
import { CustomerOrdersView } from './components/CustomerOrdersView';
import { RestaurantPortal } from './components/RestaurantPortal';
import { AdminPortal } from './components/AdminPortal';
import { PortalsPage } from './components/PortalsPage';
import { AnalyticsDashboard } from './components/AnalyticsDashboard';
import { SqlGuideView } from './components/SqlGuideView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AREAS, buildShowcaseListings, CATEGORIES, HERO_SCENES } from './data/showcase';
import {
  AppNotification,
  AppView,
  CartItem,
  Complaint,
  ComplaintCategory,
  FoodListing,
  FoodOrder,
  HeroScene,
  PaymentMethod,
  Restaurant,
  SecurityAlert,
  UserProfile,
  UserRole,
} from './types/foodloop';
import {
  cancelReadyOrder,
  fetchActiveListings,
  fetchAllListingsForAdmin,
  fetchAllOrdersForAdmin,
  fetchAllRestaurantsForAdmin,
  fetchAllUsersForAdmin,
  fetchComplaintsForAdmin,
  fetchCustomerOrders,
  fetchNotificationsForRole,
  fetchOwnerListings,
  fetchOwnerOrders,
  fetchOwnerRestaurants,
  fetchSecurityAlertsForAdmin,
  logSecurityAlertAndNotifyAdmin,
  placeAtomicOrder,
  submitComplaint,
  submitOrderRating,
  updateUserArea,
  updateUserFavorites,
} from './lib/firestoreService';
import { auth, INITIAL_ADMIN_EMAIL } from './lib/firebase';
import {
  calculateDiscountPct,
  formatINR,
  isListingExpired,
  rankRecommendations,
} from './lib/smartRules';

gsap.registerPlugin(ScrollTrigger);

function FoodLoopApp() {
  const { user, profile, authReady, logout, refreshProfile } = useAuth();

  const [activeView, setActiveView] = useState<AppView>('home');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [authPortal, setAuthPortal] = useState<UserRole>('customer');
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedListing, setSelectedListing] = useState<FoodListing | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Storefront data
  const [dbListings, setDbListings] = useState<FoodListing[]>([]);
  const [loadingDeals, setLoadingDeals] = useState(true);
  const [dealsError, setDealsError] = useState<string | null>(null);

  // Customer filters & location
  const [selectedArea, setSelectedArea] = useState('All Areas');
  const [locationNote, setLocationNote] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [dietFilter, setDietFilter] = useState<'all' | 'veg' | 'non-veg' | 'vegan'>('all');
  const [maxPrice, setMaxPrice] = useState<number>(600);
  const [maxDistance, setMaxDistance] = useState<number>(10);
  const [sortBy, setSortBy] = useState<'latest' | 'price_asc' | 'discount_desc'>('latest');
  const [cart, setCart] = useState<CartItem[]>([]);

  // Role-specific records
  const [customerOrders, setCustomerOrders] = useState<FoodOrder[]>([]);
  const [ownerRestaurants, setOwnerRestaurants] = useState<Restaurant[]>([]);
  const [ownerListings, setOwnerListings] = useState<FoodListing[]>([]);
  const [ownerOrders, setOwnerOrders] = useState<FoodOrder[]>([]);
  const [adminRestaurants, setAdminRestaurants] = useState<Restaurant[]>([]);
  const [adminListings, setAdminListings] = useState<FoodListing[]>([]);
  const [adminOrders, setAdminOrders] = useState<FoodOrder[]>([]);
  const [adminUsers, setAdminUsers] = useState<UserProfile[]>([]);
  const [adminComplaints, setAdminComplaints] = useState<Complaint[]>([]);
  const [adminSecurityAlerts, setAdminSecurityAlerts] = useState<SecurityAlert[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const dealsRef = useRef<HTMLDivElement>(null);
  const showcaseRef = useRef<HTMLDivElement>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3000);
  }, []);

  // Load public active listings from Firestore
  const loadPublicDeals = useCallback(async () => {
    setLoadingDeals(true);
    setDealsError(null);
    try {
      const live = await fetchActiveListings();
      setDbListings(live);
    } catch {
      setDealsError('Showing curated deals while reconnecting to live listings.');
    } finally {
      setLoadingDeals(false);
    }
  }, []);

  const isOwnerAdmin = Boolean(
    profile &&
      profile.role === 'admin' &&
      profile.email.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase()
  );

  // Load strictly role-scoped data from Firestore
  const loadRoleData = useCallback(async () => {
    const activeUid = profile?.uid;
    if (!activeUid || !profile || !user || !auth.currentUser || auth.currentUser.uid !== activeUid) {
      setCustomerOrders([]);
      setOwnerRestaurants([]);
      setOwnerListings([]);
      setOwnerOrders([]);
      setAdminRestaurants([]);
      setAdminListings([]);
      setAdminOrders([]);
      setAdminUsers([]);
      setAdminComplaints([]);
      setAdminSecurityAlerts([]);
      setNotifications([]);
      return;
    }

    try {
      const notes = await fetchNotificationsForRole(isOwnerAdmin ? 'admin' : profile.role);
      if (auth.currentUser?.uid !== activeUid) return;
      setNotifications(notes);

      // Customer Portal data — NEVER fetched for Restaurant accounts
      if (profile.role === 'customer' || isOwnerAdmin) {
        const cOrders = await fetchCustomerOrders(activeUid);
        if (auth.currentUser?.uid !== activeUid) return;
        setCustomerOrders(cOrders);
      } else {
        setCustomerOrders([]);
      }

      // Restaurant Portal data — NEVER fetched for Customer accounts
      if (profile.role === 'restaurant' || isOwnerAdmin) {
        const [rList, lList, oList] = await Promise.all([
          fetchOwnerRestaurants(activeUid),
          fetchOwnerListings(activeUid),
          fetchOwnerOrders(activeUid),
        ]);
        if (auth.currentUser?.uid !== activeUid) return;
        setOwnerRestaurants(rList);
        setOwnerListings(lList);
        setOwnerOrders(oList);
      } else {
        setOwnerRestaurants([]);
        setOwnerListings([]);
        setOwnerOrders([]);
      }

      // Admin Portal data — strictly verified owner email ONLY
      if (isOwnerAdmin) {
        const [allR, allL, allO, allU, allC, allAlerts] = await Promise.all([
          fetchAllRestaurantsForAdmin(),
          fetchAllListingsForAdmin(),
          fetchAllOrdersForAdmin(),
          fetchAllUsersForAdmin(),
          fetchComplaintsForAdmin(),
          fetchSecurityAlertsForAdmin(),
        ]);
        if (auth.currentUser?.uid !== activeUid) return;
        setAdminRestaurants(allR);
        setAdminListings(allL);
        setAdminOrders(allO);
        setAdminUsers(allU);
        setAdminComplaints(allC);
        setAdminSecurityAlerts(allAlerts);
      } else {
        setAdminRestaurants([]);
        setAdminListings([]);
        setAdminOrders([]);
        setAdminUsers([]);
        setAdminComplaints([]);
        setAdminSecurityAlerts([]);
      }
    } catch (err) {
      if (!auth.currentUser) return;
      console.error('Role data refresh issue:', err);
    }
  }, [isOwnerAdmin, profile, user]);

  useEffect(() => {
    void loadPublicDeals();
  }, [loadPublicDeals]);

  useEffect(() => {
    if (authReady) {
      void loadRoleData();
      if (profile?.area) {
        setSelectedArea(profile.area);
      }
    }
  }, [authReady, loadRoleData, profile?.area]);

  // Subtle staggered reveal when entering Live Deals page
  useEffect(() => {
    if (activeView !== 'deals') return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const ctx = gsap.context(() => {
      gsap.from('.scroll-reveal', {
        y: 22,
        opacity: 0,
        duration: 0.5,
        stagger: 0.08,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });
    }, showcaseRef);

    return () => ctx.revert();
  }, [activeView]);

  // Merge live DB listings (or showcase preview when DB is freshly empty)
  const effectiveListings = useMemo(() => {
    const source = dbListings.length > 0 ? dbListings : buildShowcaseListings();
    return source.filter((item) => item.status === 'active' && item.quantityLeft > 0 && !isListingExpired(item));
  }, [dbListings]);

  const isUsingShowcasePreview = dbListings.length === 0;

  const filteredListings = useMemo(() => {
    const filtered = effectiveListings.filter((item) => {
      if (selectedArea !== 'All Areas' && item.area && item.area !== selectedArea) return false;
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
      if (dietFilter !== 'all' && item.diet !== dietFilter) return false;
      if (item.discountPrice > maxPrice) return false;
      if ((item.distanceKm ?? 2) > maxDistance) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${item.title} ${item.restaurantName} ${item.category} ${item.area || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'price_asc') {
      return [...filtered].sort((a, b) => a.discountPrice - b.discountPrice);
    }
    if (sortBy === 'discount_desc') {
      return [...filtered].sort(
        (a, b) =>
          calculateDiscountPct(b.originalPrice, b.discountPrice) -
          calculateDiscountPct(a.originalPrice, a.discountPrice)
      );
    }
    return [...filtered].sort((a, b) => {
      const featDiff = (b.featured ? 1 : 0) - (a.featured ? 1 : 0);
      if (featDiff !== 0) return featDiff;
      const msA = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
      const msB = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
      return msB - msA;
    });
  }, [effectiveListings, selectedArea, categoryFilter, dietFilter, maxPrice, maxDistance, searchQuery, sortBy]);

  const recommendations = useMemo(
    () => rankRecommendations(effectiveListings, selectedArea, customerOrders).slice(0, 3),
    [effectiveListings, selectedArea, customerOrders]
  );

  const favoriteIds = useMemo(() => new Set(profile?.favorites || []), [profile?.favorites]);
  const favoriteListings = useMemo(
    () => effectiveListings.filter((item) => favoriteIds.has(item.id)),
    [effectiveListings, favoriteIds]
  );

  const handleRequestLocation = () => {
    if (!navigator.geolocation) {
      setLocationNote('Geolocation unavailable. Pick an area manually.');
      return;
    }
    setLocationNote('Requesting location permission...');
    navigator.geolocation.getCurrentPosition(
      () => {
        setSelectedArea('Indiranagar');
        setLocationNote('Location granted · showing nearby rescues.');
      },
      () => {
        setLocationNote('Permission skipped · choose your area manually.');
      }
    );
  };

  const handleAreaChange = async (area: string) => {
    setSelectedArea(area);
    if (profile) {
      try {
        await updateUserArea(profile.uid, area);
      } catch {
        // Non-blocking preference save
      }
    }
  };

  const handleToggleFavorite = async (listingId: string) => {
    if (!profile) {
      setAuthModalOpen(true);
      return;
    }
    const next = favoriteIds.has(listingId)
      ? (profile.favorites || []).filter((id) => id !== listingId)
      : [...(profile.favorites || []), listingId];
    try {
      await updateUserFavorites(profile.uid, next);
      await refreshProfile();
      showToast(favoriteIds.has(listingId) ? 'Removed from favorites.' : 'Saved to favorites.');
    } catch {
      showToast('Could not update favorites right now.');
    }
  };

  const handleAddToCart = (listing: FoodListing, quantity: number) => {
    if (profile?.role === 'restaurant') {
      showToast('Restaurant accounts cannot place Customer orders. Sign out to use Customer Portal.');
      return;
    }
    setCart((prev) => {
      const existing = prev.find((i) => i.listing.id === listing.id);
      if (existing) {
        return prev.map((i) =>
          i.listing.id === listing.id
            ? { ...i, quantity: Math.min(listing.quantityLeft, i.quantity + quantity) }
            : i
        );
      }
      return [...prev, { listing, quantity: Math.min(listing.quantityLeft, quantity) }];
    });
    showToast(`Added ${listing.title} to your bag.`);
    setCartOpen(true);
  };

  const handleOrderScene = (scene: HeroScene) => {
    const matched = effectiveListings.find(
      (l) => l.photoUrl === scene.imageUrl || l.title === scene.title
    );
    if (matched) {
      setSelectedListing(matched);
      return;
    }
    const fallback = buildShowcaseListings().find((l) => l.photoUrl === scene.imageUrl);
    if (fallback) setSelectedListing(fallback);
  };

  const handleCheckout = async (
    paymentMethod: PaymentMethod,
    couponCode?: string
  ): Promise<FoodOrder[]> => {
    if (!profile) throw new Error('Please sign in first.');
    if (profile.role === 'restaurant') {
      throw new Error('Restaurant accounts cannot read or write in the Customer Portal.');
    }
    if (isUsingShowcasePreview) {
      throw new Error(
        'Sign in as Admin and click "Seed 6 Live Kitchens" in the Admin panel to place live Firestore orders.'
      );
    }

    const created: FoodOrder[] = [];
    for (let i = 0; i < cart.length; i += 1) {
      const item = cart[i];
      const order = await placeAtomicOrder({
        customer: profile,
        listingId: item.listing.id,
        quantity: item.quantity,
        paymentMethod,
        couponCode: i === 0 ? couponCode : undefined,
      });
      created.push(order);
    }
    setCart([]);
    await Promise.all([loadPublicDeals(), loadRoleData(), refreshProfile()]);
    return created;
  };

  const handleFileComplaint = async (input: {
    listingId: string;
    restaurantName: string;
    category: ComplaintCategory;
    message: string;
  }) => {
    if (!profile) {
      setAuthModalOpen(true);
      return;
    }
    await submitComplaint({
      reporterId: profile.uid,
      reporterName: profile.displayName,
      listingId: input.listingId,
      restaurantName: input.restaurantName,
      category: input.category,
      message: input.message,
    });
    showToast('Safety complaint submitted for admin review.');
  };

  const handleNavigate = (view: AppView) => {
    if (view === 'orders' || view === 'favorites') {
      if (!profile) {
        setAuthPortal('customer');
        setAuthModalOpen(true);
        return;
      }
      if (profile.role === 'restaurant') {
        showToast('Restaurant accounts use the Restaurant Portal. Sign out to switch to Customer.');
        return;
      }
    }
    if (view === 'restaurant') {
      if (!profile) {
        setAuthPortal('restaurant');
        setAuthModalOpen(true);
        return;
      }
      if (profile.role === 'customer') {
        showToast('Customers can only use the Customer portal. Sign out to switch to a Restaurant account.');
        return;
      }
    }
    if (view === 'admin') {
      if (!profile) {
        setAuthPortal('admin');
        setAuthModalOpen(true);
        return;
      }
      if (!isOwnerAdmin) {
        void logSecurityAlertAndNotifyAdmin({
          attemptedUid: profile.uid,
          attemptedEmail: profile.email,
          attemptedName: profile.displayName,
          portal: 'admin',
          reason: `Signed-in ${profile.role} attempted to open Admin Portal directly.`,
        });
        showToast('Unauthorized Admin access blocked and logged for the administrator.');
        return;
      }
    }
    // Common Dashboard ('analytics') is intentionally open to ALL visitors and roles!
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#141715] flex flex-col">
      <Navbar
        activeView={activeView}
        onNavigate={handleNavigate}
        profile={profile}
        cartCount={cartCount}
        onOpenCart={() => setCartOpen(true)}
        onOpenAuth={() => handleNavigate('portals')}
        onLogout={() => {
          void logout();
          setActiveView('home');
        }}
        isHeroOverlay={activeView === 'home'}
      />

      <main className="flex-1 pb-16 md:pb-0">
        {activeView === 'home' && (
          <>
            <HeroSceneSlider
              scenes={HERO_SCENES}
              onOrderScene={handleOrderScene}
              onExploreDeals={() => handleNavigate('deals')}
              onOpenPortals={() => handleNavigate('portals')}
            />

            <MarqueeStrip
              items={[
                'Save Food, Save Money, Reduce Waste',
                'Up to 70% off fresh meals before closing',
                'FSSAI-verified kitchens only',
                'Single-use 4-digit pickup code',
                'Transparent 15% platform commission',
              ]}
            />
          </>
        )}

        {activeView === 'deals' && (
            <div ref={showcaseRef} className="max-w-7xl mx-auto px-5 md:px-10 lg:px-12 pt-24 pb-16 space-y-16 portal-enter">
              {/* Smart Recommendations Strip (Rule-based Estimate) */}
              <section className="scroll-reveal">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-6">
                  <div>
                    <h2 className="text-2xl md:text-3xl font-bold tracking-tight">
                      Picked for Tonight
                    </h2>
                    <p className="text-xs md:text-sm text-[#575C58] mt-1">
                      Rule-based recommendations from location, pickup urgency, and past orders (estimate).
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[#575C58]">
                    <MapPin className="w-3.5 h-3.5 text-[#12372A]" />
                    <select
                      value={selectedArea}
                      onChange={(e) => void handleAreaChange(e.target.value)}
                      className="bg-transparent font-semibold text-[#141715] cursor-pointer focus:outline-none"
                      aria-label="Select neighborhood area"
                    >
                      {AREAS.map((area) => (
                        <option key={area} value={area}>
                          {area}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleRequestLocation}
                      className="inline-flex items-center gap-1 text-[#12372A] hover:underline cursor-pointer ml-2"
                    >
                      <LocateFixed className="w-3.5 h-3.5" />
                      Locate
                    </button>
                  </div>
                </div>
                {locationNote && (
                  <p className="text-xs text-[#166534] mb-4">{locationNote}</p>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {recommendations.map(({ listing, reason }) => (
                    <button
                      key={`rec-${listing.id}`}
                      type="button"
                      onClick={() => setSelectedListing(listing)}
                      className="group text-left bg-white border border-black/10 p-4 flex items-center gap-4 hover:shadow-md transition-all cursor-pointer"
                    >
                      <div className="w-20 h-20 rounded-full overflow-hidden shrink-0 bg-black/5">
                        <FoodImage
                          src={listing.photoUrl}
                          alt={listing.title}
                          fallbackBg={listing.themeBg}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-semibold text-[#166534] mb-0.5">
                          {reason}
                        </div>
                        <div className="text-sm font-bold truncate">{listing.title}</div>
                        <div className="text-xs text-[#575C58] mb-1 truncate">
                          {listing.restaurantName}
                        </div>
                        <div className="flex items-baseline gap-2 font-mono-num">
                          <span className="text-sm font-bold text-[#12372A]">
                            {formatINR(listing.discountPrice)}
                          </span>
                          <span className="text-xs text-[#575C58] line-through">
                            {formatINR(listing.originalPrice)}
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              {/* Live Deals Search, Filters & Grid */}
              <section ref={dealsRef} id="live-deals" className="scroll-reveal space-y-6">
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-black/10">
                  <div>
                    <h2 className="text-2xl md:text-3xl font-bold tracking-tight">
                      Live Rescue Deals
                    </h2>
                    <p className="text-sm text-[#575C58] mt-1">
                      {isUsingShowcasePreview
                        ? 'Previewing 6 curated kitchens. Sign in as Admin to seed live inventory.'
                        : `${filteredListings.length} active surplus meals available right now.`}
                    </p>
                  </div>

                  {/* Search Input */}
                  <div className="relative w-full lg:w-80">
                    <Search className="w-4 h-4 text-[#575C58] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search biryani, bakery, pizza..."
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-black/15 focus:border-[#12372A] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Interactive Filter Controls */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategoryFilter(cat)}
                        className={`px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          categoryFilter === cat
                            ? 'bg-[#12372A] text-white'
                            : 'bg-white border border-black/10 text-[#575C58] hover:text-[#141715]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs shrink-0">
                    <select
                      value={dietFilter}
                      onChange={(e) => setDietFilter(e.target.value as typeof dietFilter)}
                      className="px-3 py-2 bg-white border border-black/15"
                      aria-label="Filter by diet"
                    >
                      <option value="all">All diets</option>
                      <option value="veg">Veg only</option>
                      <option value="non-veg">Non-Veg</option>
                      <option value="vegan">Vegan</option>
                    </select>
                    <select
                      value={maxPrice}
                      onChange={(e) => setMaxPrice(Number(e.target.value))}
                      className="px-3 py-2 bg-white border border-black/15 font-mono-num"
                      aria-label="Maximum price"
                    >
                      <option value={150}>Under ₹150</option>
                      <option value={250}>Under ₹250</option>
                      <option value={400}>Under ₹400</option>
                      <option value={600}>Any price</option>
                    </select>
                    <select
                      value={maxDistance}
                      onChange={(e) => setMaxDistance(Number(e.target.value))}
                      className="px-3 py-2 bg-white border border-black/15 font-mono-num"
                      aria-label="Maximum distance"
                    >
                      <option value={2}>Within 2 km</option>
                      <option value={5}>Within 5 km</option>
                      <option value={10}>Within 10 km</option>
                    </select>
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                      className="px-3 py-2 bg-white border border-black/15"
                      aria-label="Sort listings"
                    >
                      <option value="latest">Sort: Featured & Latest</option>
                      <option value="price_asc">Price: Low to High</option>
                      <option value="discount_desc">Highest Discount</option>
                    </select>
                  </div>
                </div>

                {dealsError && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2">
                    {dealsError}
                  </p>
                )}

                {loadingDeals ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="h-96 bg-black/5 animate-pulse" />
                    ))}
                  </div>
                ) : filteredListings.length === 0 ? (
                  <div className="bg-white border border-black/10 p-12 text-center">
                    <p className="text-sm text-[#575C58] mb-3">
                      No live deals match your current filters.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setCategoryFilter('All');
                        setDietFilter('all');
                        setMaxPrice(600);
                        setMaxDistance(10);
                        setSelectedArea('All Areas');
                        setSearchQuery('');
                      }}
                      className="px-4 py-2 bg-[#12372A] text-white text-xs font-semibold cursor-pointer"
                    >
                      Reset Filters
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {filteredListings.map((item) => {
                      const pct = calculateDiscountPct(item.originalPrice, item.discountPrice);
                      const isFav = favoriteIds.has(item.id);
                      return (
                        <article
                          key={item.id}
                          className="bg-white border border-black/10 flex flex-col group hover:shadow-lg transition-all duration-200"
                        >
                          <div
                            onClick={() => setSelectedListing(item)}
                            className="relative aspect-[4/3] overflow-hidden cursor-pointer flex items-center justify-center p-5"
                            style={{ backgroundColor: item.themeBg || '#12372A' }}
                          >
                            <div className="w-44 h-44 rounded-full overflow-hidden shadow-xl ring-2 ring-white/20">
                              <FoodImage
                                src={item.photoUrl}
                                alt={item.title}
                                fallbackBg={item.themeBg}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleToggleFavorite(item.id);
                              }}
                              aria-label={isFav ? 'Remove from favorites' : 'Save favorite'}
                              className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/90 text-[#141715] flex items-center justify-center cursor-pointer hover:bg-white"
                            >
                              <Heart
                                className="w-4 h-4"
                                fill={isFav ? '#B91C1C' : 'none'}
                                stroke={isFav ? '#B91C1C' : 'currentColor'}
                              />
                            </button>
                            {item.featured && (
                              <span className="absolute top-3 left-3 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide bg-[#E9B949] text-[#141715]">
                                Today&apos;s Special
                              </span>
                            )}
                            <span className="absolute bottom-3 left-3 text-[11px] font-semibold text-white/95">
                              {pct}% off · {item.quantityLeft} left
                            </span>
                          </div>

                          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                            <div>
                              <div className="text-xs text-[#575C58] mb-1">
                                {item.restaurantName} · {item.area || 'Local'} ·{' '}
                                <span className="capitalize">
                                  {item.diet === 'non-veg' ? 'Non-Veg' : item.diet}
                                </span>
                              </div>
                              <h3
                                onClick={() => setSelectedListing(item)}
                                className="text-base font-bold leading-snug cursor-pointer hover:text-[#12372A] transition-colors"
                              >
                                {item.title}
                              </h3>
                              <div className="flex items-center gap-1.5 text-xs text-[#575C58] mt-1.5">
                                <Clock className="w-3.5 h-3.5" />
                                <span>
                                  {item.pickupStart} – {item.pickupEnd}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center justify-between pt-3 border-t border-black/8">
                              <div className="flex items-baseline gap-2 font-mono-num">
                                <span className="text-lg font-bold text-[#12372A]">
                                  {formatINR(item.discountPrice)}
                                </span>
                                <span className="text-xs text-[#575C58] line-through">
                                  {formatINR(item.originalPrice)}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleAddToCart(item, 1)}
                                className="px-4 py-2 bg-[#12372A] text-white text-xs font-semibold hover:bg-[#1E523F] transition-colors cursor-pointer whitespace-nowrap"
                              >
                                Reserve
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Sliding Combo Banners */}
              <section className="scroll-reveal grid grid-cols-1 md:grid-cols-2 gap-6">
                <div
                  onClick={() => {
                    setCategoryFilter('Bakery');
                    dealsRef.current?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="bg-[#3E2723] text-white p-8 flex items-center justify-between gap-4 cursor-pointer group overflow-hidden"
                >
                  <div>
                    <div className="text-xs text-[#F5CBA7] font-semibold mb-1">
                      Evening Bakery Combo
                    </div>
                    <h3 className="font-display text-3xl md:text-4xl font-bold uppercase tracking-tight mb-2">
                      4 Pastries · ₹179
                    </h3>
                    <p className="text-xs text-white/80">
                      Flaky croissants, sourdough boule & danish before 10 PM.
                    </p>
                  </div>
                  <div className="w-24 h-24 rounded-full overflow-hidden shrink-0 ring-2 ring-white/20 group-hover:rotate-12 transition-transform duration-500">
                    <FoodImage
                      src="/src/assets/images/hero_artisan_sourdough_1797997539808.jpg"
                      alt="Bakery rescue combo"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>

                <div
                  onClick={() => {
                    setCategoryFilter('Meals');
                    dealsRef.current?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="bg-[#12372A] text-white p-8 flex items-center justify-between gap-4 cursor-pointer group overflow-hidden"
                >
                  <div>
                    <div className="text-xs text-[#E9B949] font-semibold mb-1">
                      Dinner Rescue Duo
                    </div>
                    <h3 className="font-display text-3xl md:text-4xl font-bold uppercase tracking-tight mb-2">
                      Save up to 60%
                    </h3>
                    <p className="text-xs text-white/80">
                      Freshly cooked biryani, dosa & tandoor bowls rescued nightly.
                    </p>
                  </div>
                  <div className="w-24 h-24 rounded-full overflow-hidden shrink-0 ring-2 ring-white/20 group-hover:-rotate-12 transition-transform duration-500">
                    <FoodImage
                      src="/src/assets/images/hero_biryani_bowl_1797997538850.jpg"
                      alt="Dinner rescue combo"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </section>

              {/* Trust Strip */}
              <section className="scroll-reveal grid grid-cols-1 md:grid-cols-3 gap-6 pt-6 border-t border-black/10 text-sm">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-[#12372A] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold mb-1">FSSAI-checked kitchens</div>
                    <p className="text-xs text-[#575C58] leading-relaxed">
                      Every restaurant awaits admin verification before any meal appears to diners.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Clock className="w-5 h-5 text-[#12372A] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold mb-1">Single-use 4-digit pickup code</div>
                    <p className="text-xs text-[#575C58] leading-relaxed">
                      Each code works strictly once at collection, preventing duplicate pickups.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <ShoppingBag className="w-5 h-5 text-[#12372A] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold mb-1">Zero-oversell stock locks</div>
                    <p className="text-xs text-[#575C58] leading-relaxed">
                      Atomic transactions verify stock and server-side INR totals on every order.
                    </p>
                  </div>
                </div>
              </section>
            </div>
        )}

        {activeView === 'portals' && (
          <PortalsPage
            profile={profile}
            isOwnerAdmin={isOwnerAdmin}
            onBackHome={() => handleNavigate('home')}
            onOpenDashboard={() => handleNavigate('analytics')}
            onOpenPortalAuth={(portal) => {
              setAuthPortal(portal);
              setAuthModalOpen(true);
            }}
            onEnterPortal={(portal) => {
              if (portal === 'restaurant') handleNavigate('restaurant');
              else if (portal === 'admin') handleNavigate('admin');
              else handleNavigate('orders');
            }}
            onSwitchAccountForPortal={(portal) => {
              void logout();
              setAuthPortal(portal);
              setAuthModalOpen(true);
            }}
            onLogout={() => {
              void logout();
              setActiveView('home');
              showToast('Logged out successfully.');
            }}
          />
        )}

        {activeView === 'orders' && profile && profile.role !== 'restaurant' && (
          <CustomerOrdersView
            orders={customerOrders}
            notifications={notifications}
            mealsRescued={profile.mealsRescued}
            moneySaved={profile.moneySaved}
            loading={false}
            displayName={profile.displayName}
            favoritesCount={favoriteListings.length}
            onCancelOrder={async (orderId) => {
              await cancelReadyOrder(orderId);
              await loadRoleData();
              showToast('Order cancelled.');
            }}
            onRateOrder={async (orderId, rating, reviewText) => {
              await submitOrderRating(orderId, rating, reviewText);
              await loadRoleData();
              showToast('Thanks for rating your rescue!');
            }}
            onSubmitSupport={async (input) => {
              await submitComplaint({
                reporterId: profile.uid,
                reporterName: profile.displayName,
                restaurantName: input.restaurantName,
                category: input.category,
                message: input.message,
              });
              showToast('Support ticket submitted for admin review.');
            }}
            onBrowseDeals={() => handleNavigate('deals')}
            onOpenFavorites={() => handleNavigate('favorites')}
            onOpenDashboard={() => handleNavigate('analytics')}
            onOpenPortals={() => handleNavigate('portals')}
            onOpenProfile={() => setProfileModalOpen(true)}
            onLogout={() => {
              void logout();
              setActiveView('home');
              showToast('Logged out successfully.');
            }}
          />
        )}

        {activeView === 'favorites' && profile?.role !== 'restaurant' && (
          <section className="max-w-6xl mx-auto px-5 md:px-10 pt-24 pb-20">
            <h1 className="text-3xl font-bold tracking-tight mb-2">Saved Favorites</h1>
            <p className="text-sm text-[#575C58] mb-8">
              Quickly grab surplus drops from your favorite kitchens.
            </p>
            {favoriteListings.length === 0 ? (
              <div className="bg-white border border-black/10 p-12 text-center">
                <p className="text-sm text-[#575C58] mb-4">No favorites saved yet.</p>
                <button
                  type="button"
                  onClick={() => handleNavigate('deals')}
                  className="px-5 py-2.5 bg-[#12372A] text-white text-sm font-semibold cursor-pointer"
                >
                  Browse Live Deals
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {favoriteListings.map((item) => (
                  <div key={item.id} className="bg-white border border-black/10 p-4 space-y-3">
                    <div
                      onClick={() => setSelectedListing(item)}
                      className="h-44 overflow-hidden cursor-pointer"
                    >
                      <FoodImage src={item.photoUrl} alt={item.title} className="w-full h-full object-cover" />
                    </div>
                    <div>
                      <div className="text-xs text-[#575C58]">{item.restaurantName}</div>
                      <div className="font-bold text-sm">{item.title}</div>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono-num font-bold text-[#12372A]">
                        {formatINR(item.discountPrice)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAddToCart(item, 1)}
                        className="px-3 py-1.5 bg-[#12372A] text-white text-xs font-semibold cursor-pointer"
                      >
                        Add to Bag
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {activeView === 'restaurant' && profile && (profile.role === 'restaurant' || isOwnerAdmin) && (
          <RestaurantPortal
            profile={profile}
            restaurants={isOwnerAdmin ? adminRestaurants : ownerRestaurants}
            listings={isOwnerAdmin ? adminListings : ownerListings}
            notifications={notifications}
            onOpenProfile={() => setProfileModalOpen(true)}
            onLogout={() => {
              void logout();
              setActiveView('home');
              showToast('Logged out successfully.');
            }}
            onRefresh={async () => {
              await Promise.all([loadPublicDeals(), loadRoleData()]);
            }}
          />
        )}

        {activeView === 'admin' && isOwnerAdmin && profile && (
          <AdminPortal
            adminUid={profile.uid}
            restaurants={adminRestaurants}
            users={adminUsers}
            listings={adminListings}
            orders={adminOrders}
            complaints={adminComplaints}
            securityAlerts={adminSecurityAlerts}
            notifications={notifications}
            onLockAdmin={() => {
              void logout();
              setActiveView('home');
              showToast('Admin session locked and signed out.');
            }}
            onRefresh={async () => {
              await Promise.all([loadPublicDeals(), loadRoleData()]);
            }}
          />
        )}

        {activeView === 'analytics' && (
          <AnalyticsDashboard
            role={isOwnerAdmin ? 'admin' : profile?.role === 'restaurant' ? 'restaurant' : profile ? 'customer' : null}
            orders={
              isOwnerAdmin
                ? adminOrders
                : profile?.role === 'restaurant'
                ? ownerOrders
                : []
            }
            listings={
              isOwnerAdmin
                ? adminListings
                : profile?.role === 'restaurant'
                ? ownerListings
                : effectiveListings
            }
            restaurants={
              isOwnerAdmin
                ? adminRestaurants
                : profile?.role === 'restaurant'
                ? ownerRestaurants
                : []
            }
            usersCount={isOwnerAdmin ? adminUsers.length : 0}
          />
        )}

        {activeView === 'sql' && <SqlGuideView />}
      </main>

      {/* Footer — shown inside app pages so Welcome stays strictly the animated hero */}
      {activeView !== 'home' && (
      <footer className="bg-[#141715] text-[#F8F7F4]/80 py-10 px-5 md:px-10 border-t border-white/10">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
          <div>
            <span className="font-display text-lg font-bold text-white mr-3">FoodLoop</span>
            <span>Save Food, Save Money, Reduce Waste.</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => handleNavigate('deals')}
              className="hover:text-white cursor-pointer"
            >
              Live Deals
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('sql')}
              className="hover:text-white cursor-pointer"
            >
              Supabase SQL & Setup
            </button>
            {isOwnerAdmin && (
              <button
                type="button"
                onClick={() => handleNavigate('admin')}
                className="hover:text-white cursor-pointer"
              >
                Admin Console
              </button>
            )}
          </div>
        </div>
      </footer>
      )}

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-[#F8F7F4]/95 backdrop-blur-md border-t border-black/10 grid grid-cols-4 text-[10px] font-semibold"
      >
        {[
          { id: 'deals' as AppView, label: 'Deals', icon: UtensilsCrossed },
          { id: 'analytics' as AppView, label: 'Dashboard', icon: BarChart3 },
          {
            id: (profile?.role === 'restaurant' ? 'restaurant' : 'orders') as AppView,
            label: profile?.role === 'restaurant' ? 'Kitchen' : 'Orders',
            icon: profile?.role === 'restaurant' ? Store : ShoppingBag,
          },
          {
            id: (isOwnerAdmin
              ? 'admin'
              : profile?.role === 'restaurant'
              ? 'sql'
              : 'favorites') as AppView,
            label:
              isOwnerAdmin
                ? 'Admin'
                : profile?.role === 'restaurant'
                ? 'SQL'
                : 'Saved',
            icon:
              isOwnerAdmin
                ? ShieldCheck
                : profile?.role === 'restaurant'
                ? ShieldCheck
                : Heart,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleNavigate(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                active ? 'text-[#12372A]' : 'text-[#575C58]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals & Drawers */}
      <AuthModal
        open={authModalOpen}
        initialPortal={authPortal}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(role) => {
          showToast(`Signed in as ${role}.`);
          if (role === 'restaurant') setActiveView('restaurant');
          else if (role === 'admin') setActiveView('admin');
          else setActiveView('orders');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <ProfileModal
        open={profileModalOpen}
        profile={profile}
        onClose={() => setProfileModalOpen(false)}
        onSaved={async () => {
          await refreshProfile();
          showToast('Profile updated.');
        }}
      />

      <OfflineIndicator />

      <FoodDetailsModal
        listing={selectedListing}
        isFavorite={selectedListing ? favoriteIds.has(selectedListing.id) : false}
        onClose={() => setSelectedListing(null)}
        onToggleFavorite={(id) => void handleToggleFavorite(id)}
        onAddToCart={handleAddToCart}
        onFileComplaint={handleFileComplaint}
        canReport={Boolean(profile)}
      />

      <CartDrawer
        open={cartOpen}
        items={cart}
        onClose={() => setCartOpen(false)}
        onUpdateQty={(id, qty) =>
          setCart((prev) => prev.map((i) => (i.listing.id === id ? { ...i, quantity: qty } : i)))
        }
        onRemoveItem={(id) => setCart((prev) => prev.filter((i) => i.listing.id !== id))}
        onCheckout={handleCheckout}
        isSignedIn={Boolean(profile)}
        onOpenAuth={() => {
          setCartOpen(false);
          setAuthPortal('customer');
          setAuthModalOpen(true);
        }}
      />

      {/* Lightweight Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-18 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 bg-[#141715] text-white text-xs font-medium shadow-xl whitespace-nowrap"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <FoodLoopApp />
      </AuthProvider>
    </ErrorBoundary>
  );
}
