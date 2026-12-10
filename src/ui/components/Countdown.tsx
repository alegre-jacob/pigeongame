import { useEffect, useRef, useState } from 'react';
import { msToNextUtcMidnight } from '../../services/dates';

function fmt(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h, m, sec].map((v) => String(v).padStart(2, '0')).join(':');
}

/** Live HH:MM:SS countdown to the next UTC midnight. Calls onZero once when it rolls over. */
export function Countdown({ label = 'Next pigeon in', onZero }: { label?: string; onZero?: () => void }) {
  const [ms, setMs] = useState(() => msToNextUtcMidnight());
  const cb = useRef(onZero);
  cb.current = onZero;
  useEffect(() => {
    let last = msToNextUtcMidnight();
    const id = setInterval(() => {
      const now = msToNextUtcMidnight();
      // When we pass midnight the remaining time jumps back up to ~24h.
      if (now > last + 1000) cb.current?.();
      last = now;
      setMs(now);
    }, 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="countdown">
      <span className="countdown-label">{label}</span>
      <span className="countdown-time">{fmt(ms)}</span>
    </div>
  );
}
