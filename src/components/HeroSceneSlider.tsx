import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ArrowLeft, ArrowRight, Clock, Pause, Play, Sparkles } from 'lucide-react';
import { HeroScene } from '../types/foodloop';
import { calculateDiscountPct, formatINR } from '../lib/smartRules';
import { FloatingIngredients } from './FloatingIngredients';
import { FoodImage } from './FoodImage';

interface HeroSceneSliderProps {
  scenes: HeroScene[];
  onOrderScene: (scene: HeroScene) => void;
  onExploreDeals: () => void;
  onOpenPortals?: () => void;
}

export function HeroSceneSlider({
  scenes,
  onOrderScene,
  onExploreDeals,
  onOpenPortals,
}: HeroSceneSliderProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [prevBg, setPrevBg] = useState(scenes[0]?.themeBg || '#12372A');
  const [autoplay, setAutoplay] = useState(true);
  const [isAnimating, setIsAnimating] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const wipeRef = useRef<HTMLDivElement>(null);
  const plateRef = useRef<HTMLDivElement>(null);
  const wordRef = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const touchStartX = useRef<number | null>(null);
  const prefersReduced = useRef(false);

  const current = scenes[activeIndex];
  const discountPct = calculateDiscountPct(current.originalPrice, current.discountPrice);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      prefersReduced.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  }, []);

  const animateEntrance = useCallback(() => {
    if (prefersReduced.current) return;

    const tl = gsap.timeline({
      onComplete: () => setIsAnimating(false),
    });

    const letters = wordRef.current?.querySelectorAll('.hero-letter');
    const lines = copyRef.current?.querySelectorAll('.hero-line');
    const ingredients = rootRef.current?.querySelectorAll('.hero-ingredient');

    if (plateRef.current) {
      gsap.set(plateRef.current, { scale: 0.72, rotation: -120, opacity: 0 });
      tl.to(
        plateRef.current,
        {
          scale: 1,
          rotation: 0,
          opacity: 1,
          duration: 0.95,
          ease: 'back.out(1.35)',
        },
        0.12
      );
    }

    if (letters && letters.length) {
      gsap.set(letters, { yPercent: 115, opacity: 0 });
      tl.to(
        letters,
        {
          yPercent: 0,
          opacity: 1,
          duration: 0.65,
          stagger: 0.045,
          ease: 'power4.out',
        },
        0.08
      );
    }

    if (ingredients && ingredients.length) {
      gsap.set(ingredients, { scale: 0.5, opacity: 0 });
      tl.to(
        ingredients,
        {
          scale: 1,
          opacity: 0.92,
          duration: 0.7,
          stagger: 0.07,
          ease: 'back.out(1.4)',
        },
        0.22
      );
    }

    if (lines && lines.length) {
      gsap.set(lines, { y: 22, opacity: 0 });
      tl.to(
        lines,
        {
          y: 0,
          opacity: 1,
          duration: 0.55,
          stagger: 0.08,
          ease: 'power3.out',
        },
        0.28
      );
    }
  }, []);

  const goToScene = useCallback(
    (nextIndex: number) => {
      const normalized = (nextIndex + scenes.length) % scenes.length;
      if (normalized === activeIndex || isAnimating) return;

      const targetScene = scenes[normalized];

      if (prefersReduced.current) {
        setPrevBg(targetScene.themeBg);
        setActiveIndex(normalized);
        return;
      }

      setIsAnimating(true);
      const exitTl = gsap.timeline({
        onComplete: () => {
          setPrevBg(scenes[activeIndex].themeBg);
          setActiveIndex(normalized);

          if (wipeRef.current) {
            gsap.fromTo(
              wipeRef.current,
              { clipPath: 'circle(0% at 50% 48%)', backgroundColor: targetScene.themeBg },
              {
                clipPath: 'circle(150% at 50% 48%)',
                duration: 0.85,
                ease: 'power3.inOut',
              }
            );
          }

          requestAnimationFrame(() => animateEntrance());
        },
      });

      if (plateRef.current) {
        exitTl.to(
          plateRef.current,
          { rotation: 110, scale: 0.65, opacity: 0, duration: 0.36, ease: 'power2.in' },
          0
        );
      }

      const lines = copyRef.current?.querySelectorAll('.hero-line');
      if (lines && lines.length) {
        exitTl.to(lines, { y: -14, opacity: 0, duration: 0.25, stagger: 0.03 }, 0);
      }

      const letters = wordRef.current?.querySelectorAll('.hero-letter');
      if (letters && letters.length) {
        exitTl.to(letters, { yPercent: -60, opacity: 0, duration: 0.25, stagger: 0.02 }, 0);
      }
    },
    [activeIndex, animateEntrance, isAnimating, scenes]
  );

  // Initial entrance
  useEffect(() => {
    animateEntrance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Autoplay interval
  useEffect(() => {
    if (!autoplay) return;
    const timer = window.setInterval(() => {
      goToScene(activeIndex + 1);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [activeIndex, autoplay, goToScene]);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key === 'ArrowRight') goToScene(activeIndex + 1);
      if (e.key === 'ArrowLeft') goToScene(activeIndex - 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, goToScene]);

  // Mouse parallax on floating ingredients
  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (prefersReduced.current || !rootRef.current) return;
    const rect = rootRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    const items = rootRef.current.querySelectorAll('.hero-ingredient');
    items.forEach((el, idx) => {
      const factor = (idx % 2 === 0 ? 1 : -1) * 20;
      gsap.to(el, {
        x: nx * factor,
        y: ny * factor,
        duration: 0.6,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    });
  };

  return (
    <section
      ref={rootRef}
      onMouseMove={handleMouseMove}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null) return;
        const diff = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
        if (Math.abs(diff) > 48) {
          goToScene(diff < 0 ? activeIndex + 1 : activeIndex - 1);
        }
        touchStartX.current = null;
      }}
      style={{ backgroundColor: prevBg }}
      className="relative min-h-[calc(100svh-44px)] w-full overflow-hidden text-white flex flex-col justify-between pt-20 pb-8 px-5 md:px-10 lg:px-14"
      aria-label="Featured surplus food scenes"
    >
      {/* Circular color wipe layer */}
      <div
        ref={wipeRef}
        style={{ backgroundColor: current.themeBg }}
        className="pointer-events-none absolute inset-0 z-0"
      />

      {/* Subtle radial depth glow behind plate */}
      <div
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background: `radial-gradient(circle at 50% 48%, rgba(255,255,255,0.14) 0%, rgba(0,0,0,0.0) 46%, rgba(0,0,0,0.28) 100%)`,
        }}
      />

      <FloatingIngredients ingredients={current.ingredients} accentHex={current.accentHex} />

      {/* Top scene caption bar */}
      <div className="relative z-30 flex items-center justify-between gap-4 text-xs md:text-sm text-white/85">
        <div className="flex items-center gap-2 font-medium">
          <span>{current.restaurantName}</span>
          <span aria-hidden="true">·</span>
          <span>{current.area}</span>
        </div>
        <div className="flex items-center gap-4">
          <span className="font-mono-num text-white/80">
            {String(activeIndex + 1).padStart(2, '0')} / {String(scenes.length).padStart(2, '0')}
          </span>
          <button
            type="button"
            onClick={() => setAutoplay((a) => !a)}
            aria-label={autoplay ? 'Pause hero autoplay' : 'Play hero autoplay'}
            className="inline-flex items-center gap-1.5 text-white/80 hover:text-white transition-colors cursor-pointer"
          >
            {autoplay ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{autoplay ? 'Pause' : 'Play'}</span>
          </button>
        </div>
      </div>

      {/* Center Stage: HUGE word behind circular spinning food plate */}
      <div className="relative z-20 flex-1 flex items-center justify-center my-4 md:my-2">
        {/* Giant condensed display word behind the plate */}
        <div
          ref={wordRef}
          className="absolute inset-0 flex items-center justify-center overflow-hidden pointer-events-none select-none"
          aria-hidden="true"
        >
          <span
            className="font-display font-bold uppercase tracking-tight leading-none text-white/90 whitespace-nowrap"
            style={{ fontSize: 'clamp(5.2rem, 19vw, 17.5rem)' }}
          >
            {current.heroWord.split('').map((ch, i) => (
              <span key={`${current.id}-${i}`} className="hero-letter inline-block">
                {ch}
              </span>
            ))}
          </span>
        </div>

        {/* Left / Right arrows on desktop */}
        <button
          type="button"
          onClick={() => goToScene(activeIndex - 1)}
          aria-label="Previous food scene"
          className="hidden md:flex absolute left-0 top-1/2 -translate-y-1/2 z-30 w-12 h-12 items-center justify-center rounded-full border border-white/25 bg-black/15 text-white hover:bg-white hover:text-[#141715] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        {/* Central Circular Plate */}
        <div
          ref={plateRef}
          onClick={() => onOrderScene(current)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOrderScene(current);
            }
          }}
          className="relative z-20 w-[260px] h-[260px] sm:w-[320px] sm:h-[320px] md:w-[380px] md:h-[380px] lg:w-[430px] lg:h-[430px] rounded-full p-2 cursor-pointer group"
          style={{
            boxShadow: '0 32px 80px rgba(0,0,0,0.45)',
            background: `linear-gradient(145deg, rgba(255,255,255,0.28), rgba(255,255,255,0.06))`,
          }}
          aria-label={`View details for ${current.title}`}
        >
          <div className="w-full h-full rounded-full overflow-hidden bg-black/20">
            <FoodImage
              src={current.imageUrl}
              alt={current.title}
              fallbackBg={current.themeBg}
              className="w-full h-full object-cover scale-105 group-hover:scale-110 transition-transform duration-500"
            />
          </div>
          {/* Floating price dial */}
          <div
            className="absolute -bottom-2 -right-2 md:bottom-4 md:-right-4 px-4 py-2.5 rounded-full text-[#141715] shadow-xl flex flex-col items-center justify-center"
            style={{ backgroundColor: current.accentHex }}
          >
            <span className="font-mono-num text-base md:text-lg font-bold leading-none">
              {formatINR(current.discountPrice)}
            </span>
            <span className="text-[11px] font-semibold line-through opacity-75 leading-tight font-mono-num">
              {formatINR(current.originalPrice)}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => goToScene(activeIndex + 1)}
          aria-label="Next food scene"
          className="hidden md:flex absolute right-0 top-1/2 -translate-y-1/2 z-30 w-12 h-12 items-center justify-center rounded-full border border-white/25 bg-black/15 text-white hover:bg-white hover:text-[#141715] transition-colors cursor-pointer"
        >
          <ArrowRight className="w-5 h-5" />
        </button>
      </div>

      {/* Bottom Copy, Primary Action & Scene Thumbnails */}
      <div className="relative z-30 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div ref={copyRef} className="max-w-xl">
          <div className="hero-line flex flex-wrap items-center gap-2 text-xs md:text-sm text-white/85 mb-2">
            <span className="font-semibold" style={{ color: current.accentHex }}>
              {discountPct}% Off Surplus
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {current.pickupWindow}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{current.quantityLeft} left</span>
          </div>

          <h1
            className="hero-line text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-white mb-2"
            style={{ textWrap: 'balance' }}
          >
            {current.title}
          </h1>

          <p className="hero-line text-sm md:text-base text-white/80 leading-relaxed mb-5 max-w-lg">
            {current.subtitle}
          </p>

          <div className="hero-line flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onOrderScene(current)}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-[#141715] rounded-full hover:brightness-105 transition-all cursor-pointer whitespace-nowrap shrink-0"
              style={{ backgroundColor: current.accentHex }}
            >
              <span>Rescue for {formatINR(current.discountPrice)}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onExploreDeals}
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white border border-white/30 rounded-full hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-4 h-4" />
              Browse live deals
            </button>

            {onOpenPortals && (
              <button
                type="button"
                onClick={onOpenPortals}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-white/15 border border-white/25 rounded-full hover:bg-white/25 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Login Portal
              </button>
            )}
          </div>
        </div>

        {/* Thumbnails + Mobile arrows */}
        <div className="flex items-center gap-3 overflow-x-auto pb-1">
          <div className="flex md:hidden items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => goToScene(activeIndex - 1)}
              aria-label="Previous food scene"
              className="w-10 h-10 flex items-center justify-center rounded-full border border-white/25 bg-black/20 text-white cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => goToScene(activeIndex + 1)}
              aria-label="Next food scene"
              className="w-10 h-10 flex items-center justify-center rounded-full border border-white/25 bg-black/20 text-white cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {scenes.map((scene, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => goToScene(idx)}
                  aria-label={`Switch to ${scene.title}`}
                  className={`relative w-12 h-12 md:w-14 md:h-14 rounded-full overflow-hidden transition-all duration-300 cursor-pointer shrink-0 ${
                    active ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-black/30' : 'opacity-65 hover:opacity-100'
                  }`}
                >
                  <FoodImage
                    src={scene.imageUrl}
                    alt={scene.title}
                    fallbackBg={scene.themeBg}
                    className="w-full h-full object-cover"
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
