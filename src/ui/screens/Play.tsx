import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameDetail, GameMeta, HudState } from '../../core/types';
import { haptic } from '../../core/audio';
import { Button, IconButton } from '../components/Button';
import { Modal } from '../components/Modal';
import { ProgressPips } from '../components/ProgressPips';
import { Icon } from '../components/Icon';
import { GameIcon } from '../components/GameIcon';

/** How long to let the game's own end animation play before moving on. */
export const FINISH_DELAY_MS = 1200;

interface Props {
  meta: GameMeta;
  index: number;
  total: number;
  done: boolean[];
  seed: number;
  onFinish: (score: number, detail?: GameDetail) => void;
  onQuit: () => void;
  /** Endless mode: hide daily progress pips. */
  endless?: boolean;
}

function fmtClock(s: number): string {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

const sameHud = (a: HudState, b: HudState) => a.score === b.score && a.status === b.status && a.timeLeft === b.timeLeft;

export function Play({ meta, index, total, done, seed, onFinish, onQuit, endless }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [hud, setHud] = useState<HudState>({});
  const [loadError, setLoadError] = useState(false);
  const [finished, setFinished] = useState(false);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Survives StrictMode's mount → unmount → mount, so a finish is only ever counted once.
  const finishedRef = useRef(false);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let cancelled = false;
    let unmount: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setLoadError(false);
    setFinished(false);

    meta
      .load()
      .then((mod) => {
        if (cancelled) return;
        el.replaceChildren();
        unmount = mod.mount(el, {
          seed,
          onHud: (h) => {
            if (cancelled) return;
            setHud((prev) => {
              const next = { ...prev, ...h };
              return sameHud(prev, next) ? prev : next;
            });
          },
          onFinish: (score, detail) => {
            if (cancelled || finishedRef.current) return;
            finishedRef.current = true;
            setFinished(true);
            haptic(20);
            timer = setTimeout(() => {
              timer = undefined;
              onFinishRef.current(Number(score) || 0, detail);
            }, FINISH_DELAY_MS);
          },
        });
      })
      .catch((e) => {
        console.error('[play] failed to load game', e);
        if (!cancelled) setLoadError(true);
      });

    return () => {
      cancelled = true;
      if (timer) {
        // The hand-off never happened (effect re-ran mid-delay): let the next mount finish again.
        clearTimeout(timer);
        finishedRef.current = false;
      }
      try {
        unmount?.();
      } catch (e) {
        console.error('[play] unmount failed', e);
      }
      el.replaceChildren();
    };
  }, [meta, seed, attempt]);

  const closeModal = useCallback(() => setConfirmQuit(false), []);
  const t = hud.timeLeft;
  const urgent = t != null && t <= 10 && t > 0 && !finished;

  return (
    <div className="screen play">
      <header className="play-bar">
        <div className="play-bar-row">
          <IconButton aria-label="Quit game" className="quit-btn" sound="back" onClick={() => setConfirmQuit(true)} disabled={finished}>
            <Icon name="close" size={20} strokeWidth={2.75} />
          </IconButton>
          <div className="play-title">
            <GameIcon id={meta.id} size={24} /> {meta.name}
          </div>
          {endless ? <span className="bar-spacer" /> : <ProgressPips total={total} current={index} done={done} size="sm" />}
        </div>
        <div className="hud">
          <div className="hud-score" aria-label="Score">
            {hud.score ?? '—'}
          </div>
          <div className="hud-status">{hud.status ?? ''}</div>
          {t != null && (
            <div className={`hud-timer${urgent ? ' urgent' : ''}`} aria-label="Time left">
              <Icon name="clock" size={18} /> {fmtClock(t)}
            </div>
          )}
        </div>
      </header>

      <div className="play-stage">
        <div ref={host} className="play-host" />
        {loadError && (
          <div className="play-overlay">
            <p>Couldn't load {meta.name}. Check your connection.</p>
            <Button variant="sun" onClick={() => setAttempt((a) => a + 1)}>
              Try again
            </Button>
          </div>
        )}
      </div>

      <Modal
        open={confirmQuit}
        title="Quit this game?"
        onClose={closeModal}
        actions={
          <>
            <Button variant="white" sound="back" onClick={closeModal}>
              Keep playing
            </Button>
            <Button variant="coral" sound="back" onClick={onQuit}>
              Quit
            </Button>
          </>
        }
      >
        {endless ? `This round won't be saved.` : `No penalty. This round won't count, and ${meta.name} restarts from the beginning next time.`}
      </Modal>
    </div>
  );
}
