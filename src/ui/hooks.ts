import { useEffect, useRef, useState } from 'react';

export function prefersReducedMotion(): boolean {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * Tween 0→1 over `ms` once `active` is true (after `delay`). Jumps straight to 1 under reduced motion.
 */
export function useTween(active: boolean, ms = 1000, delay = 0, ease = easeOutCubic): number {
  const [t, setT] = useState(() => (active && prefersReducedMotion() ? 1 : 0));
  const raf = useRef(0);
  useEffect(() => {
    if (!active) return;
    if (prefersReducedMotion()) {
      setT(1);
      return;
    }
    let start = 0;
    const timer = setTimeout(() => {
      const step = (now: number) => {
        if (!start) start = now;
        const k = Math.min(1, (now - start) / ms);
        setT(ease(k));
        if (k < 1) raf.current = requestAnimationFrame(step);
      };
      raf.current = requestAnimationFrame(step);
    }, delay);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf.current);
    };
  }, [active, ms, delay, ease]);
  return t;
}

/** Animated integer count-up toward `target`. */
export function useCountUp(target: number, ms = 1400, delay = 0, active = true): number {
  const t = useTween(active, ms, delay);
  return Math.round(target * t);
}
