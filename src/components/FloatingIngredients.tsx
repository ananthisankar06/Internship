import React from 'react';

interface FloatingIngredientsProps {
  ingredients: string[];
  accentHex: string;
}

function renderIngredientSvg(type: string, accentHex: string): React.ReactNode {
  switch (type) {
    case 'mint':
    case 'basil':
    case 'cilantro':
      return (
        <svg viewBox="0 0 80 80" className="w-16 h-16 md:w-20 md:h-20 drop-shadow-xl" fill="none">
          <path
            d="M14 66C14 34 36 12 66 12C66 44 44 66 14 66Z"
            fill={type === 'basil' ? '#2F855A' : '#38A169'}
          />
          <path
            d="M16 64C30 50 48 32 64 14"
            stroke="#C6F6D5"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="M32 48L28 34M42 38L54 42M48 30L46 20"
            stroke="#9AE6B4"
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.7"
          />
        </svg>
      );
    case 'lemon':
      return (
        <svg viewBox="0 0 80 80" className="w-16 h-16 md:w-20 md:h-20 drop-shadow-xl" fill="none">
          <circle cx="40" cy="40" r="32" fill="#F6E05E" />
          <circle cx="40" cy="40" r="27" fill="#FEFCBF" />
          <g fill="#ECC94B">
            <path d="M40 40 L40 16 A24 24 0 0 1 57 23 Z" />
            <path d="M40 40 L60 27 A24 24 0 0 1 63 45 Z" />
            <path d="M40 40 L61 49 A24 24 0 0 1 45 63 Z" />
            <path d="M40 40 L40 64 A24 24 0 0 1 23 57 Z" />
            <path d="M40 40 L20 53 A24 24 0 0 1 17 35 Z" />
            <path d="M40 40 L19 31 A24 24 0 0 1 35 17 Z" />
          </g>
          <circle cx="40" cy="40" r="3.5" fill="#FEFCBF" />
        </svg>
      );
    case 'chili':
      return (
        <svg viewBox="0 0 80 80" className="w-14 h-14 md:w-20 md:h-20 drop-shadow-xl" fill="none">
          <path
            d="M54 20C60 32 54 58 22 66C36 52 44 38 44 22C44 18 50 14 54 20Z"
            fill="#DC2626"
          />
          <path d="M46 18C44 12 48 8 53 7" stroke="#166534" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M44 28C41 42 35 50 28 56" stroke="#FCA5A5" strokeWidth="2" strokeLinecap="round" opacity="0.55" />
        </svg>
      );
    case 'tomato':
      return (
        <svg viewBox="0 0 80 80" className="w-16 h-16 md:w-20 md:h-20 drop-shadow-xl" fill="none">
          <circle cx="40" cy="40" r="30" fill="#B91C1C" />
          <circle cx="40" cy="40" r="24" fill="#DC2626" />
          <path d="M40 19C49 23 55 31 53 39C46 39 41 34 40 19Z" fill="#991B1B" />
          <path d="M40 19C31 23 25 31 27 39C34 39 39 34 40 19Z" fill="#991B1B" />
          <path d="M40 61C49 57 55 49 53 41C46 41 41 46 40 61Z" fill="#991B1B" />
          <path d="M40 61C31 57 25 49 27 41C34 41 39 46 40 61Z" fill="#991B1B" />
          <circle cx="33" cy="30" r="2" fill="#FDE68A" />
          <circle cx="47" cy="30" r="2" fill="#FDE68A" />
          <circle cx="33" cy="50" r="2" fill="#FDE68A" />
          <circle cx="47" cy="50" r="2" fill="#FDE68A" />
        </svg>
      );
    case 'star-anise':
      return (
        <svg viewBox="0 0 80 80" className="w-14 h-14 md:w-18 md:h-18 drop-shadow-xl" fill="none">
          <g fill="#78350F">
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
              <ellipse
                key={deg}
                cx="40"
                cy="20"
                rx="6.5"
                ry="16"
                transform={`rotate(${deg} 40 40)`}
              />
            ))}
          </g>
          <circle cx="40" cy="40" r="8" fill="#451A03" />
          <circle cx="40" cy="40" r="3" fill="#D97706" />
        </svg>
      );
    case 'pistachio':
    case 'cocoa':
      return (
        <svg viewBox="0 0 80 80" className="w-14 h-14 md:w-16 md:h-16 drop-shadow-xl" fill="none">
          <ellipse
            cx="40"
            cy="40"
            rx="16"
            ry="26"
            transform="rotate(-24 40 40)"
            fill={type === 'pistachio' ? '#84CC16' : '#5D4037'}
          />
          <path
            d="M32 22C38 34 40 46 46 58"
            stroke={type === 'pistachio' ? '#ECFCCB' : '#D7CCC8'}
            strokeWidth="2.5"
            strokeLinecap="round"
            opacity="0.7"
          />
        </svg>
      );
    case 'berry':
      return (
        <svg viewBox="0 0 80 80" className="w-14 h-14 md:w-16 md:h-16 drop-shadow-xl" fill="none">
          <circle cx="34" cy="36" r="10" fill="#2E1065" />
          <circle cx="48" cy="36" r="10" fill="#3B0764" />
          <circle cx="41" cy="24" r="10" fill="#4C1D95" />
          <circle cx="41" cy="48" r="10" fill="#581C87" />
          <circle cx="36" cy="22" r="2.5" fill="#DDD6FE" opacity="0.6" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 80 80" className="w-14 h-14 md:w-18 md:h-18 drop-shadow-xl" fill="none">
          <ellipse cx="40" cy="40" rx="22" ry="11" transform="rotate(-35 40 40)" fill={accentHex} opacity="0.92" />
          <path d="M24 52L56 28" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
        </svg>
      );
  }
}

const POSITIONS = [
  'top-[18%] left-[7%] md:left-[12%] hero-float-a',
  'top-[22%] right-[8%] md:right-[13%] hero-float-b',
  'bottom-[24%] left-[9%] md:left-[15%] hero-float-b',
  'bottom-[20%] right-[7%] md:right-[12%] hero-float-a',
];

export function FloatingIngredients({ ingredients, accentHex }: FloatingIngredientsProps) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden z-20" aria-hidden="true">
      {ingredients.slice(0, 4).map((ing, idx) => (
        <div
          key={`${ing}-${idx}`}
          className={`hero-ingredient absolute opacity-90 transition-opacity duration-500 ${POSITIONS[idx % POSITIONS.length]}`}
          data-depth={idx % 2 === 0 ? 1 : -1}
        >
          {renderIngredientSvg(ing, accentHex)}
        </div>
      ))}
    </div>
  );
}
