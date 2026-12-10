import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { haptic } from '../../core/audio';

export type ButtonVariant = 'coral' | 'teal' | 'sun' | 'sky' | 'grape' | 'white' | 'ghost';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  block?: boolean;
  icon?: ReactNode;
}

/** Chunky pill button with a hard drop shadow that compresses on press. */
export function Button({ variant = 'coral', size = 'md', block, icon, className = '', children, onClick, type = 'button', ...rest }: Props) {
  return (
    <button
      type={type}
      className={`btn btn-${variant} btn-${size}${block ? ' btn-block' : ''} ${className}`}
      onClick={(e) => {
        haptic(8);
        onClick?.(e);
      }}
      {...rest}
    >
      {icon != null && <span className="btn-icon" aria-hidden="true">{icon}</span>}
      {children}
    </button>
  );
}

/** Small round icon button (mute, close…). */
export function IconButton({ className = '', children, onClick, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={`icon-btn ${className}`}
      onClick={(e) => {
        haptic(8);
        onClick?.(e);
      }}
      {...rest}
    >
      {children}
    </button>
  );
}
