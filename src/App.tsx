import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import './ui/ui.css';
import type { GameDetail, GameMeta } from './core/types';
import { gameById } from './games/registry';
import { dailyLineup } from './core/rotation';
import { dayNumber, gameSeed, todayKey } from './core/seed';
import { overallScore } from './core/rank';
import { sfx } from './core/audio';
import {
  isComplete,
  liveStreak,
  loadRun,
  loadStreak,
  markStarted,
  nextIndex,
  recordDayComplete,
  recordRanking,
  recordRaw,
  saveRun,
  type RunState,
  type Streak,
} from './services/storage';
import { flushQueue, submitScore } from './services/scores';
import { ensureSession, supabase } from './services/supabase';
import { buildShareText, shareText, siteUrl } from './ui/share';
import { Toast, type ToastMsg } from './ui/components/Toast';
import { Home } from './ui/screens/Home';
import { Intro } from './ui/screens/Intro';
import { Play } from './ui/screens/Play';
import { GameResult } from './ui/screens/GameResult';
import { DailySummary } from './ui/screens/DailySummary';

type Screen =
  | { name: 'home' }
  | { name: 'intro'; index: number }
  | { name: 'play'; index: number; nonce: number }
  | { name: 'result'; index: number }
  | { name: 'summary' };

function initRun(day: string): RunState {
  const ids = dailyLineup(day).map((g) => g.id);
  return loadRun(day, ids, (id) => gameById(id) != null);
}

export default function App() {
  const [boot] = useState(() => {
    try {
      const day = todayKey();
      return { run: initRun(day), error: null as string | null };
    } catch (e) {
      return { run: null, error: String((e as Error)?.message ?? e) };
    }
  });
  if (!boot.run) {
    return (
      <div className="app-shell">
        <div className="screen center-msg">
          <h1>Daily Pigeon</h1>
          <p>Today's games aren't ready yet. ({boot.error})</p>
        </div>
      </div>
    );
  }
  return <Game initial={boot.run} />;
}

function Game({ initial }: { initial: RunState }) {
  const [run, setRunState] = useState<RunState>(initial);
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const [streak, setStreak] = useState<Streak>(loadStreak);
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const inflight = useRef(new Set<string>());
  const runRef = useRef(run);
  runRef.current = run;

  const day = run.day;
  const lineup = useMemo(() => run.lineup.map((id) => gameById(id)).filter((g): g is GameMeta => !!g), [run.lineup]);
  const done = run.results.map((r) => r != null);

  const setRun = useCallback((fn: (r: RunState) => RunState) => {
    const next = fn(runRef.current);
    if (next === runRef.current) return;
    runRef.current = next;
    saveRun(next);
    setRunState(next);
  }, []);

  const showToast = useCallback((text: string) => setToast({ id: Date.now(), text }), []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2000);
    return () => clearTimeout(id);
  }, [toast]);

  /** Submit + rank game i (deduped; safe to call repeatedly). */
  const rankGame = useCallback(
    (i: number) => {
      const r = runRef.current;
      const rec = r.results[i];
      const meta = gameById(r.lineup[i]);
      const key = `${r.day}:${i}`;
      if (!rec || rec.ranking || !meta || inflight.current.has(key)) return;
      inflight.current.add(key);
      submitScore(r.day, meta, rec.raw)
        .then((ranking) => {
          if (runRef.current.day === r.day) setRun((cur) => recordRanking(cur, i, ranking));
        })
        .finally(() => inflight.current.delete(key));
    },
    [setRun],
  );

  // Boot: warm the session, retry queued submissions, rank anything left unranked by a reload.
  useEffect(() => {
    if (supabase) {
      ensureSession()
        .then(() => flushQueue())
        .catch(() => {
          /* offline: queue stays for next time */
        });
    }
    runRef.current.results.forEach((r, i) => r && !r.ranking && rankGame(i));
  }, [rankGame, day]);

  // Day complete + fully ranked → streak & history (idempotent per day).
  const allRanked = run.results.every((r) => r?.ranking);
  useEffect(() => {
    if (!allRanked) return;
    const overall = overallScore(runRef.current.results.map((r) => r!.ranking!.percentile));
    setStreak(recordDayComplete(day, overall).streak);
  }, [allRanked, day]);

  /** New UTC day: only switch when the player is between games. */
  const rollover = useCallback(() => {
    const today = todayKey();
    if (today === runRef.current.day) return;
    try {
      const fresh = initRun(today);
      runRef.current = fresh;
      setRunState(fresh);
      setScreen({ name: 'home' });
      setStreak(loadStreak());
    } catch (e) {
      console.error('[app] rollover failed', e);
    }
  }, []);
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible' && (screen.name === 'home' || screen.name === 'summary')) rollover();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [screen.name, rollover]);

  // Guard: a result screen without a record (shouldn't happen) falls through to the next step.
  const orphanResult = screen.name === 'result' && !run.results[screen.index];
  useEffect(() => {
    if (orphanResult) goNextRef.current();
  }, [orphanResult]);

  // ---- navigation ----
  const goNext = useCallback(() => {
    const r = runRef.current;
    if (isComplete(r)) setScreen({ name: 'summary' });
    else setScreen({ name: 'intro', index: nextIndex(r) });
  }, []);

  const goNextRef = useRef(goNext);
  goNextRef.current = goNext;

  const startGame = (i: number) => {
    sfx.select(7); // user gesture → unlocks WebAudio on iOS
    setRun((r) => markStarted(r, i));
    setScreen({ name: 'play', index: i, nonce: Date.now() });
  };

  const finishGame = (i: number, score: number, detail?: GameDetail) => {
    setRun((r) => recordRaw(r, i, score, detail));
    rankGame(i);
    setScreen({ name: 'result', index: i });
  };

  const share = async () => {
    const r = runRef.current;
    const text = buildShareText({
      dayNum: dayNumber(r.day),
      overall: overallScore(r.results.map((x) => x?.ranking?.percentile ?? 0)),
      streak: liveStreak(streak, todayKey()),
      rows: lineup.map((g, i) => ({ emoji: g.emoji, name: g.name, percentile: r.results[i]?.ranking?.percentile ?? 0 })),
      url: siteUrl(),
    });
    const outcome = await shareText(text);
    if (outcome === 'copied') showToast('Copied! Paste it to your flock 🐦');
    else if (outcome === 'failed') showToast("Couldn't share. Try a screenshot!");
  };

  // ---- render ----
  let body: ReactNode;
  const total = lineup.length;
  switch (screen.name) {
    case 'home':
      body = (
        <Home
          day={day}
          dayNum={dayNumber(day)}
          lineup={lineup}
          run={run}
          streak={liveStreak(streak, todayKey())}
          onPlay={goNext}
          onRollover={rollover}
        />
      );
      break;
    case 'intro': {
      const meta = lineup[screen.index];
      body = (
        <Intro
          meta={meta}
          index={screen.index}
          total={total}
          done={done}
          onStart={() => startGame(screen.index)}
          onHome={() => setScreen({ name: 'home' })}
        />
      );
      break;
    }
    case 'play': {
      const meta = lineup[screen.index];
      body = (
        <Play
          key={screen.nonce}
          meta={meta}
          index={screen.index}
          total={total}
          done={done}
          seed={gameSeed(day, meta.id)}
          onFinish={(score, detail) => finishGame(screen.index, score, detail)}
          onQuit={() => setScreen({ name: 'home' })}
        />
      );
      break;
    }
    case 'result': {
      const rec = run.results[screen.index];
      if (!rec) {
        body = null;
        break;
      }
      body = (
        <GameResult
          meta={lineup[screen.index]}
          index={screen.index}
          total={total}
          done={done}
          record={rec}
          onNext={goNext}
        />
      );
      break;
    }
    case 'summary':
      body = (
        <DailySummary
          dayNum={dayNumber(day)}
          lineup={lineup}
          records={run.results}
          streak={liveStreak(streak, todayKey())}
          maxStreak={streak.max}
          onShare={share}
          onHome={() => setScreen({ name: 'home' })}
          onRollover={rollover}
        />
      );
      break;
  }

  return (
    <div className="app-shell">
      <div key={screen.name + ('index' in screen ? screen.index : '')} className="screen-wrap">
        {body}
      </div>
      <Toast toast={toast} />
    </div>
  );
}
