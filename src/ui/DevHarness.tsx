import { useEffect, useRef, useState } from 'react';
import { gameById } from '../games/registry';
import type { HudState } from '../core/types';

/**
 * Standalone game test page: /?game=<id>&seed=<n>
 * Mounts one game full-screen with a bare HUD and shows the final score.
 */
export default function DevHarness({ id, seed }: { id: string; seed: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [hud, setHud] = useState<HudState>({});
  const [result, setResult] = useState<string | null>(null);
  const meta = gameById(id);

  useEffect(() => {
    if (!meta || !ref.current) return;
    let unmount: (() => void) | undefined;
    let cancelled = false;
    meta.load().then((mod) => {
      if (cancelled || !ref.current) return;
      unmount = mod.mount(ref.current, {
        seed,
        onHud: (h) => setHud((p) => ({ ...p, ...h })),
        onFinish: (score, detail) => {
          console.log('[harness] finish', score, detail);
          setResult(`${meta.formatScore(score)}${detail?.summary ? ' — ' + detail.summary : ''}`);
        },
      });
    });
    return () => {
      cancelled = true;
      unmount?.();
    };
  }, [meta, seed]);

  if (!meta) return <p style={{ padding: 16 }}>Unknown game "{id}"</p>;
  return (
    <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', gap: 12, padding: '8px 16px', fontFamily: 'var(--font-display)', fontWeight: 600 }}>
        <span>{meta.name}</span>
        <span>{hud.score}</span>
        <span>{hud.timeLeft != null ? `${Math.ceil(hud.timeLeft)}s` : ''}</span>
        <span style={{ color: 'var(--ink-soft)' }}>{hud.status}</span>
      </div>
      <div ref={ref} style={{ position: 'relative', flex: 1, overflow: 'hidden' }} />
      {result && (
        <div data-testid="result" style={{ padding: 16, background: 'var(--sun)', fontFamily: 'var(--font-display)', fontWeight: 600 }}>
          Finished: {result}
        </div>
      )}
    </div>
  );
}
