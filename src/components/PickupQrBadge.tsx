import { useMemo } from 'react';

interface PickupQrBadgeProps {
  value: string;
  size?: number;
}

/**
 * Deterministic compact QR-style visual ticket derived from the order ID + 4-digit pickup code.
 * Works fully offline without external CDN requests.
 */
export function PickupQrBadge({ value, size = 68 }: PickupQrBadgeProps) {
  const modules = 13;
  const cells = useMemo(() => {
    let seed = 2166136261;
    for (let i = 0; i < value.length; i += 1) {
      seed ^= value.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }

    const isFinder = (r: number, c: number) => {
      const inTL = r < 4 && c < 4;
      const inTR = r < 4 && c >= modules - 4;
      const inBL = r >= modules - 4 && c < 4;
      return inTL || inTR || inBL;
    };

    const grid: Array<{ r: number; c: number }> = [];
    for (let r = 0; r < modules; r += 1) {
      for (let c = 0; c < modules; c += 1) {
        if (isFinder(r, c)) {
          const lr = r >= modules - 4 ? r - (modules - 4) : r;
          const lc = c >= modules - 4 ? c - (modules - 4) : c;
          const onBorder = lr === 0 || lr === 3 || lc === 0 || lc === 3;
          const onCenter = lr >= 1 && lr <= 2 && lc >= 1 && lc <= 2 && (lr + lc) % 2 === 0;
          if (onBorder || onCenter) grid.push({ r, c });
        } else {
          seed ^= (r * 31 + c * 17 + 7);
          seed = Math.imul(seed, 16777619);
          if ((Math.abs(seed) % 10) < 5) {
            grid.push({ r, c });
          }
        }
      }
    }
    return grid;
  }, [value]);

  return (
    <div
      className="bg-white p-1.5 border border-black/15 inline-flex items-center justify-center shrink-0"
      aria-label={`Pickup pass QR visual for code ${value}`}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${modules} ${modules}`}
        shapeRendering="crispEdges"
      >
        <rect width={modules} height={modules} fill="#FFFFFF" />
        {cells.map(({ r, c }) => (
          <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#141715" />
        ))}
      </svg>
    </div>
  );
}
