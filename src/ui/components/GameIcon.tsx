/**
 * Per-game identity mark. Single swap point: when the real game logos land, replace the
 * placeholder marks below (keep the `id`/`size` API) and every screen updates.
 */
import type { ReactNode } from 'react';

const INK = '#1F2544';

const MARKS: Record<string, ReactNode> = {
  // 2×2 letter grid with a traced path
  wordhunt: (
    <>
      <rect x="5" y="5" width="10" height="10" rx="3" fill="#FFFFFF" />
      <rect x="17" y="5" width="10" height="10" rx="3" fill="#FFC23C" />
      <rect x="5" y="17" width="10" height="10" rx="3" fill="#FFC23C" />
      <rect x="17" y="17" width="10" height="10" rx="3" fill="#FFFFFF" />
      <path d="M22 10 L10 22" stroke="#FF6B5B" strokeWidth="3" />
    </>
  ),
  // three tilted letter tiles
  anagrams: (
    <>
      <rect x="3.5" y="11" width="9" height="11" rx="2.5" fill="#FFFFFF" transform="rotate(-10 8 16.5)" />
      <rect x="11.5" y="9" width="9" height="11" rx="2.5" fill="#FFC23C" />
      <rect x="19.5" y="11" width="9" height="11" rx="2.5" fill="#FFFFFF" transform="rotate(10 24 16.5)" />
    </>
  ),
  // flag on a putting green
  minigolf: (
    <>
      <ellipse cx="16" cy="24" rx="12" ry="4.5" fill="#58C46B" />
      <ellipse cx="18" cy="24" rx="2" ry="1" fill={INK} stroke="none" />
      <path d="M18 24 V5" fill="none" />
      <path d="M18 5 L27 8.5 L18 12 Z" fill="#FF6B5B" />
      <circle cx="9" cy="23" r="2.2" fill="#FFFFFF" />
    </>
  ),
  // target with an arrow
  archery: (
    <>
      <circle cx="15" cy="17" r="11" fill="#FFFFFF" />
      <circle cx="15" cy="17" r="7" fill="#FF6B5B" />
      <circle cx="15" cy="17" r="3" fill="#FFC23C" />
      <path d="M15 17 L27 5" fill="none" />
      <path d="M24 4 L28 4 L28 8" fill="none" />
    </>
  ),
  // 8-ball
  pool: (
    <>
      <circle cx="16" cy="16" r="12" fill={INK} />
      <circle cx="18" cy="13" r="5.5" fill="#FFFFFF" stroke="none" />
      <circle cx="18" cy="11.3" r="1.6" fill="none" strokeWidth="1.6" />
      <circle cx="18" cy="14.8" r="1.9" fill="none" strokeWidth="1.6" />
    </>
  ),
  // hoop with net
  basketball: (
    <>
      <rect x="6" y="3.5" width="20" height="12" rx="2.5" fill="#FFFFFF" />
      <ellipse cx="16" cy="15.5" rx="7" ry="2" fill="none" stroke="#FF6B5B" />
      <path d="M9.5 16 L12 27 M22.5 16 L20 27 M13 16.5 L14.5 27 M19 16.5 L17.5 27 M11 21.5 H21" fill="none" strokeWidth="2" />
    </>
  ),
  // dart
  darts: (
    <>
      <circle cx="12" cy="20" r="9" fill="#FFFFFF" />
      <circle cx="12" cy="20" r="4" fill="#58C46B" />
      <path d="M12 20 L25 7" fill="none" />
      <path d="M22 5 L27 5 L27 10 L24 10 L22 8 Z" fill="#8B6CFF" />
    </>
  ),
};

const FALLBACK = (
  <path d="M16 4.5l3.4 7 7.6 1.1-5.5 5.3 1.3 7.6L16 21.9l-6.8 3.6 1.3-7.6L5 12.6l7.6-1.1z" fill="#FFC23C" />
);

export function GameIcon({ id, size = 32, className = '' }: { id: string; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className={`game-icon ${className}`}
      aria-hidden="true"
      focusable="false"
      stroke={INK}
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {MARKS[id] ?? FALLBACK}
    </svg>
  );
}

export const hasGameMark = (id: string) => id in MARKS;
