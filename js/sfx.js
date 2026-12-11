// Tiny synthesized sound kit (no audio files). Ticks build time pressure during the look.
let ctx = null, muted = false;
export function unlock() {
  try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); } catch { ctx = null; }
}
export const audio = () => ctx;                 // shared with music.js
export function setMuted(m) { muted = m; }
export function isMuted() { return muted; }

function tone(freq, dur, { type = 'sine', vol = 0.15, at = 0, slide = 0 } = {}) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol = 0.12, at = 0, hp = 600) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + at, n = Math.floor(ctx.sampleRate * dur), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = 'highpass'; f.frequency.value = hp; g.gain.value = vol; s.buffer = b;
  s.connect(f).connect(g).connect(ctx.destination); s.start(t);
}

export const sfx = {
  tick(urgent) { tone(urgent ? 1600 : 1150, 0.035, { type: 'square', vol: urgent ? 0.05 : 0.03 }); },
  count(n) { tone(520 + n * 40, 0.12, { type: 'triangle', vol: 0.08 }); },
  go() { tone(880, 0.18, { type: 'triangle', vol: 0.1 }); },
  blackout() { noise(0.35, 0.18, 0, 300); tone(180, 0.3, { type: 'sine', vol: 0.12, slide: 0.4 }); },
  key() { tone(700, 0.04, { type: 'triangle', vol: 0.05 }); },
  right() { tone(660, 0.14, { type: 'triangle', vol: 0.12 }); tone(990, 0.28, { type: 'triangle', vol: 0.12, at: 0.11 }); },
  wrong() { tone(220, 0.35, { type: 'sawtooth', vol: 0.06, slide: 0.6 }); noise(0.15, 0.08, 0, 900); },
  pop(i) { tone(420 + (i % 8) * 55, 0.07, { type: 'sine', vol: 0.07 }); },
  hider() { tone(300, 0.25, { type: 'triangle', vol: 0.1, slide: 1.8 }); },
  // rising arpeggio: the longer the streak, the higher it climbs
  combo(streak) { const base = 523 * Math.pow(2, Math.min(streak, 10) / 12); [1, 1.26, 1.5, 2].forEach((m, i) => tone(base * m, 0.16, { type: 'triangle', vol: 0.11, at: i * 0.06 })); },
  // sad trombone: four sliding notes, the last one wobbles down
  trombone() { [[392, .22], [370, .22], [349, .22], [330, .7]].reduce((at, [f, d], i) => { tone(f, d, { type: 'sawtooth', vol: 0.055, at, slide: i === 3 ? 0.82 : 0.97 }); return at + d * 0.95; }, 0); },
  boing() { tone(180, 0.35, { type: 'sine', vol: 0.16, slide: 3.2 }); tone(140, 0.25, { type: 'triangle', vol: 0.08, at: 0.12, slide: 0.5 }); },
  ooh() { tone(660, 0.18, { type: 'triangle', vol: 0.1 }); tone(587, 0.3, { type: 'triangle', vol: 0.1, at: 0.16, slide: 0.94 }); },
  coin() { tone(1320, 0.05, { type: 'square', vol: 0.025 }); },
  star(i) { tone(784 * [1, 1.26, 1.5][i], 0.22, { type: 'triangle', vol: 0.12 }); tone(1568 * [1, 1.26, 1.5][i], 0.12, { type: 'sine', vol: 0.05, at: 0.04 }); },
  // Pie Night
  chop() { noise(0.06, 0.22, 0, 2400); tone(260, 0.09, { type: 'triangle', vol: 0.1, slide: 0.5 }); },
  door() { tone(110, 0.18, { type: 'sine', vol: 0.18, slide: 0.6 }); noise(0.1, 0.08, 0, 300); },
  ding() { [1568, 2093].forEach((f, i) => tone(f, 1.1, { type: 'sine', vol: 0.09, at: i * 0.02 })); },
  sizzle() { noise(0.5, 0.05, 0, 3000); },
  levelUp() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i === 5 ? 0.5 : 0.13, { type: 'triangle', vol: 0.12, at: i * 0.1 })); },
};

export function buzz(pattern) { try { navigator.vibrate && navigator.vibrate(pattern); } catch { /* not allowed */ } }
