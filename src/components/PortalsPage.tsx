import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Lock,
  LogOut,
  ShieldCheck,
  Store,
  User,
} from 'lucide-react';
import { UserProfile, UserRole } from '../types/foodloop';

interface PortalsPageProps {
  profile: UserProfile | null;
  isOwnerAdmin: boolean;
  onBackHome: () => void;
  onOpenDashboard: () => void;
  onOpenPortalAuth: (portal: UserRole) => void;
  onEnterPortal: (portal: UserRole) => void;
  onSwitchAccountForPortal: (portal: UserRole) => void;
  onLogout: () => void;
}

export function PortalsPage({
  profile,
  isOwnerAdmin,
  onBackHome,
  onOpenDashboard,
  onOpenPortalAuth,
  onEnterPortal,
  onSwitchAccountForPortal,
  onLogout,
}: PortalsPageProps) {
  return (
    <section
      aria-labelledby="portals-page-heading"
      className="max-w-4xl mx-auto px-5 md:px-10 pt-24 pb-20 space-y-8 portal-enter"
    >
      {/* Top Breadcrumb / Back */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#575C58] hover:text-[#141715] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </button>

        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onOpenDashboard}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#12372A] hover:underline underline-offset-4 cursor-pointer"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Common Dashboard
          </button>
          {profile && (
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#575C58] hover:text-[#141715] underline underline-offset-4 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Log Out ({profile.role})
            </button>
          )}
        </div>
      </div>

      {/* Heading */}
      <div className="pb-6 border-b border-black/10">
        <h1
          id="portals-page-heading"
          className="text-3xl md:text-4xl font-bold tracking-tight text-[#141715]"
        >
          Login Portals
        </h1>
        <p className="text-sm text-[#575C58] mt-2 max-w-2xl leading-relaxed">
          Choose your portal below and sign in with your email ID or 10-digit mobile number and password. After login, all features inside your portal will open automatically.
        </p>
      </div>

      {/* Ordered 3-Portal Vertical Stack */}
      <div className="flex flex-col gap-4">
        {/* 1. Customer Portal */}
        <article className="portal-enter portal-card-hover bg-white border border-black/10 p-6 md:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <span className="w-12 h-12 bg-[#12372A]/10 text-[#12372A] flex items-center justify-center shrink-0">
              <User className="w-5 h-5" />
            </span>
            <div>
              <div className="text-[11px] font-semibold text-[#12372A] mb-1">
                01 · Customer Portal
              </div>
              <h2 className="text-xl font-bold leading-snug text-[#141715]">
                Login as Customer
              </h2>
              <p className="text-xs text-[#575C58] mt-1.5 leading-relaxed max-w-lg">
                Email ID or mobile number with password. Strictly isolated from Restaurant and Admin data.
              </p>
              <p className="text-[11px] text-[#141715]/75 mt-2.5 font-medium">
                Inside: Live Rescue Deals · Bag & Checkout · My Orders & 4-Digit Pickup Codes · Saved Favorites · Ratings
              </p>
            </div>
          </div>

          <div className="sm:w-56 shrink-0">
            {profile?.role === 'restaurant' ? (
              <button
                type="button"
                onClick={() => onSwitchAccountForPortal('customer')}
                className="w-full py-3 px-4 border border-black/15 text-xs font-semibold text-[#575C58] hover:text-[#141715] hover:bg-black/5 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                Switch Account
              </button>
            ) : profile?.role === 'customer' || isOwnerAdmin ? (
              <button
                type="button"
                onClick={() => onEnterPortal('customer')}
                className="w-full py-3 px-4 bg-[#12372A] text-white text-xs font-semibold hover:bg-[#1E523F] transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <span>Open Customer Portal</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenPortalAuth('customer')}
                className="w-full py-3 px-4 bg-[#12372A] text-white text-xs font-semibold hover:bg-[#1E523F] transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <span>Sign In / Create Account</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </article>

        {/* 2. Restaurant Portal */}
        <article className="portal-enter-delay-1 portal-card-hover bg-white border border-black/10 p-6 md:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <span className="w-12 h-12 bg-[#12372A]/10 text-[#12372A] flex items-center justify-center shrink-0">
              <Store className="w-5 h-5" />
            </span>
            <div>
              <div className="text-[11px] font-semibold text-[#12372A] mb-1">
                02 · Restaurant Portal · 85% Earnings
              </div>
              <h2 className="text-xl font-bold leading-snug text-[#141715]">
                Login as Restaurant
              </h2>
              <p className="text-xs text-[#575C58] mt-1.5 leading-relaxed max-w-lg">
                Email ID or mobile number with password. Strictly isolated from Customer and Admin portals.
              </p>
              <p className="text-[11px] text-[#141715]/75 mt-2.5 font-medium">
                Inside: FSSAI Kitchen Registration · Post Surplus Meals · Smart Discount Hints · Live Pickup Code Verification · 85% Payout Ledger
              </p>
            </div>
          </div>

          <div className="sm:w-56 shrink-0">
            {profile?.role === 'customer' ? (
              <button
                type="button"
                onClick={() => onSwitchAccountForPortal('restaurant')}
                className="w-full py-3 px-4 border border-black/15 text-xs font-semibold text-[#575C58] hover:text-[#141715] hover:bg-black/5 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                Switch Account
              </button>
            ) : profile?.role === 'restaurant' || isOwnerAdmin ? (
              <button
                type="button"
                onClick={() => onEnterPortal('restaurant')}
                className="w-full py-3 px-4 bg-[#12372A] text-white text-xs font-semibold hover:bg-[#1E523F] transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <span>Open Kitchen Portal</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenPortalAuth('restaurant')}
                className="w-full py-3 px-4 bg-[#12372A] text-white text-xs font-semibold hover:bg-[#1E523F] transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <span>Sign In / Create Account</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </article>

        {/* 3. Admin Portal */}
        <article className="portal-enter-delay-2 portal-card-hover bg-[#141715] text-white border border-black/10 p-6 md:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <span className="w-12 h-12 bg-[#E9B949]/15 text-[#E9B949] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <div>
              <div className="text-[11px] font-semibold text-[#E9B949] mb-1">
                03 · Admin Portal · Owner Only · 15% Commission
              </div>
              <h2 className="text-xl font-bold leading-snug text-white">
                Login as Admin
              </h2>
              <p className="text-xs text-white/75 mt-1.5 leading-relaxed max-w-lg">
                Locked strictly to the verified owner email. Unauthorized attempts are blocked and trigger an email alert.
              </p>
              <p className="text-[11px] text-[#E9B949]/90 mt-2.5 font-medium">
                Inside: 15% Commission Ledger & CSV · FSSAI Approvals · All Users & Listings · Complaints · Security Alerts
              </p>
            </div>
          </div>

          <div className="sm:w-56 shrink-0">
            {profile && !isOwnerAdmin ? (
              <button
                type="button"
                onClick={() => onSwitchAccountForPortal('admin')}
                className="w-full py-3 px-4 border border-white/25 text-xs font-semibold text-white/85 hover:bg-white/10 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5 text-[#E9B949]" />
                Owner Only · Switch
              </button>
            ) : isOwnerAdmin ? (
              <button
                type="button"
                onClick={() => onEnterPortal('admin')}
                className="w-full py-3 px-4 bg-[#E9B949] text-[#141715] text-xs font-semibold hover:brightness-105 transition-all cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <span>Open Admin Portal</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenPortalAuth('admin')}
                className="w-full py-3 px-4 bg-[#E9B949] text-[#141715] text-xs font-semibold hover:brightness-105 transition-all cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <span>Admin Log In</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </article>
      </div>
    </section>
  );
}
