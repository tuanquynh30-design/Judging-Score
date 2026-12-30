import { useEffect, useRef } from 'react';

const displayedScoreCache = new Map<string, number>();

interface CountUpScoreProps {
  value: number;
  animKey: string;
  decimals?: number;
  durationMs?: number;
  className?: string;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Lightweight requestAnimationFrame score counter.
 * Updates DOM textContent directly to avoid triggering React re-renders during the 5s animation.
 * Strictly presentational: never mutates underlying score or DB state.
 */
export function CountUpScore({
  value,
  animKey,
  decimals = 2,
  durationMs = 5000,
  className = '',
}: CountUpScoreProps) {
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const currentDisplayedRef = useRef<number>(
    displayedScoreCache.get(animKey) ?? Math.max(0, value - 2),
  );
  const lastKeyRef = useRef<string>(animKey);

  useEffect(() => {
    const el = spanRef.current;
    if (!el) return;

    const target = Number.isFinite(value) ? value : 0;

    if (lastKeyRef.current !== animKey) {
      lastKeyRef.current = animKey;
      const cachedForKey = displayedScoreCache.get(animKey);
      currentDisplayedRef.current =
        cachedForKey !== undefined ? cachedForKey : Math.max(0, target - 2);
    }

    if (prefersReducedMotion() || durationMs <= 0) {
      currentDisplayedRef.current = target;
      displayedScoreCache.set(animKey, target);
      el.textContent = target.toFixed(decimals);
      return;
    }

    const cached = displayedScoreCache.get(animKey);
    if (cached !== undefined && Math.abs(cached - target) < 0.0001) {
      currentDisplayedRef.current = target;
      el.textContent = target.toFixed(decimals);
      return;
    }

    // Start from the latest actually-displayed value so mid-flight updates transition smoothly
    const from = currentDisplayedRef.current;
    if (Math.abs(from - target) < 0.0001) {
      currentDisplayedRef.current = target;
      displayedScoreCache.set(animKey, target);
      el.textContent = target.toFixed(decimals);
      return;
    }

    const startTime = performance.now();
    let rafId = 0;
    let cancelled = false;

    el.textContent = from.toFixed(decimals);

    const tick = (now: number) => {
      if (cancelled) return;
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = easeOutCubic(progress);

      if (progress >= 1) {
        currentDisplayedRef.current = target;
        displayedScoreCache.set(animKey, target);
        el.textContent = target.toFixed(decimals);
        return;
      }

      const next = from + (target - from) * eased;
      currentDisplayedRef.current = next;
      el.textContent = next.toFixed(decimals);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [animKey, value, decimals, durationMs]);

  const initialText = (
    displayedScoreCache.get(animKey) !== undefined
      ? displayedScoreCache.get(animKey)!
      : prefersReducedMotion()
        ? value
        : Math.max(0, value - 2)
  ).toFixed(decimals);

  return (
    <span ref={spanRef} className={className}>
      {initialText}
    </span>
  );
}
