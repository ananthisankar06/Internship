import { LogOut, ShoppingBag, User } from 'lucide-react';
import { AppView, UserProfile } from '../types/foodloop';
import { PWAInstallButton } from './PWAInstallButton';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  profile: UserProfile | null;
  cartCount: number;
  onOpenCart: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  isHeroOverlay: boolean;
}

export function Navbar({
  activeView,
  onNavigate,
  profile,
  cartCount,
  onOpenCart,
  onOpenAuth,
  onLogout,
  isHeroOverlay,
}: NavbarProps) {
  // Keep top bar ultra clean: strictly Live Deals & Dashboard
  const navItems: { id: AppView; label: string }[] = [
    { id: 'deals', label: 'Live Deals' },
    { id: 'analytics', label: 'Dashboard' },
  ];

  const surfaceClass = isHeroOverlay
    ? 'bg-black/20 backdrop-blur-md text-white border-b border-white/15'
    : 'bg-[#F8F7F4]/95 backdrop-blur-md text-[#141715] border-b border-black/8';

  const linkActiveClass = isHeroOverlay
    ? 'text-white underline underline-offset-8 decoration-2'
    : 'text-[#12372A] underline underline-offset-8 decoration-2';

  const linkIdleClass = isHeroOverlay
    ? 'text-white/80 hover:text-white'
    : 'text-[#575C58] hover:text-[#141715]';

  return (
    <header
      className={`fixed top-0 inset-x-0 z-40 h-16 px-5 md:px-10 lg:px-14 flex items-center justify-between gap-6 transition-colors duration-300 ${surfaceClass}`}
    >
      {/* Zone 1: Brand wordmark */}
      <button
        type="button"
        onClick={() => onNavigate('home')}
        className="font-display font-bold text-2xl tracking-tight whitespace-nowrap shrink-0 cursor-pointer"
      >
        FoodLoop
      </button>

      {/* Zone 2: Strictly Live Deals & Dashboard */}
      <nav
        aria-label="Primary navigation"
        className="hidden md:flex items-center gap-8 text-sm font-medium"
      >
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigate(item.id)}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeView === item.id ? linkActiveClass : linkIdleClass
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {/* Zone 3: Install, Cart & Sign In / Log Out */}
      <div className="flex items-center gap-2.5 shrink-0">
        <PWAInstallButton variant={isHeroOverlay ? 'hero' : 'surface'} />
        {cartCount > 0 && (
          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Open bag with ${cartCount} item${cartCount === 1 ? '' : 's'}`}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              isHeroOverlay
                ? 'bg-white/15 text-white hover:bg-white/25'
                : 'bg-[#12372A]/10 text-[#12372A] hover:bg-[#12372A]/15'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span className="font-mono-num">{cartCount}</span>
          </button>
        )}

        {profile ? (
          <button
            type="button"
            onClick={onLogout}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              isHeroOverlay
                ? 'bg-white text-[#141715] hover:bg-white/90'
                : 'bg-[#12372A] text-white hover:bg-[#1E523F]'
            }`}
            title={`Signed in as ${profile.email} (${profile.role}) — Click to log out`}
          >
            <User className="w-3.5 h-3.5" />
            <span className="max-w-[96px] truncate">{profile.displayName.split(' ')[0]}</span>
            <LogOut className="w-3.5 h-3.5 opacity-70" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className={`px-4 py-2 text-xs font-semibold rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              isHeroOverlay
                ? 'bg-white text-[#141715] hover:bg-white/90'
                : 'bg-[#12372A] text-white hover:bg-[#1E523F]'
            }`}
          >
            Sign In
          </button>
        )}
      </div>
    </header>
  );
}
