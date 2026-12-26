// Kleine Soundeffekte, direkt im Browser erzeugt (nach dem Vorbild von Quiznight).
let ctx = null;
const listeners = [];

function unlock() {
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return;
  if (!ctx) ctx = new C();
  ctx.resume().then(() => listeners.forEach((f) => f()));
}
['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, unlock));

function tone(freq, start, dur, type, vol) {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + start;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}
const seq = (notes, step, dur, type, vol) => notes.forEach((f, i) => tone(f, i * step, dur, type, vol));

export const sound = {
  ready: () => !!ctx && ctx.state === 'running',
  onReady: (f) => listeners.push(f),
  join: () => seq([660, 990], 0.1, 0.18, 'triangle', 0.2),
  start: () => seq([523, 784], 0.12, 0.25, 'sine', 0.15),
  buzz: () => { tone(155, 0, 0.5, 'sawtooth', 0.25); tone(233, 0, 0.5, 'square', 0.12); },
  tick: () => tone(1200, 0, 0.05, 'square', 0.05),
  right: () => seq([523, 659, 784, 1047], 0.09, 0.35, 'triangle', 0.2),
  wrong: () => seq([196, 147], 0.16, 0.3, 'sawtooth', 0.15),
  close: () => seq([494, 587], 0.12, 0.25, 'triangle', 0.2),
  over: () => seq([392, 330, 262], 0.15, 0.3, 'triangle', 0.18),
  fanfare: () => seq([523, 523, 523, 659, 784, 659, 784, 1047], 0.14, 0.3, 'sawtooth', 0.08),
};
