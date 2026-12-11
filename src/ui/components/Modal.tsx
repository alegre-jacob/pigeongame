import { useEffect, useRef, type ReactNode } from 'react';
import { uiTap } from '../sound';

interface Props {
  open: boolean;
  title: string;
  /** Optional content above the title (e.g. a big icon). */
  header?: ReactNode;
  /** Extra class on the dialog card. */
  className?: string;
  children?: ReactNode;
  actions: ReactNode;
  onClose: () => void;
}

/** In-app confirm dialog (never window.confirm). */
export function Modal({ open, title, header, className = '', children, actions, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        uiTap('back');
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onPointerDown={(e) => {
        if (e.target !== e.currentTarget) return;
        uiTap('back');
        onClose();
      }}>
      <div ref={ref} className={`modal card ${className}`} role="dialog" aria-modal="true" aria-labelledby="modal-title">
        {header}
        <h2 id="modal-title" className="modal-title">
          {title}
        </h2>
        {children && <div className="modal-body">{children}</div>}
        <div className="modal-actions">{actions}</div>
      </div>
    </div>
  );
}
