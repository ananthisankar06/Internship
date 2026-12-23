import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck, Store, User, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { UserRole } from '../types/foodloop';
import { INITIAL_ADMIN_EMAIL } from '../lib/firebase';
import { logSecurityAlertAndNotifyAdmin } from '../lib/firestoreService';

interface AuthModalProps {
  open: boolean;
  initialPortal?: UserRole;
  onClose: () => void;
  onAuthenticated?: (role: UserRole) => void;
}

export function AuthModal({
  open,
  initialPortal = 'customer',
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const {
    signInWithGoogle,
    signInWithCredentials,
    sendPasswordReset,
    logout,
    authError,
    clearError,
  } = useAuth();
  const [portal, setPortal] = useState<UserRole>(initialPortal);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [resetting, setResetting] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localNotice, setLocalNotice] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPortal(initialPortal);
      setMode('login');
      setLocalError(null);
      setLocalNotice(null);
      setPassword('');
      setIdentifier(initialPortal === 'admin' ? INITIAL_ADMIN_EMAIL : '');
      setDisplayName('');
      clearError();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPortal]);

  if (!open) return null;

  const verifyPortalAccess = async (profile: {
    uid: string;
    email: string;
    displayName: string;
    role: UserRole;
  }): Promise<boolean> => {
    // Strictly lock Admin Portal to owner email ONLY
    if (portal === 'admin' && profile.email.toLowerCase() !== INITIAL_ADMIN_EMAIL.toLowerCase()) {
      const alertResult = await logSecurityAlertAndNotifyAdmin({
        attemptedUid: profile.uid,
        attemptedEmail: profile.email,
        attemptedName: profile.displayName,
        portal: 'admin',
        reason: `Unauthorized account (${profile.role}) attempted to sign into Admin Portal.`,
      });
      await logout();
      setLocalError(
        `Access denied — Admin Portal is locked strictly to ${INITIAL_ADMIN_EMAIL}. ${alertResult.message}`
      );
      return false;
    }

    // Strict Customer ↔ Restaurant portal separation
    if (portal === 'restaurant' && profile.role === 'customer') {
      await logout();
      setLocalError(
        'This account is registered as a Customer and cannot access the Restaurant Portal. Please use a separate email/mobile for Restaurant.'
      );
      return false;
    }

    if (portal === 'customer' && profile.role === 'restaurant') {
      await logout();
      setLocalError(
        'This account is registered as a Restaurant. Please switch to the Restaurant Portal tab.'
      );
      return false;
    }

    return true;
  };

  const handleCredentialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalNotice(null);
    clearError();

    // Block unauthorized email immediately on Admin portal BEFORE auth call
    if (
      portal === 'admin' &&
      identifier.trim().toLowerCase() !== INITIAL_ADMIN_EMAIL.toLowerCase()
    ) {
      setLocalError(
        `Only ${INITIAL_ADMIN_EMAIL} can sign into the Admin Portal.`
      );
      return;
    }

    setLoading(true);
    try {
      const requestedRole: 'customer' | 'restaurant' =
        portal === 'restaurant' ? 'restaurant' : 'customer';

      const profile = await signInWithCredentials({
        identifier,
        password,
        mode,
        displayName,
        requestedRole,
      });

      if (!profile) return;

      const allowed = await verifyPortalAccess(profile);
      if (!allowed) return;

      if (portal === 'admin' && mode === 'signup') {
        setLocalNotice(
          'Verification email sent to your inbox. Please verify the link so full Admin database rules unlock.'
        );
      }

      onAuthenticated?.(portal === 'admin' ? 'admin' : profile.role);
      onClose();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to sign in. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setLocalError(null);
    setLocalNotice(null);
    clearError();

    try {
      const requestedRole: 'customer' | 'restaurant' =
        portal === 'restaurant' ? 'restaurant' : 'customer';

      const profile = await signInWithGoogle(requestedRole, portal === 'admin');

      if (!profile) return;

      const allowed = await verifyPortalAccess(profile);
      if (!allowed) return;

      onAuthenticated?.(portal === 'admin' ? 'admin' : profile.role);
      onClose();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to sign in with Google. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const portalCopy: Record<
    UserRole,
    { title: string; subtitle: string; note: string }
  > = {
    customer: {
      title: mode === 'login' ? 'Customer Log In' : 'Create Customer Account',
      subtitle: 'Use your email ID or 10-digit mobile number with password to rescue meals.',
      note: 'Customers can only read & write inside the Customer Portal and Common Dashboard.',
    },
    restaurant: {
      title: mode === 'login' ? 'Restaurant Log In' : 'Create Restaurant Account',
      subtitle: 'Sign in with kitchen email ID or mobile number with password.',
      note: 'Restaurants keep 85% of every order (15% goes to Admin) and cannot access Customer/Admin data.',
    },
    admin: {
      title: mode === 'login' ? 'Admin Log In' : 'Set Up Admin Password',
      subtitle: `Restricted strictly to ${INITIAL_ADMIN_EMAIL}.`,
      note: 'Unauthorized attempts are blocked immediately and logged with an Admin email alert.',
    },
  };

  const active = portalCopy[portal];
  const displayError = localError || authError;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="portal-panel relative w-full max-w-md bg-[#F8F7F4] text-[#141715] p-6 md:p-7 shadow-2xl border border-black/10 max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={() => {
            setLocalError(null);
            setLocalNotice(null);
            clearError();
            onClose();
          }}
          aria-label="Close sign in dialog"
          className="absolute top-4 right-4 w-9 h-9 flex items-center justify-center text-[#575C58] hover:text-[#141715] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Ordered Portal Tabs: 1. Customer, 2. Restaurant, 3. Admin */}
        <div
          className="grid grid-cols-3 gap-1 p-1 bg-black/6 mb-5"
          role="tablist"
          aria-label="Choose login portal"
        >
          {(
            [
              { id: 'customer', label: '1. Customer', icon: User },
              { id: 'restaurant', label: '2. Restaurant', icon: Store },
              { id: 'admin', label: '3. Admin', icon: ShieldCheck },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const selected = portal === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  setPortal(id);
                  setMode('login');
                  setLocalError(null);
                  setLocalNotice(null);
                  setPassword('');
                  setIdentifier(id === 'admin' ? INITIAL_ADMIN_EMAIL : '');
                  clearError();
                }}
                className={`py-2 px-1.5 text-[11px] font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                  selected
                    ? id === 'admin'
                      ? 'bg-[#141715] text-[#E9B949]'
                      : 'bg-[#12372A] text-white'
                    : 'text-[#575C58] hover:text-[#141715]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div key={`${portal}-${mode}`} className="portal-panel">
          <h2 id="auth-modal-title" className="text-xl font-bold tracking-tight mb-1">
            {active.title}
          </h2>
          <p className="text-xs text-[#575C58] mb-4 leading-relaxed">
            {active.subtitle}
          </p>

          {/* Login / Create Account Toggle */}
          <div className="flex border-b border-black/10 mb-4 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setLocalError(null);
                clearError();
              }}
              className={`flex-1 pb-2 border-b-2 transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'border-[#12372A] text-[#141715]'
                  : 'border-transparent text-[#575C58] hover:text-[#141715]'
              }`}
            >
              Log In (Already have account)
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setLocalError(null);
                clearError();
              }}
              className={`flex-1 pb-2 border-b-2 transition-colors cursor-pointer ${
                mode === 'signup'
                  ? 'border-[#12372A] text-[#141715]'
                  : 'border-transparent text-[#575C58] hover:text-[#141715]'
              }`}
            >
              {portal === 'admin' ? 'First-time Setup' : 'Create Account'}
            </button>
          </div>

          <form onSubmit={(e) => void handleCredentialSubmit(e)} className="space-y-3">
            {mode === 'signup' && portal !== 'admin' && (
              <div>
                <label className="block text-xs font-semibold text-[#141715] mb-1">
                  {portal === 'restaurant' ? 'Owner / Kitchen Name' : 'Your Name'}
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={portal === 'restaurant' ? 'e.g. Spice Garden Kitchen' : 'e.g. Priya Kumar'}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-black/15 focus:outline-none focus:border-[#12372A]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#141715] mb-1">
                {portal === 'admin' ? 'Admin Email ID' : 'Email ID or Mobile Number'}
              </label>
              <input
                type={portal === 'admin' ? 'email' : 'text'}
                required
                readOnly={portal === 'admin'}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={
                  portal === 'admin'
                    ? INITIAL_ADMIN_EMAIL
                    : 'email@example.com or 9876543210'
                }
                className={`w-full px-3 py-2.5 text-sm border border-black/15 focus:outline-none focus:border-[#12372A] ${
                  portal === 'admin' ? 'bg-black/[0.04] text-[#575C58] font-mono-num text-xs' : 'bg-white'
                }`}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-[#141715]">
                  Password
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    disabled={resetting}
                    onClick={async () => {
                      setLocalError(null);
                      setLocalNotice(null);
                      clearError();
                      setResetting(true);
                      const res = await sendPasswordReset(identifier);
                      setResetting(false);
                      if (res.ok) setLocalNotice(res.message);
                      else setLocalError(res.message);
                    }}
                    className="text-[11px] font-semibold text-[#12372A] hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {resetting ? 'Sending...' : 'Forgot password?'}
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'Create a password (min 6 chars)' : 'Enter your password'}
                  className="w-full px-3 py-2.5 pr-10 text-sm bg-white border border-black/15 focus:outline-none focus:border-[#12372A]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#575C58] hover:text-[#141715] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {displayError && (
              <div className="p-3 text-xs text-[#991B1B] bg-[#FEE2E2] border border-[#FECACA] leading-relaxed">
                {displayError}
              </div>
            )}

            {localNotice && (
              <div className="p-3 text-xs text-[#166534] bg-[#DCFCE7] border border-[#BBF7D0] leading-relaxed">
                {localNotice}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className={`w-full py-2.5 px-4 text-sm font-semibold disabled:opacity-60 transition-colors cursor-pointer ${
                portal === 'admin'
                  ? 'bg-[#141715] text-[#E9B949] hover:bg-black'
                  : 'bg-[#12372A] text-white hover:bg-[#1E523F]'
              }`}
            >
              {loading
                ? 'Please wait...'
                : mode === 'login'
                ? portal === 'admin'
                  ? 'Log In to Admin Portal'
                  : `Log In as ${portal === 'restaurant' ? 'Restaurant' : 'Customer'}`
                : portal === 'admin'
                ? 'Create Admin Login'
                : `Sign Up as ${portal === 'restaurant' ? 'Restaurant' : 'Customer'}`}
            </button>
          </form>

          {/* Divider + Google Sign-In fallback */}
          <div className="my-4 flex items-center gap-3 text-[11px] text-[#575C58]">
            <div className="h-px flex-1 bg-black/10" />
            <span>OR</span>
            <div className="h-px flex-1 bg-black/10" />
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGoogleSignIn()}
            className="w-full py-2.5 px-4 text-xs font-semibold border border-black/15 bg-white hover:bg-black/5 transition-colors cursor-pointer disabled:opacity-60"
          >
            {portal === 'admin'
              ? 'Verify Owner Admin with Google'
              : `Continue with Google (${portal === 'restaurant' ? 'Restaurant' : 'Customer'})`}
          </button>

          <div
            className={`mt-4 flex items-start gap-2 text-[11px] p-2.5 border leading-relaxed ${
              portal === 'admin'
                ? 'bg-[#141715]/5 border-[#141715]/15 text-[#141715]'
                : 'bg-black/[0.03] border-black/8 text-[#575C58]'
            }`}
          >
            <Lock
              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                portal === 'admin' ? 'text-[#B45309]' : 'text-[#12372A]'
              }`}
            />
            <p>{active.note}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
