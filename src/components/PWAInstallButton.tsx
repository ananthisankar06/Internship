import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'hero' | 'surface';
}

export function PWAInstallButton({ variant = 'surface' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const btnClass =
    variant === 'hero'
      ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-white/30 text-white hover:bg-white/15 transition-colors rounded-full cursor-pointer whitespace-nowrap shrink-0'
      : 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#12372A]/25 text-[#12372A] hover:bg-[#12372A]/8 transition-colors rounded-full cursor-pointer whitespace-nowrap shrink-0';

  if (isInstallable) {
    return (
      <button type="button" onClick={() => void install()} className={btnClass}>
        <Download className="w-3.5 h-3.5" />
        <span>Install App</span>
      </button>
    );
  }

  return (
    <>
      <button type="button" onClick={() => setShowGuide(true)} className={btnClass}>
        <Download className="w-3.5 h-3.5" />
        <span>Install App</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Install FoodLoop app"
        >
          <div className="relative w-full max-w-sm bg-[#F8F7F4] text-[#141715] p-6 border border-black/10 shadow-2xl">
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              aria-label="Close install instructions"
              className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center text-[#575C58] hover:text-[#141715] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="text-lg font-bold mb-2">Install FoodLoop App</h3>
            {isIOS ? (
              <p className="text-sm text-[#575C58] leading-relaxed mb-4">
                1. Tap the <Share className="w-3.5 h-3.5 inline mx-0.5" /> <strong>Share</strong> button in Safari.<br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.<br />
                3. Launch FoodLoop full-screen from your home screen.
              </p>
            ) : (
              <p className="text-sm text-[#575C58] leading-relaxed mb-4">
                1. Open your browser menu (<strong>⋮</strong> in Chrome or Edge).<br />
                2. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.<br />
                3. Open FoodLoop standalone like a native mobile app.
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 bg-[#12372A] text-white text-xs font-semibold hover:bg-[#1E523F] cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
