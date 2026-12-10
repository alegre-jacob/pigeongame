/** Original geometric pigeon mark + wordmark. */

export function PigeonMark({ size = 56, className = '' }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <g stroke="#1F2544" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
        {/* feet */}
        <path d="M29 51 v6 M37 51 v6" stroke="#FF6B5B" strokeWidth="3.5" />
        <path d="M26 57.5 h6 M34 57.5 h6" stroke="#FF6B5B" strokeWidth="3" />
        {/* tail */}
        <path d="M47 37 L61 29 L59 46 Z" fill="#8F95C6" />
        {/* body */}
        <ellipse cx="34" cy="40" rx="18" ry="13.5" fill="#BCC1E6" />
        {/* wing */}
        <path d="M30 37 Q41 29 51 38 Q43 48 31 44 Q28 41 30 37 Z" fill="#8F95C6" />
        <path d="M36 40 h8 M37 44 h6" stroke="#6E74A8" strokeWidth="2" />
        {/* head */}
        <circle cx="22" cy="23" r="11" fill="#BCC1E6" />
      </g>
      {/* iridescent neck */}
      <path d="M14 30 Q22 37 31 30" fill="none" stroke="#1FB5A6" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M17 33.5 Q23 38 29 33.5" fill="none" stroke="#8B6CFF" strokeWidth="3" strokeLinecap="round" />
      {/* beak */}
      <path d="M11.5 22.5 L4.5 25.5 L11.5 27.5 Z" fill="#FFC23C" stroke="#1F2544" strokeWidth="2" strokeLinejoin="round" />
      {/* eye + cheek */}
      <circle cx="19.5" cy="21" r="3.8" fill="#fff" stroke="#1F2544" strokeWidth="2" />
      <circle cx="18.8" cy="21" r="1.8" fill="#1F2544" />
      <circle cx="18.2" cy="20.2" r="0.6" fill="#fff" />
      <circle cx="26" cy="27" r="2" fill="#FF6B5B" opacity="0.55" />
    </svg>
  );
}

export function PigeonLogo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const px = size === 'lg' ? 72 : size === 'sm' ? 36 : 52;
  return (
    <div className={`logo logo-${size}`}>
      <PigeonMark size={px} className="logo-mark" />
      <div className="logo-word">
        <span className="logo-daily">Daily</span>
        <span className="logo-pigeon">Pigeon</span>
      </div>
    </div>
  );
}
