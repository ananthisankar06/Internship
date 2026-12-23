import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { UserProfile } from '../types/foodloop';
import { adminGoogleProvider, auth, googleProvider, INITIAL_ADMIN_EMAIL } from '../lib/firebase';
import { createOrSyncUserProfile, getUserProfile } from '../lib/firestoreService';

export interface CredentialAuthInput {
  identifier: string; // email OR 10-digit mobile number
  password: string;
  mode: 'login' | 'signup';
  displayName?: string;
  requestedRole: 'customer' | 'restaurant';
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  authError: string | null;
  signInWithGoogle: (
    requestedRole?: 'customer' | 'restaurant',
    isAdminPortal?: boolean
  ) => Promise<UserProfile | null>;
  signInWithCredentials: (input: CredentialAuthInput) => Promise<UserProfile | null>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  sendPasswordReset: (rawEmail: string) => Promise<{ ok: boolean; message: string }>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Converts either an email address or a mobile number into a valid Firebase Auth email.
 * Real mobile numbers are also saved to the user's Firestore profile `phone` field.
 */
export function resolveAuthIdentifier(raw: string): {
  authEmail: string;
  phone?: string;
  isMobile: boolean;
} | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Email check
  if (trimmed.includes('@')) {
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(trimmed)) return null;
    return { authEmail: trimmed.toLowerCase(), isMobile: false };
  }

  // Mobile number check (accepts 10 digits or +91 / 91 prefix)
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10) {
    return {
      authEmail: `m91${digits}@phone.foodloop.app`,
      phone: `91${digits}`,
      isMobile: true,
    };
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return {
      authEmail: `m${digits}@phone.foodloop.app`,
      phone: digits,
      isMobile: true,
    };
  }
  return null;
}

function mapFirebaseAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('popup-closed-by-user')) {
    return 'Sign-in window was closed before completing.';
  }
  if (raw.includes('popup-blocked')) {
    return 'Sign-in popup was blocked by the browser. Please allow popups for this page and try again.';
  }
  if (raw.includes('cancelled-popup-request')) {
    return 'Another sign-in popup was opened. Please close extra popups and try again.';
  }
  if (raw.includes('operation-not-allowed')) {
    return 'Email/Password sign-in is not enabled yet in Firebase Console. Enable Authentication → Sign-in method → Email/Password, or use Continue with Google below.';
  }
  if (raw.includes('invalid-credential') || raw.includes('wrong-password') || raw.includes('user-not-found')) {
    return 'Incorrect email/mobile number or password. New here? Switch to Create Account.';
  }
  if (raw.includes('email-already-in-use')) {
    return 'An account already exists with this email or mobile number. Please switch to Log In.';
  }
  if (raw.includes('weak-password')) {
    return 'Please choose a stronger password (at least 6 characters).';
  }
  if (raw.includes('too-many-requests')) {
    return 'Too many failed attempts. Please wait a moment and try again.';
  }
  return raw;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const requestedRoleRef = useRef<'customer' | 'restaurant'>('customer');
  const pendingPhoneRef = useRef<string | undefined>(undefined);
  const pendingNameRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          const synced = await createOrSyncUserProfile({
            uid: firebaseUser.uid,
            email: firebaseUser.email || '',
            displayName:
              firebaseUser.displayName ||
              pendingNameRef.current ||
              (firebaseUser.email?.endsWith('@phone.foodloop.app')
                ? 'FoodLoop Member'
                : firebaseUser.email?.split('@')[0] || 'FoodLoop User'),
            phone: pendingPhoneRef.current,
            requestedRole: requestedRoleRef.current,
          });
          if (auth.currentUser?.uid === firebaseUser.uid) {
            setProfile(synced);
          }
        } catch (err) {
          if (auth.currentUser?.uid === firebaseUser.uid) {
            setAuthError(err instanceof Error ? err.message : 'Unable to load your profile.');
          }
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const signInWithGoogle = async (
    requestedRole: 'customer' | 'restaurant' = 'customer',
    isAdminPortal = false
  ) => {
    setAuthError(null);
    requestedRoleRef.current = requestedRole;
    pendingPhoneRef.current = undefined;
    pendingNameRef.current = undefined;
    try {
      const provider = isAdminPortal ? adminGoogleProvider : googleProvider;
      const cred = await signInWithPopup(auth, provider);
      const synced = await createOrSyncUserProfile({
        uid: cred.user.uid,
        email: cred.user.email || '',
        displayName: cred.user.displayName || 'FoodLoop User',
        requestedRole,
      });
      if (auth.currentUser?.uid === cred.user.uid) {
        setUser(cred.user);
        setProfile(synced);
      }
      return synced;
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
      return null;
    }
  };

  const signInWithCredentials = async ({
    identifier,
    password,
    mode,
    displayName,
    requestedRole,
  }: CredentialAuthInput): Promise<UserProfile | null> => {
    setAuthError(null);
    const resolved = resolveAuthIdentifier(identifier);
    if (!resolved) {
      setAuthError('Enter a valid email address or 10-digit mobile number.');
      return null;
    }
    if (password.length < 6) {
      setAuthError('Password must be at least 6 characters.');
      return null;
    }

    requestedRoleRef.current = requestedRole;
    pendingPhoneRef.current = resolved.phone;
    pendingNameRef.current = displayName?.trim() || undefined;

    try {
      const cred =
        mode === 'signup'
          ? await createUserWithEmailAndPassword(auth, resolved.authEmail, password)
          : await signInWithEmailAndPassword(auth, resolved.authEmail, password);

      const finalName =
        displayName?.trim() ||
        cred.user.displayName ||
        (resolved.isMobile
          ? `Member ${resolved.phone?.slice(-4) || ''}`
          : resolved.authEmail.split('@')[0]);

      if (mode === 'signup') {
        void updateProfile(cred.user, { displayName: finalName }).catch(() => undefined);
        // Send verification email in background for owner Admin email
        if (
          !resolved.isMobile &&
          resolved.authEmail.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase()
        ) {
          void sendEmailVerification(cred.user).catch(() => undefined);
        }
      }

      const synced = await createOrSyncUserProfile({
        uid: cred.user.uid,
        email: cred.user.email || resolved.authEmail,
        displayName: finalName,
        phone: resolved.phone,
        requestedRole,
      });

      if (auth.currentUser?.uid === cred.user.uid) {
        setUser(cred.user);
        setProfile(synced);
      }
      return synced;
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
      return null;
    }
  };

  const logout = async () => {
    setAuthError(null);
    pendingPhoneRef.current = undefined;
    pendingNameRef.current = undefined;
    await signOut(auth);
    setUser(null);
    setProfile(null);
  };

  const refreshProfile = async () => {
    if (!user) return;
    const latest = await getUserProfile(user.uid);
    if (!latest) return;
    if (
      latest.role === 'admin' &&
      latest.email.toLowerCase() !== INITIAL_ADMIN_EMAIL.toLowerCase()
    ) {
      setProfile({ ...latest, role: 'customer' });
      return;
    }
    setProfile(latest);
  };

  const sendPasswordReset = async (rawEmail: string) => {
    const email = rawEmail.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return { ok: false, message: 'Enter a valid registered email address to receive a reset link.' };
    }
    try {
      await sendPasswordResetEmail(auth, email);
      return {
        ok: true,
        message: `Password reset link sent to ${email}. Check your inbox and spam folder.`,
      };
    } catch (err) {
      return { ok: false, message: mapFirebaseAuthError(err) };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        authError,
        signInWithGoogle,
        signInWithCredentials,
        logout,
        refreshProfile,
        sendPasswordReset,
        clearError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
