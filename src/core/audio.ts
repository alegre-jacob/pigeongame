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

/** Shared white-noise buffer for flutter / swoosh sounds. */
let noiseBuf: AudioBuffer | null = null;
function noise(a: AudioContext): AudioBuffer {
  if (!noiseBuf || noiseBuf.sampleRate !== a.sampleRate) {
    noiseBuf = a.createBuffer(1, Math.floor(a.sampleRate * 0.5), a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

/** One wing beat: a short band-passed noise "whup" with a fast attack and decay. */
function wingBeat(a: AudioContext, at: number, gain: number, freq: number) {
  const src = a.createBufferSource();
  src.buffer = noise(a);
  const bp = a.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(freq * 0.7, at);
  bp.frequency.exponentialRampToValueAtTime(freq * 1.3, at + 0.05);
  bp.Q.value = 1.2;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.07);
  src.connect(bp).connect(g).connect(a.destination);
  src.start(at, Math.random() * 0.3);
  src.stop(at + 0.08);
}

/** A pigeon taking off: a quick flurry of wing claps that speeds up and fades away. */
function flutter() {
  const a = ctx();
  if (!a) return;
  let t = a.currentTime + 0.01;
  let gap = 0.075;
  for (let i = 0; i < 9; i++) {
    const k = i / 8;
    wingBeat(a, t, 0.5 * (1 - 0.75 * k), 1300 + 500 * k);
    t += gap;
    gap *= 0.9;
  }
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
  /** Pigeon wing-flap take-off for Play buttons. */
  coo: flutter,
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
