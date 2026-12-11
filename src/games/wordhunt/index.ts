import type { GameModule, GameContext } from '../../core/types';
import { createStage, startLoop } from '../../core/canvas';
import { attachDrag } from '../../core/input';
import { sfx, haptic } from '../../core/audio';
import { buildTrie, generateBoard, isAdjacent, resolvePath, wordScore, MIN_LEN, type Board, type TrieNode } from './board';
import { computeLayout, draw, hitTile, tileCenter, type Scene } from './render';

const DURATION = 60;

let triePromise: Promise<TrieNode> | null = null;
function loadTrie(): Promise<TrieNode> {
  if (!triePromise) {
    triePromise = fetch('/words/enable.txt')
      .then((r) => {
        if (!r.ok) throw new Error('dict ' + r.status);
        return r.text();
      })
      .then((t) => buildTrie(t.split('\n').map((w) => w.trim().toLowerCase())))
      .catch((e) => {
        triePromise = null;
        throw e;
      });
  }
  return triePromise;
}

const fmt = (n: number) => n.toLocaleString('en-US');

function mount(el: HTMLElement, ctx: GameContext): () => void {
  const stage = createStage(el);
  const g = stage.ctx;
  el.style.userSelect = 'none';
  (el.style as CSSStyleDeclaration & { webkitUserSelect: string }).webkitUserSelect = 'none';

  const scene: Scene = {
    L: computeLayout(stage.width, stage.height),
    letters: Array(16).fill(' '),
    path: [],
    word: '',
    state: 'none',
    flash: '',
    flashAge: 0,
    shake: 0,
    pops: [],
    ended: false,
    endAge: 0,
    loading: 'Loading…',
    hint:
      typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover) and (pointer: fine)').matches,
    badFlash: 0,
  };
  let typed = '';
  stage.onResize((w, h) => {
    scene.L = computeLayout(w, h);
  });

  let disposed = false;
  let board: Board | null = null;
  let playing = false;
  let finished = false;
  let startTime = 0;
  let score = 0;
  let lastHud = 0;
  const foundList: string[] = [];
  const found = new Set<string>();
  let longest = '';
  let lastPt: { x: number; y: number } | null = null;
  let dragging = false;

  ctx.onHud({ score: '0', timeLeft: DURATION, status: 'Loading…' });

  const hud = (force = false) => {
    const now = performance.now();
    if (!force && now - lastHud < 90) return;
    lastHud = now;
    const left = Math.max(0, DURATION - (now - startTime) / 1000);
    ctx.onHud({
      score: fmt(score),
      timeLeft: left,
      status: `${found.size} word${found.size === 1 ? '' : 's'}`,
    });
  };

  const updateState = () => {
    scene.word = scene.path.map((i) => scene.letters[i]).join('');
    if (scene.word.length < MIN_LEN || !board!.words.has(scene.word)) scene.state = 'none';
    else scene.state = found.has(scene.word) ? 'dup' : 'new';
  };

  const tryTile = (idx: number) => {
    if (idx < 0) return;
    const p = scene.path;
    const last = p[p.length - 1];
    if (idx === last) return;
    if (p.length >= 2 && idx === p[p.length - 2]) {
      p.pop();
      updateState();
      return;
    }
    if (p.includes(idx) || !isAdjacent(last, idx)) return;
    p.push(idx);
    updateState();
    sfx.select(Math.min(p.length - 1, 14));
    haptic(scene.state === 'new' ? 9 : 4);
  };

  const feed = (x: number, y: number) => {
    // interpolate so fast drags don't skip tiles
    const from = lastPt ?? { x, y };
    const dist = Math.hypot(x - from.x, y - from.y);
    const steps = Math.max(1, Math.ceil(dist / Math.max(4, scene.L.tile * 0.2)));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      tryTile(hitTile(scene.L, from.x + (x - from.x) * t, from.y + (y - from.y) * t));
    }
    lastPt = { x, y };
  };

  const detach = attachDrag(el, {
    onDown: (p) => {
      if (!playing || finished) return;
      const i = hitTile(scene.L, p.x, p.y, 0.5);
      if (i < 0) return;
      dragging = true;
      typed = '';
      scene.path = [i];
      lastPt = { x: p.x, y: p.y };
      updateState();
      sfx.select(0);
      haptic(4);
    },
    onMove: (p) => {
      if (dragging && playing) feed(p.x, p.y);
    },
    onUp: () => release(),
    onCancel: () => {
      dragging = false;
      scene.path = [];
      lastPt = null;
    },
  });

  function release() {
    if (!dragging) return;
    dragging = false;
    lastPt = null;
    if (!playing || finished) {
      scene.path = [];
      return;
    }
    submit();
  }

  function submit() {
    typed = '';
    const word = scene.word;
    const len = word.length;
    const lastIdx = scene.path[scene.path.length - 1];
    if (len >= MIN_LEN && board!.words.has(word)) {
      if (found.has(word)) {
        scene.shake = 0.18;
        scene.flash = 'Already found';
        scene.flashAge = 0;
        haptic([8, 40, 8]);
      } else {
        found.add(word);
        foundList.push(word);
        const pts = wordScore(len);
        score += pts;
        if (len > longest.length) longest = word;
        const c = tileCenter(scene.L, lastIdx);
        scene.pops.push({ text: `+${fmt(pts)}`, x: c.x, y: c.y, age: 0 });
        scene.flash = `+${fmt(pts)}`;
        scene.flashAge = 0;
        if (len >= 6) sfx.great();
        else sfx.good();
        haptic(len >= 6 ? [18, 40, 28] : 15);
        hud(true);
      }
    } else if (len >= MIN_LEN) {
      scene.shake = 0.18;
      scene.flash = '';
      sfx.bad();
      haptic([12, 45, 12]);
    }
    scene.path = [];
    scene.word = '';
    scene.state = 'none';
  }

  function finish() {
    if (finished) return;
    finished = true;
    typed = '';
    playing = false;
    dragging = false;
    lastPt = null;
    scene.path = [];
    window.removeEventListener('keydown', onKey);
    scene.ended = true;
    scene.endAge = 0;
    ctx.onHud({ score: fmt(score), timeLeft: 0, status: `${found.size} word${found.size === 1 ? '' : 's'}` });
    sfx.done();
    haptic([30, 60, 30]);
    const best = longest ? longest.toUpperCase() : '—';
    ctx.onFinish(score, {
      summary: `${found.size} words${longest ? ` · best: ${best}` : ''}`,
      stats: [
        { label: 'Words', value: String(found.size) },
        { label: 'Longest', value: best },
        { label: 'Found', value: `${found.size} / ${board!.words.size}` },
      ],
    });
  }

  loadTrie()
    .then((trie) => {
      if (disposed) return;
      board = generateBoard(ctx.seed, trie);
      scene.letters = board.letters;
      scene.loading = null;
      startTime = performance.now();
      playing = true;
      hud(true);
    })
    .catch(() => {
      if (!disposed) scene.loading = 'Could not load words';
    });

  const onKey = (e: KeyboardEvent) => {
    if (!playing || finished || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    const isLetter = k.length === 1 && /[a-zA-Z]/.test(k);
    if (!isLetter && k !== 'Backspace' && k !== 'Enter' && k !== 'Escape') return;
    e.preventDefault();
    if (dragging || e.repeat) return;
    if (isLetter) {
      const next = typed + k.toLowerCase();
      const p = resolvePath(scene.letters, next, scene.path);
      if (!p) {
        scene.shake = 0.18;
        scene.badFlash = 0.25;
        sfx.bad();
        return;
      }
      typed = next;
      scene.path = p;
      updateState();
      sfx.select(Math.min(p.length - 1, 14));
    } else if (k === 'Backspace') {
      if (!typed) return;
      typed = typed.slice(0, -1);
      scene.path = resolvePath(scene.letters, typed, scene.path) ?? [];
      updateState();
    } else if (k === 'Escape') {
      typed = '';
      scene.path = [];
      scene.word = '';
      scene.state = 'none';
    } else if (scene.path.length) {
      submit();
    }
  };
  window.addEventListener('keydown', onKey);

  const stop = startLoop((dt) => {
    if (playing) {
      const elapsed = (performance.now() - startTime) / 1000;
      if (elapsed >= DURATION) finish();
      else hud();
    }
    scene.badFlash = Math.max(0, scene.badFlash - dt);
    if (scene.shake > 0) scene.shake = Math.max(0, scene.shake - dt);
    scene.flashAge += dt;
    for (const p of scene.pops) p.age += dt;
    scene.pops = scene.pops.filter((p) => p.age < 0.9);
    if (scene.ended) scene.endAge += dt;
    draw(g, scene);
  });

  return () => {
    disposed = true;
    playing = false;
    stop();
    detach();
    window.removeEventListener('keydown', onKey);
    stage.destroy();
  };
}

const wordhunt: GameModule = { id: 'wordhunt', mount };
export default wordhunt;
