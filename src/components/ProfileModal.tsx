import React, { useEffect, useState } from 'react';
import { User, X } from 'lucide-react';
import { AREAS } from '../data/showcase';
import { UserProfile } from '../types/foodloop';
import { updateUserProfileDetails } from '../lib/firestoreService';

interface ProfileModalProps {
  open: boolean;
  profile: UserProfile | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function ProfileModal({ open, profile, onClose, onSaved }: ProfileModalProps) {
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [area, setArea] = useState('Indiranagar');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (open && profile) {
      setDisplayName(profile.displayName || '');
      setPhone(profile.phone || '');
      setArea(profile.area || 'Indiranagar');
      setError(null);
      setNotice(null);
    }
  }, [open, profile]);

  if (!open || !profile) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setError('Display name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await updateUserProfileDetails(profile.uid, { displayName, phone, area });
      await onSaved();
      setNotice('Profile saved successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Edit profile"
    >
      <div className="portal-panel relative w-full max-w-md bg-[#F8F7F4] text-[#141715] p-6 shadow-2xl border border-black/10">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close profile dialog"
          className="absolute top-4 right-4 w-9 h-9 flex items-center justify-center text-[#575C58] hover:text-[#141715] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <span className="w-10 h-10 bg-[#12372A] text-white flex items-center justify-center shrink-0">
            <User className="w-5 h-5" />
          </span>
          <div>
            <h2 className="text-lg font-bold leading-tight">My Profile</h2>
            <p className="text-xs text-[#575C58] capitalize">
              {profile.role} account · {profile.email}
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <label className="block space-y-1 text-xs font-semibold">
            <span>Display Name</span>
            <input
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2.5 text-sm font-normal bg-white border border-black/15"
            />
          </label>
          <label className="block space-y-1 text-xs font-semibold">
            <span>Mobile Number</span>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/[^\d+ ]/g, ''))}
              placeholder="e.g. 9876543210"
              className="w-full px-3 py-2.5 text-sm font-normal bg-white border border-black/15 font-mono-num"
            />
          </label>
          <label className="block space-y-1 text-xs font-semibold">
            <span>Preferred Area</span>
            <select
              value={area}
              onChange={(e) => setArea(e.target.value)}
              className="w-full px-3 py-2.5 text-sm font-normal bg-white border border-black/15"
            >
              {AREAS.filter((a) => a !== 'All Areas').map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>

          {error && (
            <div className="p-2.5 text-xs text-[#991B1B] bg-[#FEE2E2] border border-[#FECACA]">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-2.5 text-xs text-[#166534] bg-[#DCFCE7] border border-[#BBF7D0]">
              {notice}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-xs font-semibold border border-black/15 hover:bg-black/5 cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 text-xs font-semibold bg-[#12372A] text-white hover:bg-[#1E523F] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
