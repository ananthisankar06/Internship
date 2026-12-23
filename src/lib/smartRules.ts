import { FoodListing, FoodOrder, SmartEstimate } from '../types/foodloop';

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${Math.round(safe).toLocaleString('en-IN')}`;
}

export function calculateDiscountPct(original: number, discount: number): number {
  if (!original || original <= 0) return 0;
  return Math.max(0, Math.min(95, Math.round(((original - discount) / original) * 100)));
}

export function calculateCommissionSplit(totalAmount: number): {
  commissionAmount: number;
  restaurantShare: number;
} {
  const commissionAmount = Math.round(totalAmount * 0.15 * 100) / 100;
  const restaurantShare = Math.round((totalAmount - commissionAmount) * 100) / 100;
  return { commissionAmount, restaurantShare };
}

export function isListingExpired(listing: FoodListing): boolean {
  const expiry = new Date(listing.bestBefore).getTime();
  return Number.isFinite(expiry) && expiry <= Date.now();
}

export function minutesUntilPickupEnd(bestBeforeIso: string): number {
  const diffMs = new Date(bestBeforeIso).getTime() - Date.now();
  return Math.max(0, Math.round(diffMs / 60000));
}

/**
 * Rule-based smart discount suggestion (Estimate).
 * Designed to be swapped later with a Python + Scikit-learn regression model.
 */
export function estimateOptimalDiscount(params: {
  originalPrice: number;
  quantityLeft: number;
  minutesRemaining: number;
  pastOrderCount?: number;
}): SmartEstimate {
  const { originalPrice, quantityLeft, minutesRemaining, pastOrderCount = 0 } = params;

  let pct = 35;
  const reasons: string[] = [];

  if (minutesRemaining <= 45) {
    pct += 25;
    reasons.push('closing in under 45 min');
  } else if (minutesRemaining <= 90) {
    pct += 15;
    reasons.push('under 90 min left');
  } else if (minutesRemaining <= 180) {
    pct += 5;
    reasons.push('closing window approaching');
  }

  if (quantityLeft >= 10) {
    pct += 12;
    reasons.push('high surplus count');
  } else if (quantityLeft >= 6) {
    pct += 6;
    reasons.push('moderate surplus count');
  } else if (quantityLeft <= 2) {
    pct -= 8;
    reasons.push('only a few portions left');
  }

  if (pastOrderCount >= 6) {
    pct -= 5;
    reasons.push('strong historical demand');
  } else if (pastOrderCount <= 1) {
    pct += 5;
    reasons.push('low recent order velocity');
  }

  pct = Math.max(20, Math.min(75, Math.round(pct)));
  const suggestedPrice = Math.max(20, Math.round(originalPrice * (1 - pct / 100)));

  const demandScore = Math.max(
    18,
    Math.min(96, Math.round(45 + pastOrderCount * 8 + (minutesRemaining <= 60 ? 14 : 0) - quantityLeft * 2))
  );
  const demandLevel: SmartEstimate['demandLevel'] =
    demandScore >= 72 ? 'High' : demandScore >= 46 ? 'Moderate' : 'Low';

  return {
    recommendedDiscountPct: pct,
    suggestedPrice,
    demandLevel,
    demandScore,
    rationale: reasons.length
      ? `Rule estimate based on ${reasons.join(', ')}.`
      : 'Rule estimate from current surplus and pickup window.',
  };
}

/**
 * Rule-based meal recommendation score (Estimate) from customer area and past orders.
 */
export function rankRecommendations(
  listings: FoodListing[],
  selectedArea: string,
  pastOrders: FoodOrder[]
): { listing: FoodListing; reason: string; score: number }[] {
  const orderedCategories = new Set(
    pastOrders
      .map((o) => listings.find((l) => l.id === o.listingId)?.category)
      .filter(Boolean)
  );
  const orderedRestaurants = new Set(pastOrders.map((o) => o.restaurantId));

  return listings
    .filter((l) => l.status === 'active' && l.quantityLeft > 0 && !isListingExpired(l))
    .map((listing) => {
      let score = calculateDiscountPct(listing.originalPrice, listing.discountPrice);
      const reasons: string[] = [];

      if (selectedArea && selectedArea !== 'All Areas' && listing.area?.toLowerCase().includes(selectedArea.toLowerCase())) {
        score += 30;
        reasons.push(`Near ${selectedArea}`);
      }
      if (orderedRestaurants.has(listing.restaurantId)) {
        score += 22;
        reasons.push('Ordered before');
      }
      if (orderedCategories.has(listing.category)) {
        score += 18;
        reasons.push(`Matches ${listing.category}`);
      }
      if (listing.featured) {
        score += 10;
        reasons.push('Featured rescue');
      }
      const mins = minutesUntilPickupEnd(listing.bestBefore);
      if (mins > 0 && mins <= 90) {
        score += 12;
        reasons.push('Closing soon');
      }

      return {
        listing,
        score,
        reason: reasons[0] || `${calculateDiscountPct(listing.originalPrice, listing.discountPrice)}% off estimate`,
      };
    })
    .sort((a, b) => b.score - a.score);
}
