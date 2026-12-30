import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';

const animatedScoreCache = new Map<string, number>();

interface CountUpScoreProps {
  value: number;
  animKey: string;
  className?: string;
}

function getStartValue(target: number, prev?: number): number {
  if (prev !== undefined) return prev;
  return Math.max(1, target - 2);
}

export function CountUpScore({ value, animKey, className = '' }: CountUpScoreProps) {
  const reducedMotion = useReducedMotion();
  const target = Math.round(value * 10) / 10;
  const cached = animatedScoreCache.get(animKey);
  const shouldAnimateInitial = !reducedMotion && cached !== target;

  const [display, setDisplay] = useState<number>(() =>
    shouldAnimateInitial ? getStartValue(target, cached) : target,
  );
  const [animateSlide] = useState<boolean>(shouldAnimateInitial);

  useEffect(() => {
    if (reducedMotion) {
      animatedScoreCache.set(animKey, target);
      setDisplay(target);
      return;
    }

    const prevCached = animatedScoreCache.get(animKey);
    if (prevCached === target) {
      setDisplay(target);
      return;
    }

    const from = getStartValue(target, prevCached);
    if (from === target) {
      animatedScoreCache.set(animKey, target);
      setDisplay(target);
      return;
    }

    const duration = prevCached !== undefined ? 340 : 460;
    const startTime = performance.now();
    let rafId = 0;

    setDisplay(from);

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      if (progress >= 1) {
        setDisplay(target);
        animatedScoreCache.set(animKey, target);
        return;
      }
      setDisplay(from + (target - from) * eased);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [animKey, target, reducedMotion]);

  return (
    <motion.span
      initial={animateSlide ? { opacity: 0, y: 10 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {display.toFixed(1)}
    </motion.span>
  );
}
