// Kleine Soundeffekte, direkt im Browser erzeugt (nach dem Vorbild von Quiznight).
let ctx = null;
let unlocked = false;
const listeners = [];

function unlock() {
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return;
  if (!ctx) ctx = new C();
  if (ctx.state === 'running' && unlocked) return;
  // Auch nach einer Unterbrechung durch den Browser wieder anschalten
  ctx.resume().then(() => {
    if (unlocked) return;
    unlocked = true;
    // iPhones erlauben Sprachausgabe erst, wenn sie einmal beim Tippen benutzt wurde.
    if (window.speechSynthesis) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
    }
    listeners.forEach((f) => f());
  });
}
['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach((ev) => window.addEventListener(ev, unlock));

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

const voices = () => (window.speechSynthesis ? speechSynthesis.getVoices() : []);
voices(); // stößt das Laden der Stimmen an
export const canSpeak = () => sound.ready() && voices().length > 0;
export function speak(text, delay) {
  if (!voices().length) return;
  setTimeout(() => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'de-DE';
    u.voice = voices().find((v) => v.lang.slice(0, 2) === 'de') || null;
    speechSynthesis.speak(u);
  }, delay);
}

export const sound = {
  enable: unlock,
  ready: () => !!ctx && ctx.state === 'running',
  onReady: (f) => listeners.push(f),
  join: () => seq([660, 990], 0.1, 0.18, 'triangle', 0.2),
  start: () => seq([523, 784], 0.12, 0.25, 'sine', 0.15),
  // Showbuzzer: tiefer, rauer Doppelton
  buzz: () => { [110, 116, 220].forEach((f) => { tone(f, 0, 0.7, 'sawtooth', 0.28); tone(f, 0, 0.7, 'square', 0.14); }); },
  beep: (n) => tone(n === 1 ? 1175 : 880, 0, 0.22, 'square', 0.16),
  timeup: () => { tone(330, 0, 0.35, 'square', 0.18); tone(220, 0.3, 0.8, 'square', 0.18); },
  tick: () => tone(1200, 0, 0.05, 'square', 0.05),
  right: () => seq([523, 659, 784, 1047], 0.09, 0.35, 'triangle', 0.2),
  wrong: () => seq([196, 147], 0.16, 0.3, 'sawtooth', 0.28),
  close: () => seq([494, 587], 0.12, 0.25, 'triangle', 0.2),
  over: () => seq([392, 330, 262], 0.15, 0.3, 'triangle', 0.18),
  fanfare: () => seq([523, 523, 523, 659, 784, 659, 784, 1047], 0.14, 0.3, 'sawtooth', 0.08),
};
