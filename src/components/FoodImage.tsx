import { useEffect, useState } from 'react';
import { Utensils } from 'lucide-react';

interface FoodImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackBg?: string;
}

export function FoodImage({ src, alt, className = '', fallbackBg = '#12372A' }: FoodImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center text-white/90 ${className}`}
        style={{ background: `linear-gradient(135deg, ${fallbackBg}, #141715)` }}
        role="img"
        aria-label={alt}
      >
        <Utensils className="w-8 h-8 opacity-75 mb-2" strokeWidth={1.5} />
        <span className="text-xs font-medium px-3 text-center line-clamp-1">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
      loading="lazy"
    />
  );
}
