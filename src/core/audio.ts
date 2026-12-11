/** Tiny synthesized SFX + haptics. No audio files needed. */

let ac: AudioContext | null = null;
let muted = false;
try {
  muted = localStorage.getItem('dp:muted') === '1';
} catch {
  /* ignore */
}

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem('dp:muted', m ? '1' : '0');
  } catch {
    /* ignore */
  }
}

function ctx(): AudioContext | null {
  if (muted) return null;
  if (!ac) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ac = new C();
  }
  if (ac.state === 'suspended') void ac.resume();
  return ac;
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.15, slideTo?: number) {
  const a = ctx();
  if (!a) return;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, a.currentTime);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, a.currentTime + dur);
  g.gain.setValueAtTime(gain, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
  o.connect(g).connect(a.destination);
  o.start();
  o.stop(a.currentTime + dur);
}

/**
 * One throaty pigeon "coo" syllable: a lowpassed triangle gliding f0 -> f1, with a fast
 * amplitude flutter (the burble in a real coo) and a soft attack/release.
 */
function cooNote(a: AudioContext, at: number, f0: number, f1: number, dur: number, gain: number) {
  const o = a.createOscillator();
  const lp = a.createBiquadFilter();
  const g = a.createGain();
  const trem = a.createOscillator();
  const tremDepth = a.createGain();
  o.type = 'triangle';
  o.frequency.setValueAtTime(f0, at);
  o.frequency.exponentialRampToValueAtTime(f1, at + dur);
  lp.type = 'lowpass';
  lp.frequency.value = 900;
  lp.Q.value = 4;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.045);
  g.gain.setValueAtTime(gain, at + dur * 0.6);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  trem.frequency.value = 26;
  tremDepth.gain.value = gain * 0.45;
  trem.connect(tremDepth).connect(g.gain);
  o.connect(lp).connect(g).connect(a.destination);
  o.start(at);
  trem.start(at);
  o.stop(at + dur + 0.02);
  trem.stop(at + dur + 0.02);
}

/** "hoo-ROO-oo": the Daily Pigeon coo, played when you hit Play. */
function coo() {
  const a = ctx();
  if (!a) return;
  const t = a.currentTime + 0.01;
  cooNote(a, t, 360, 330, 0.16, 0.16);
  cooNote(a, t + 0.17, 470, 380, 0.3, 0.22);
  cooNote(a, t + 0.5, 380, 300, 0.24, 0.15);
}

/**
 * iOS Safari has no navigator.vibrate, but since iOS 18 toggling an
 * `<input type="checkbox" switch>` plays the system haptic tick. We keep one hidden
 * switch around and click its label. (It only fires inside a user gesture on iOS.)
 */
let iosSwitch: HTMLLabelElement | null = null;
function iosTick() {
  if (typeof document === 'undefined') return;
  if (!iosSwitch) {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;';
    label.appendChild(input);
    document.body.appendChild(label);
    iosSwitch = label;
  }
  iosSwitch.click();
}

/** Short vibration (ms) or pattern ([on, off, on, ...]); falls back to iOS switch ticks. */
export function haptic(pattern: number | number[] = 10) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
      return;
    }
    iosTick();
    if (Array.isArray(pattern)) {
      let at = 0;
      for (let i = 0; i < pattern.length; i++) {
        if (i > 0 && i % 2 === 0) setTimeout(iosTick, at);
        at += pattern[i];
      }
    }
  } catch {
    /* haptics are best-effort */
  }
}

/** Named sound effects games and UI can share. */
export const sfx = {
  tick: () => tone(880, 0.04, 'square', 0.05),
  select: (step = 0) => tone(440 * Math.pow(2, step / 12), 0.06, 'triangle', 0.1),
  good: () => {
    tone(660, 0.08, 'triangle');
    setTimeout(() => tone(990, 0.12, 'triangle'), 70);
  },
  great: () => {
    tone(660, 0.08, 'triangle');
    setTimeout(() => tone(880, 0.08, 'triangle'), 70);
    setTimeout(() => tone(1320, 0.16, 'triangle'), 140);
  },
  bad: () => tone(200, 0.15, 'sawtooth', 0.06, 120),
  hit: () => tone(140, 0.08, 'square', 0.12, 60),
  whoosh: () => tone(300, 0.25, 'sine', 0.08, 900),
  /** The pigeon coo for Play buttons. */
  coo,
  /** UI: soft "pop" for buttons, cards and toggles. */
  click: () => {
    tone(620, 0.05, 'sine', 0.09, 900);
    setTimeout(() => tone(1240, 0.03, 'triangle', 0.03), 12);
  },
  /** UI: slightly lower, falling pop for back / close / cancel. */
  back: () => tone(700, 0.07, 'sine', 0.08, 380),
  done: () => {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.18, 'triangle', 0.12), i * 90));
  },
};
