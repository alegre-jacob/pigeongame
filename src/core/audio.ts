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

export function haptic(ms = 10) {
  if (navigator.vibrate) navigator.vibrate(ms);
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
  done: () => {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.18, 'triangle', 0.12), i * 90));
  },
};
