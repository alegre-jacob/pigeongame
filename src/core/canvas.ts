/** DPR-aware canvas that fills its container, plus a RAF loop helper. */

export interface Stage {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** Size in CSS pixels. Draw in CSS px; the DPR transform is already applied. */
  width: number;
  height: number;
  dpr: number;
  /** Register a resize callback (called after width/height update). */
  onResize(cb: (w: number, h: number) => void): void;
  destroy(): void;
}

export function createStage(container: HTMLElement): Stage {
  const canvas = document.createElement('canvas');
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.touchAction = 'none';
  container.appendChild(canvas);
  const ctx = canvas.getContext('2d')!;
  const cbs: ((w: number, h: number) => void)[] = [];

  const stage: Stage = {
    canvas,
    ctx,
    width: 0,
    height: 0,
    dpr: 1,
    onResize: (cb) => cbs.push(cb),
    destroy: () => {
      ro.disconnect();
      canvas.remove();
    },
  };

  const fit = () => {
    const r = container.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    stage.width = Math.max(1, Math.round(r.width));
    stage.height = Math.max(1, Math.round(r.height));
    stage.dpr = dpr;
    canvas.width = Math.round(stage.width * dpr);
    canvas.height = Math.round(stage.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cbs.forEach((cb) => cb(stage.width, stage.height));
  };
  const ro = new ResizeObserver(fit);
  ro.observe(container);
  fit();
  return stage;
}

/**
 * Run `frame(dt, now)` every animation frame. dt is seconds, clamped to 1/20s so a
 * backgrounded tab doesn't explode physics. Returns stop().
 */
export function startLoop(frame: (dt: number, now: number) => void): () => void {
  let raf = 0;
  let last = performance.now();
  let running = true;
  const tick = (now: number) => {
    if (!running) return;
    const dt = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    frame(dt, now);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => {
    running = false;
    cancelAnimationFrame(raf);
  };
}
