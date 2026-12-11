/**
 * Daily Pigeon icon set: cartoon line icons, 24×24, ~2px rounded strokes in currentColor
 * (a few use a soft currentColor tint fill). Use instead of emoji in UI chrome.
 */
import type { ReactNode, SVGProps } from 'react';

export type IconName =
  | 'share'
  | 'settings'
  | 'back'
  | 'close'
  | 'play'
  | 'replay'
  | 'infinity'
  | 'sound'
  | 'mute'
  | 'trophy'
  | 'flame'
  | 'calendar'
  | 'clock'
  | 'chart'
  | 'check'
  | 'sparkle'
  | 'home'
  | 'crown'
  | 'wing'
  | 'compass'
  | 'roof'
  | 'star'
  | 'bread'
  | 'drop'
  | 'egg'
  | 'flag'
  | 'target'
  | 'info';

const TINT = { fill: 'currentColor', fillOpacity: 0.18 } as const;

const PATHS: Record<IconName, ReactNode> = {
  share: (
    <>
      <path d="M12 15V4" />
      <path d="M8 8l4-4 4 4" />
      <path d="M7 11H6a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="6.5" {...TINT} />
      <circle cx="12" cy="12" r="2.5" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
        <path key={a} d="M12 2.5v3" transform={`rotate(${a} 12 12)`} />
      ))}
    </>
  ),
  back: (
    <>
      <path d="M19 12H5" />
      <path d="M11 6l-6 6 6 6" />
    </>
  ),
  close: (
    <>
      <path d="M6 6l12 12" />
      <path d="M18 6L6 18" />
    </>
  ),
  play: <path d="M8 5.5v13a1 1 0 0 0 1.5.9l10-6.5a1 1 0 0 0 0-1.7l-10-6.5A1 1 0 0 0 8 5.5z" {...TINT} />,
  replay: (
    <>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
      <path d="M4 4v4h4" />
    </>
  ),
  infinity: <path d="M12 12c-2-2.7-3.6-4-5.5-4a4 4 0 0 0 0 8c1.9 0 3.5-1.3 5.5-4zm0 0c2 2.7 3.6 4 5.5 4a4 4 0 0 0 0-8c-1.9 0-3.5 1.3-5.5 4z" />,
  sound: (
    <>
      <path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" {...TINT} />
      <path d="M15.5 9a4 4 0 0 1 0 6" />
      <path d="M18 6.5a7.5 7.5 0 0 1 0 11" />
    </>
  ),
  mute: (
    <>
      <path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" {...TINT} />
      <path d="M16 9.5l5 5" />
      <path d="M21 9.5l-5 5" />
    </>
  ),
  trophy: (
    <>
      <path d="M7 4h10v5a5 5 0 0 1-10 0z" {...TINT} />
      <path d="M7 6H4.5v1.5A3 3 0 0 0 7.5 10.5" />
      <path d="M17 6h2.5v1.5a3 3 0 0 1-3 3" />
      <path d="M12 14v3" />
      <path d="M8.5 20h7l-1-3h-5z" />
    </>
  ),
  flame: <path d="M12 3c.6 3 5.5 5.2 5.5 10.2a5.5 5.5 0 0 1-11 0c0-2.6 1.4-4.4 2.6-5.4.2 1.6.9 2.7 2 3.2-.2-3.1-.2-5.6.9-8z" {...TINT} />,
  calendar: (
    <>
      <rect x="4" y="5.5" width="16" height="14.5" rx="3" />
      <path d="M4 10h16" />
      <path d="M8.5 3.5v4M15.5 3.5v4" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="13" r="7.5" {...TINT} />
      <path d="M12 9.5V13l2.5 2" />
      <path d="M10 3h4" />
    </>
  ),
  chart: (
    <>
      <path d="M4 20h16" />
      <rect x="5.5" y="12" width="3" height="5" rx="1" />
      <rect x="10.5" y="7" width="3" height="10" rx="1" {...TINT} />
      <rect x="15.5" y="10" width="3" height="7" rx="1" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  sparkle: (
    <>
      <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" {...TINT} />
      <path d="M18.5 16v4M16.5 18h4" />
    </>
  ),
  home: (
    <>
      <path d="M4 11l8-6.5 8 6.5" />
      <path d="M6 9.5V19a1 1 0 0 0 1 1h3.5v-5h3v5H17a1 1 0 0 0 1-1V9.5" />
    </>
  ),
  crown: <path d="M4 8l4 4 4-6 4 6 4-4-1.5 10h-13z" {...TINT} />,
  wing: (
    <>
      <path d="M4 15c3-7 9-10 16-10-1 4-3 7-6 8.5 1.5.2 2.5 0 3.5-.5-2 3.5-6 5-9.5 4.5L4 19z" {...TINT} />
      <path d="M9 14.5c2-1 4-3 5.5-5" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" {...TINT} />
    </>
  ),
  roof: (
    <>
      <path d="M3.5 12L12 5l8.5 7" />
      <path d="M6 10.5V19h12v-8.5" />
      <path d="M15.5 6.5V4h2v4.3" />
      <rect x="10" y="13.5" width="4" height="5.5" rx="1" {...TINT} />
    </>
  ),
  star: <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z" {...TINT} />,
  bread: (
    <>
      <path d="M5 11.5A3.5 3.5 0 0 1 7 5h10a3.5 3.5 0 0 1 2 6.5V19a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z" {...TINT} />
      <path d="M9 9.5l1 1M13 9l1 1" />
    </>
  ),
  drop: <path d="M12 3.5c3 4 6 7.2 6 10.5a6 6 0 0 1-12 0c0-3.3 3-6.5 6-10.5z" {...TINT} />,
  flag: (
    <>
      <path d="M7 21V4" />
      <path d="M7 4.5h10l-2.5 3.5L17 11.5H7" {...TINT} />
      <path d="M4 21h8" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" {...TINT} />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" {...TINT} />
      <path d="M12 11v5.5" />
      <circle cx="12" cy="7.75" r=".6" fill="currentColor" />
    </>
  ),
  egg: (
    <>
      <path d="M12 3.5c3.5 0 6.5 5.5 6.5 10a6.5 6.5 0 0 1-13 0c0-4.5 3-10 6.5-10z" {...TINT} />
      <path d="M8.5 13l2 1.5 1.5-2 1.5 2 2-1.5" />
    </>
  ),
};

interface Props extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  size?: number;
  /** Accessible label; omitted → decorative (aria-hidden). */
  label?: string;
}

export function Icon({ name, size = 24, label, className = '', strokeWidth = 2.25, ...rest }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`icon ${className}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}

export const ICON_NAMES = Object.keys(PATHS) as IconName[];
