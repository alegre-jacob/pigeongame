import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { uiTap, type TapSound } from '../sound';

export type ButtonVariant = 'coral' | 'teal' | 'sun' | 'sky' | 'grape' | 'white' | 'ghost';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  block?: boolean;
  icon?: ReactNode;
  /** Tap sound: 'click' (default), 'back' for back/cancel, 'none' when the handler plays its own. */
  sound?: TapSound;
}

/** Chunky pill button with a hard drop shadow that compresses on press. Plays a tap sound + haptic. */
export function Button({ variant = 'coral', size = 'md', block, icon, sound = 'click', className = '', children, onClick, type = 'button', ...rest }: Props) {
  return (
    <button
      type={type}
      className={`btn btn-${variant} btn-${size}${block ? ' btn-block' : ''} ${className}`}
      onClick={(e) => {
        uiTap(sound);
        onClick?.(e);
      }}
      {...rest}
    >
      {icon != null && (
        <span className="btn-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      {children}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  sound?: TapSound;
}

/** Small round icon button (mute, close…). */
export function IconButton({ className = '', sound = 'click', children, onClick, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      className={`icon-btn ${className}`}
      onClick={(e) => {
        uiTap(sound);
        onClick?.(e);
      }}
      {...rest}
    >
      {children}
    </button>
  );
}
