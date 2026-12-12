import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import './ui/ui.css';
import type { GameDetail, GameMeta } from './core/types';
import { GAMES, gameById } from './games/registry';
import { dayNumber, todayKey } from './core/seed';
import { overallScore } from './core/rank';
import { sfx } from './core/audio';
import {
  isComplete,
  isReplay,
  liveStreak,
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
import { flushQueue, priorRanking, submitScore } from './services/scores';
import { loadDev, saveDev, type DevOptions } from './services/dev';
import { afterFinish, initRun, newRun, puzzleLabel, seedFor, type Screen } from './ui/flow';
import { DevPanel } from './ui/components/DevPanel';
import { ensureSession, supabase } from './services/supabase';
import { buildShareText, shareText, siteUrl } from './ui/share';
import { Toast, type ToastMsg } from './ui/components/Toast';
import { Home } from './ui/screens/Home';
import { Intro } from './ui/screens/Intro';
import { Play } from './ui/screens/Play';
import { GameResult } from './ui/screens/GameResult';
import { DailySummary } from './ui/screens/DailySummary';
import { EndlessMenu } from './ui/screens/EndlessMenu';
import { EndlessResult } from './ui/screens/EndlessResult';
import { loadEndless, randomSeed, recordEndless, type EndlessStats } from './services/endless';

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
  const [dev, setDevState] = useState<DevOptions>(loadDev);
  const [devOpen, setDevOpen] = useState(false);
  const [endless, setEndless] = useState<EndlessStats>(loadEndless);
  // Endless lists every implemented game, including ones not yet in the daily rotation (badged "New").
  const endlessGames = useMemo(() => [...GAMES].sort((a, b) => Number(b.ready) - Number(a.ready)), []);
  const inflight = useRef(new Set<string>());
  const runRef = useRef(run);
  runRef.current = run;

  const day = run.day;
  const replay = isReplay(run);
  const label = puzzleLabel(dayNumber(day), run.replay);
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
      const key = `${r.key}:${i}`;
      if (!rec || rec.ranking || !meta || inflight.current.has(key)) return;
      inflight.current.add(key);
      // Dev replays are never submitted: rank offline against the prior so real data stays clean.
      const ranked = isReplay(r) ? Promise.resolve(priorRanking(meta, rec.raw)) : submitScore(r.day, meta, rec.raw);
      ranked
        .then((ranking) => {
          if (runRef.current.key === r.key) setRun((cur) => recordRanking(cur, i, ranking));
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
  }, [rankGame, run.key]);

  // Day complete + fully ranked → streak & history (idempotent per day; replays never count).
  const allRanked = run.results.every((r) => r?.ranking);
  useEffect(() => {
    if (!allRanked || replay) return;
    const overall = overallScore(runRef.current.results.map((r) => r!.ranking!.percentile));
    setStreak(recordDayComplete(day, overall).streak);
  }, [allRanked, day, replay]);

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
    rankGame(i); // in the background; the summary picks it up when it lands
    setScreen(afterFinish(i, runRef.current.lineup.length, dev.showResults));
  };

  const startEndless = (id: string) => {
    sfx.select(7);
    setScreen({ name: 'endless-play', id, seed: randomSeed(), nonce: Date.now() });
  };

  const finishEndless = (meta: GameMeta, score: number, detail?: GameDetail) => {
    const res = recordEndless(meta.id, score, meta.higherIsBetter);
    setEndless(res.stats);
    setScreen({ name: 'endless-result', id: meta.id, score, detail, newBest: res.newBest, best: res.stats[meta.id].best });
  };

  const setDev = (patch: Partial<DevOptions>) => {
    const next = { ...dev, ...patch };
    saveDev(next);
    setDevState(next);
  };

  /** Dev infinite play: fresh run with a new puzzle key → new lineup + boards. */
  const playAgain = () => {
    const r = runRef.current;
    const today = todayKey();
    const fresh = newRun(today, today === r.day ? r.replay + 1 : 1);
    setRun(() => fresh);
    setScreen({ name: 'intro', index: 0 });
  };

  const resetToday = () => {
    setRun(() => newRun(todayKey(), 0));
    setScreen({ name: 'home' });
    setDevOpen(false);
    showToast("Today's progress cleared");
  };

  const share = async () => {
    const r = runRef.current;
    const text = buildShareText({
      dayNum: dayNumber(r.day),
      label: puzzleLabel(dayNumber(r.day), r.replay),
      overall: overallScore(r.results.map((x) => x?.ranking?.percentile ?? 0)),
      streak: liveStreak(streak, todayKey()),
      rows: lineup.map((g, i) => {
        const rec = r.results[i];
        return { emoji: g.emoji, name: g.name, score: rec ? g.formatScore(rec.raw) : null };
      }),
      url: siteUrl(),
    });
    const outcome = await shareText(text);
    if (outcome === 'copied') showToast('Copied! Paste it to your flock.');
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
          label={label}
          lineup={lineup}
          run={run}
          streak={liveStreak(streak, todayKey())}
          infinite={dev.infinite}
          onPlay={goNext}
          onPlayAgain={playAgain}
          onSeeResults={() => setScreen({ name: 'summary' })}
          onOpenDev={() => setDevOpen(true)}
          onEndless={() => setScreen({ name: 'endless' })}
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
          seed={seedFor(run, meta.id)}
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
    case 'endless':
      body = (
        <EndlessMenu
          games={endlessGames}
          stats={endless}
          onPick={(id) => setScreen({ name: 'endless-intro', id })}
          onHome={() => setScreen({ name: 'home' })}
        />
      );
      break;
    case 'endless-intro': {
      const meta = gameById(screen.id);
      body = meta ? (
        <Intro
          endless
          meta={meta}
          index={0}
          total={0}
          done={[]}
          onStart={() => startEndless(meta.id)}
          onHome={() => setScreen({ name: 'endless' })}
        />
      ) : null;
      break;
    }
    case 'endless-play': {
      const meta = gameById(screen.id);
      body = meta ? (
        <Play
          key={screen.nonce}
          endless
          meta={meta}
          index={0}
          total={0}
          done={[]}
          seed={screen.seed}
          onFinish={(score, detail) => finishEndless(meta, score, detail)}
          onQuit={() => setScreen({ name: 'endless' })}
        />
      ) : null;
      break;
    }
    case 'endless-result': {
      const meta = gameById(screen.id);
      body = meta ? (
        <EndlessResult
          meta={meta}
          score={screen.score}
          detail={screen.detail}
          newBest={screen.newBest}
          best={screen.best}
          onAgain={() => startEndless(meta.id)}
          onMenu={() => setScreen({ name: 'endless' })}
        />
      ) : null;
      break;
    }
    case 'summary':
      body = (
        <DailySummary
          label={label}
          lineup={lineup}
          records={run.results}
          onPlayAgain={dev.infinite ? playAgain : undefined}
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
      <div key={screen.name + ('index' in screen ? screen.index : '') + ('id' in screen ? screen.id : '')} className="screen-wrap">
        {body}
      </div>
      <DevPanel open={devOpen} options={dev} onChange={setDev} onReset={resetToday} onClose={() => setDevOpen(false)} />
      <Toast toast={toast} />
    </div>
  );
}
