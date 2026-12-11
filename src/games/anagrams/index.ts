import type { GameModule, GameContext } from '../../core/types';
import { createStage, startLoop } from '../../core/canvas';
import { attachDrag } from '../../core/input';
import { sfx, haptic } from '../../core/audio';
import { parseDictionary, makePuzzle, wordScore, isValidWord, MIN_LEN, type Puzzle } from './logic';
import { computeLayout, draw, hitTest, slotRect, type BtnId, type Kind, type Scene } from './render';
import { mulberry32, shuffle } from '../../core/seed';

const DURATION = 60;
const END_DELAY = 1600;

let dictPromise: Promise<Set<string>> | null = null;
function loadDict(): Promise<Set<string>> {
  if (!dictPromise) {
    dictPromise = fetch('/words/enable.txt')
      .then((r) => {
        if (!r.ok) throw new Error('dict ' + r.status);
        return r.text();
      })
      .then(parseDictionary)
      .catch((e) => {
        dictPromise = null;
        throw e;
      });
  }
  return dictPromise;
}

const fmt = (n: number) => n.toLocaleString('en-US');

function mount(el: HTMLElement, ctx: GameContext): () => void {
  const stage = createStage(el);
  const g = stage.ctx;
  el.style.userSelect = 'none';
  (el.style as CSSStyleDeclaration & { webkitUserSelect: string }).webkitUserSelect = 'none';

  const scene: Scene = {
    L: computeLayout(stage.width, stage.height),
    tiles: Array(6).fill(' '),
    slots: [],
    state: 'none',
    slotAge: [],
    flash: '',
    flashKind: 'none',
    flashAge: 0,
    shake: 0,
    pops: [],
    found: [],
    pressed: null,
    ended: false,
    endAge: 0,
    missed: [],
    loading: 'Loading…',
    hint: typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover) and (pointer: fine)').matches,
  };
  stage.onResize((w, h) => {
    scene.L = computeLayout(w, h);
  });

  let disposed = false;
  let puzzle: Puzzle | null = null;
  let dict: Set<string> | null = null;
  let playing = false;
  let finished = false;
  let startTime = 0;
  let score = 0;
  let lastHud = 0;
  const shuffleRng = mulberry32(ctx.seed ^ 0x9e3779b9);
  let endTimer: ReturnType<typeof setTimeout> | null = null;
  const found = new Set<string>();
  let longest = '';

  ctx.onHud({ score: '0', timeLeft: DURATION, status: 'Loading…' });

  const status = () => `${found.size} word${found.size === 1 ? '' : 's'}`;
  const hud = (force = false) => {
    const now = performance.now();
    if (!force && now - lastHud < 90) return;
    lastHud = now;
    ctx.onHud({ score: fmt(score), timeLeft: Math.max(0, DURATION - (now - startTime) / 1000), status: status() });
  };

  const word = () => scene.slots.map((i) => scene.tiles[i]).join('');
  const updateState = () => {
    const w = word();
    let k: Kind = 'none';
    if (w.length >= MIN_LEN && puzzle!.words.has(w)) k = found.has(w) ? 'dup' : 'new';
    scene.state = k;
  };
  const say = (text: string, kind: Kind) => {
    scene.flash = text;
    scene.flashKind = kind;
    scene.flashAge = 0;
  };

  const place = (tileIdx: number) => {
    if (scene.slots.includes(tileIdx) || scene.slots.length >= 6) return;
    scene.slots.push(tileIdx);
    scene.slotAge[scene.slots.length - 1] = 0;
    updateState();
    sfx.select(scene.slots.length - 1);
    haptic(4);
  };
  const removeAt = (slotIdx: number) => {
    if (slotIdx < 0 || slotIdx >= scene.slots.length) return;
    scene.slots.splice(slotIdx, 1);
    scene.slotAge.splice(slotIdx, 1);
    updateState();
    sfx.tick();
  };
  const clear = () => {
    if (!scene.slots.length) return;
    scene.slots = [];
    scene.slotAge = [];
    updateState();
    sfx.back();
  };
  const doShuffle = () => {
    const perm = shuffle(shuffleRng, [0, 1, 2, 3, 4, 5]);
    const inv: number[] = [];
    perm.forEach((oldIdx, newIdx) => (inv[oldIdx] = newIdx));
    scene.tiles = perm.map((o) => scene.tiles[o]);
    scene.slots = scene.slots.map((i) => inv[i]);
    sfx.click();
    haptic(6);
  };

  /** `clearAlways` (keyboard Enter): wipe the typed word even when it's rejected, so the next one can be typed straight away. */
  const submit = (clearAlways = false) => {
    const w = word();
    if (w.length < MIN_LEN) {
      if (!w.length) return;
      scene.shake = 0.18;
      say('Too short', 'bad');
      sfx.bad();
      haptic([12, 45, 12]);
      if (clearAlways) {
        scene.slots = [];
        scene.slotAge = [];
        updateState();
      }
      return;
    }
    const c = slotRect(scene.L, Math.floor(w.length / 2));
    if (found.has(w)) {
      scene.shake = 0.18;
      say('Already found', 'dup');
      haptic([8, 40, 8]);
      sfx.tick();
      scene.slots = [];
      scene.slotAge = [];
    } else if (isValidWord(w, scene.tiles, dict!) && puzzle!.words.has(w)) {
      found.add(w);
      scene.found.push(w);
      const pts = wordScore(w.length);
      score += pts;
      if (w.length > longest.length) longest = w;
      scene.pops.push({ text: `+${fmt(pts)}`, x: c.x + c.w / 2, y: c.y - 6, age: 0 });
      scene.flash = '';
      if (w.length >= 6) sfx.great();
      else sfx.good();
      haptic(w.length >= 6 ? [18, 40, 28] : 15);
      scene.slots = [];
      scene.slotAge = [];
      hud(true);
    } else {
      scene.shake = 0.18;
      say('Not a word', 'bad');
      sfx.bad();
      haptic([12, 45, 12]);
      if (clearAlways) {
        scene.slots = [];
        scene.slotAge = [];
      }
    }
    updateState();
  };

  const press = (id: BtnId) => {
    if (id === 'shuffle') doShuffle();
    else if (id === 'clear') clear();
    else submit(false);
  };

  const detach = attachDrag(el, {
    onDown: (p) => {
      if (!playing || finished) return;
      const h = hitTest(scene.L, p.x, p.y);
      if (!h) return;
      if (h.kind === 'btn') {
        scene.pressed = h.id;
        press(h.id);
      } else if (h.kind === 'tile') place(h.i);
      else removeAt(h.i);
    },
    onUp: () => {
      scene.pressed = null;
    },
    onCancel: () => {
      scene.pressed = null;
    },
  });

  function finish() {
    if (finished) return;
    finished = true;
    playing = false;
    scene.pressed = null;
    scene.slots = [];
    scene.state = 'none';
    scene.flash = '';
    window.removeEventListener('keydown', onKey);
    scene.missed = puzzle!.sixes.filter((w) => !found.has(w));
    scene.ended = true;
    scene.endAge = 0;
    ctx.onHud({ score: fmt(score), timeLeft: 0, status: status() });
    sfx.done();
    haptic([30, 60, 30]);
    endTimer = setTimeout(() => {
      endTimer = null;
      if (disposed) return;
      const best = longest ? longest.toUpperCase() : '—';
      ctx.onFinish(score, {
        summary: `${found.size} words${longest ? ` · best: ${best}` : ''}`,
        stats: [
          { label: 'Words', value: String(found.size) },
          { label: 'Longest', value: best },
          { label: 'Possible', value: String(puzzle!.words.size) },
        ],
      });
    }, END_DELAY);
  }

  loadDict()
    .then((d) => {
      if (disposed) return;
      dict = d;
      puzzle = makePuzzle(ctx.seed, d);
      scene.tiles = puzzle.letters.slice();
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
    if (!isLetter && k !== 'Backspace' && k !== 'Enter' && k !== ' ' && k !== 'Escape') return;
    e.preventDefault();
    if (isLetter) {
      if (e.repeat) return;
      const ch = k.toLowerCase();
      const idx = scene.tiles.findIndex((t, i) => t === ch && !scene.slots.includes(i));
      if (idx < 0 || scene.slots.length >= 6) {
        scene.shake = 0.12;
        sfx.bad();
        return;
      }
      place(idx);
    } else if (k === 'Backspace') removeAt(scene.slots.length - 1);
    else if (k === 'Escape') clear();
    else if (e.repeat) return;
    else if (k === 'Enter') submit(true);
    else doShuffle();
  };
  window.addEventListener('keydown', onKey);

  const stop = startLoop((dt) => {
    if (playing) {
      if ((performance.now() - startTime) / 1000 >= DURATION) finish();
      else hud();
    }
    if (scene.shake > 0) scene.shake = Math.max(0, scene.shake - dt);
    scene.flashAge += dt;
    for (let i = 0; i < scene.slotAge.length; i++) scene.slotAge[i] += dt;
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
    if (endTimer) clearTimeout(endTimer);
    stage.destroy();
  };
}

const anagrams: GameModule = { id: 'anagrams', mount };
export default anagrams;
