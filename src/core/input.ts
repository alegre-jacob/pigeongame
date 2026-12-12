/**
 * Unified mouse + touch + pen input via Pointer Events.
 * Coordinates are in CSS pixels relative to the target element's top-left.
 */

export interface PointerPoint {
  x: number;
  y: number;
  /** ms timestamp (performance.now()) */
  t: number;
}

export interface DragHandlers {
  onDown?(p: PointerPoint, e: PointerEvent): void;
  onMove?(p: PointerPoint, e: PointerEvent): void;
  onUp?(p: PointerPoint, e: PointerEvent): void;
  onCancel?(e: PointerEvent): void;
}

/**
 * Attach single-pointer drag handling to `el`. Only the first active pointer is tracked
 * (extra fingers are ignored). Disables browser panning/zooming on the element.
 * Returns a detach function.
 */
export function attachDrag(el: HTMLElement, h: DragHandlers): () => void {
  let active: number | null = null;
  const prevTouchAction = el.style.touchAction;
  el.style.touchAction = 'none';

  const pt = (e: PointerEvent): PointerPoint => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() };
  };

  const down = (e: PointerEvent) => {
    // a mouse has one pointer, so a new press means the old one ended without us hearing about it
    if (active !== null && e.pointerType === 'mouse') active = null;
    if (active !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    active = e.pointerId;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    e.preventDefault();
    h.onDown?.(pt(e), e);
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== active) return;
    e.preventDefault();
    h.onMove?.(pt(e), e);
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== active) return;
    active = null;
    h.onUp?.(pt(e), e);
  };
  const cancel = (e: PointerEvent) => {
    if (e.pointerId !== active) return;
    active = null;
    h.onCancel?.(e);
  };
  const noCtx = (e: Event) => e.preventDefault();

  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('lostpointercapture', cancel);
  el.addEventListener('contextmenu', noCtx);
  return () => {
    el.removeEventListener('pointerdown', down);
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', cancel);
    el.removeEventListener('lostpointercapture', cancel);
    el.removeEventListener('contextmenu', noCtx);
    el.style.touchAction = prevTouchAction;
  };
}
