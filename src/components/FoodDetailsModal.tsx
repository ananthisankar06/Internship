import { useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Heart,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  X,
} from 'lucide-react';
import { ComplaintCategory, FoodListing } from '../types/foodloop';
import { calculateDiscountPct, formatINR, minutesUntilPickupEnd } from '../lib/smartRules';
import { FoodImage } from './FoodImage';

interface FoodDetailsModalProps {
  listing: FoodListing | null;
  isFavorite: boolean;
  onClose: () => void;
  onToggleFavorite: (listingId: string) => void;
  onAddToCart: (listing: FoodListing, quantity: number) => void;
  onFileComplaint?: (input: {
    listingId: string;
    restaurantName: string;
    category: ComplaintCategory;
    message: string;
  }) => Promise<void>;
  canReport: boolean;
}

export function FoodDetailsModal({
  listing,
  isFavorite,
  onClose,
  onToggleFavorite,
  onAddToCart,
  onFileComplaint,
  canReport,
}: FoodDetailsModalProps) {
  const [quantity, setQuantity] = useState(1);
  const [showComplaint, setShowComplaint] = useState(false);
  const [complaintCategory, setComplaintCategory] = useState<ComplaintCategory>('Safety');
  const [complaintMessage, setComplaintMessage] = useState('');
  const [reportStatus, setReportStatus] = useState<'idle' | 'submitting' | 'sent' | 'error'>('idle');

  if (!listing) return null;

  const discountPct = calculateDiscountPct(listing.originalPrice, listing.discountPrice);
  const minsLeft = minutesUntilPickupEnd(listing.bestBefore);
  const maxQty = Math.min(10, Math.max(0, listing.quantityLeft));

  const handleReportSubmit = async () => {
    if (!onFileComplaint || complaintMessage.trim().length < 5) return;
    setReportStatus('submitting');
    try {
      await onFileComplaint({
        listingId: listing.id,
        restaurantName: listing.restaurantName,
        category: complaintCategory,
        message: complaintMessage.trim(),
      });
      setReportStatus('sent');
      setComplaintMessage('');
    } catch {
      setReportStatus('error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="food-detail-title"
    >
      <div className="relative w-full max-w-3xl max-h-[92vh] overflow-y-auto bg-[#F8F7F4] text-[#141715] shadow-2xl grid grid-cols-1 md:grid-cols-2">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close food details"
          className="absolute top-3 right-3 z-20 w-9 h-9 rounded-full bg-white/90 text-[#141715] flex items-center justify-center shadow hover:bg-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Left Image Column */}
        <div
          className="relative min-h-[260px] md:min-h-full overflow-hidden flex items-center justify-center p-6"
          style={{ backgroundColor: listing.themeBg || '#12372A' }}
        >
          <div className="w-56 h-56 md:w-64 md:h-64 rounded-full overflow-hidden shadow-2xl ring-4 ring-white/15">
            <FoodImage
              src={listing.photoUrl}
              alt={listing.title}
              fallbackBg={listing.themeBg}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-xs text-white/90">
            <span>{listing.category}</span>
            <span aria-hidden="true">·</span>
            <span>{listing.diet === 'non-veg' ? 'Non-Veg' : listing.diet === 'vegan' ? 'Vegan' : 'Veg'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{discountPct}% off</span>
          </div>
        </div>

        {/* Right Details Column */}
        <div className="p-6 md:p-7 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-start justify-between gap-3 mb-2">
              <div className="text-xs text-[#575C58] font-medium">
                {listing.restaurantName} · {listing.area || 'Nearby'}
              </div>
              <button
                type="button"
                onClick={() => onToggleFavorite(listing.id)}
                aria-label={isFavorite ? 'Remove from favorites' : 'Save to favorites'}
                className="p-1.5 text-[#575C58] hover:text-[#B91C1C] transition-colors cursor-pointer"
              >
                <Heart
                  className="w-4 h-4"
                  fill={isFavorite ? '#B91C1C' : 'none'}
                  stroke={isFavorite ? '#B91C1C' : 'currentColor'}
                />
              </button>
            </div>

            <h2 id="food-detail-title" className="text-2xl font-bold tracking-tight mb-2">
              {listing.title}
            </h2>
            <p className="text-sm text-[#575C58] leading-relaxed mb-4">
              {listing.description || 'Freshly prepared surplus meal packed safely before closing time.'}
            </p>

            {/* Price row */}
            <div className="flex items-baseline gap-3 pb-4 border-b border-black/10">
              <span className="font-mono-num text-2xl font-bold text-[#12372A]">
                {formatINR(listing.discountPrice)}
              </span>
              <span className="font-mono-num text-sm text-[#575C58] line-through">
                {formatINR(listing.originalPrice)}
              </span>
              <span className="text-xs font-semibold text-[#166534]">
                Save {formatINR(listing.originalPrice - listing.discountPrice)}
              </span>
            </div>

            {/* Metadata grid */}
            <div className="grid grid-cols-2 gap-y-3 gap-x-4 py-4 border-b border-black/10 text-xs">
              <div>
                <div className="text-[#575C58] mb-0.5">Pickup Window</div>
                <div className="font-semibold flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-[#12372A]" />
                  {listing.pickupStart} – {listing.pickupEnd}
                </div>
              </div>
              <div>
                <div className="text-[#575C58] mb-0.5">Portions Left</div>
                <div className="font-semibold font-mono-num">
                  {listing.quantityLeft} of {listing.initialQuantity} ({minsLeft} min left)
                </div>
              </div>
              <div>
                <div className="text-[#575C58] mb-0.5">Allergens</div>
                <div className="font-semibold">
                  {listing.allergens && listing.allergens.length > 0
                    ? listing.allergens.join(', ')
                    : 'None declared'}
                </div>
              </div>
              <div>
                <div className="text-[#575C58] mb-0.5">Food Safety</div>
                <div className="font-semibold text-[#166534] flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Kitchen verified
                </div>
              </div>
            </div>

            {/* Clean inline pickup map preview */}
            <div className="py-4 border-b border-black/10">
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-semibold flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#12372A]" />
                  Pickup Location · {listing.distanceKm ? `${listing.distanceKm} km away` : listing.area}
                </span>
                <span className="font-mono-num text-[#575C58]">
                  {(listing.lat ?? 12.9716).toFixed(3)}, {(listing.lng ?? 77.5946).toFixed(3)}
                </span>
              </div>
              <div className="relative h-24 w-full bg-[#E8ECE9] overflow-hidden border border-black/8">
                <svg viewBox="0 0 320 96" className="w-full h-full" aria-hidden="true">
                  <path d="M0 32 L320 26 M0 68 L320 74 M72 0 L84 96 M178 0 L166 96 M258 0 L264 96" stroke="#FFFFFF" strokeWidth="5" />
                  <path d="M0 48 L320 46" stroke="#D1D9D4" strokeWidth="2" strokeDasharray="4 4" />
                  <circle cx="170" cy="46" r="14" fill="#12372A" opacity="0.16" />
                  <circle cx="170" cy="46" r="6" fill="#12372A" />
                </svg>
                <div className="absolute bottom-2 left-3 text-[11px] font-medium text-[#141715]/80">
                  {listing.restaurantName}, {listing.area}
                </div>
              </div>
            </div>

            {/* Complaint report */}
            {canReport && (
              <div className="pt-3">
                <button
                  type="button"
                  onClick={() => setShowComplaint((s) => !s)}
                  className="inline-flex items-center gap-1.5 text-xs text-[#575C58] hover:text-[#B91C1C] cursor-pointer"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Report safety or quality concern
                </button>
                {showComplaint && (
                  <div className="mt-2.5 p-3 bg-white border border-black/10 space-y-2">
                    <select
                      value={complaintCategory}
                      onChange={(e) => setComplaintCategory(e.target.value as ComplaintCategory)}
                      className="w-full px-2.5 py-1.5 text-xs border border-black/15 bg-white"
                    >
                      <option value="Safety">Safety</option>
                      <option value="Quality">Quality</option>
                      <option value="Pickup">Pickup</option>
                      <option value="Quantity">Quantity</option>
                      <option value="Other">Other</option>
                    </select>
                    <textarea
                      value={complaintMessage}
                      onChange={(e) => setComplaintMessage(e.target.value)}
                      placeholder="Describe the concern clearly for our admin team..."
                      rows={2}
                      className="w-full px-2.5 py-1.5 text-xs border border-black/15 bg-white"
                    />
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={handleReportSubmit}
                        disabled={reportStatus === 'submitting' || complaintMessage.trim().length < 5}
                        className="px-3 py-1.5 text-xs font-semibold bg-[#991B1B] text-white disabled:opacity-50 cursor-pointer"
                      >
                        {reportStatus === 'submitting' ? 'Sending...' : 'Submit Report'}
                      </button>
                      {reportStatus === 'sent' && (
                        <span className="text-xs text-[#166534]">Report submitted for review.</span>
                      )}
                      {reportStatus === 'error' && (
                        <span className="text-xs text-[#991B1B]">Could not submit report.</span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Contiguous Purchase Controls */}
          <div className="flex items-center gap-3 pt-2">
            <div className="flex items-center border border-black/15 bg-white">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="w-10 h-11 flex items-center justify-center hover:bg-black/5 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-9 text-center text-sm font-semibold font-mono-num">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(maxQty || 1, q + 1))}
                aria-label="Increase quantity"
                className="w-10 h-11 flex items-center justify-center hover:bg-black/5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              disabled={listing.quantityLeft <= 0}
              onClick={() => {
                onAddToCart(listing, Math.min(quantity, maxQty));
                onClose();
              }}
              className="flex-1 h-11 inline-flex items-center justify-center gap-2 bg-[#12372A] text-white text-sm font-semibold hover:bg-[#1E523F] disabled:opacity-45 transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>
                {listing.quantityLeft > 0
                  ? `Add · ${formatINR(listing.discountPrice * quantity)}`
                  : 'Sold Out'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
