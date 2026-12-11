// Gala's Kitchen Radio: generative lo-fi background music, synthesized live (no audio files) and kept low.
// It follows the game:
//   menu / pie  a café band: electric piano, round bass, brushed drums, a melody that never repeats, vinyl crackle
//   brief       the band holds its breath (no drums, no melody)
//   look        a heartbeat under a drone that slowly opens up
//   think       after the blackout: one quiet held chord
//   bake        NO beat at all: a steady pulse would let players count the hidden 7 seconds, so it's an oven hum,
//               a pad whose filter wanders at random, and bell notes at random (Poisson) times
// In "no clock" looks the drone wanders instead of rising, so the music can't tell you when the look ends.
import { audio, isMuted } from './sfx.js';

const BPM = 74, E8 = 30 / BPM, SWING = 0.58, LEVEL = 0.11;      // LEVEL: about 10 dB under the sound effects
const mtof = m => 440 * 2 ** ((m - 69) / 12);
const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];

// 8 bars in C, rootless jazz voicings (voice-led below): Fmaj9 Em11 Dm9 G9sus | Fmaj9 Em11 Am9 Dm9→G13
const F9 = { root: 41, pcs: [9, 0, 4, 7] }, E11 = { root: 40, pcs: [7, 11, 2, 9] }, D9 = { root: 38, pcs: [5, 9, 0, 4] },
  G9s = { root: 43, pcs: [5, 9, 0, 2] }, A9 = { root: 45, pcs: [0, 4, 7, 11] }, G13 = { root: 43, pcs: [5, 9, 11, 4] };
const PROG = [[F9], [E11], [D9], [G9s], [F9], [E11], [A9], [D9, G13]];
const chordAt = (bar, pos) => { const ch = PROG[bar % 8]; return ch.length > 1 && pos >= 4 ? ch[1] : ch[0]; };
const PENTA = [0, 2, 4, 7, 9];
// piano comping per bar: [eighth, length in eighths, velocity]
const COMPS = [[[0, 7, 1]], [[0, 3, 1], [3, 4, .7]], [[0, 5, 1], [6, 2, .5]], [[0, 2, 1], [3, 5, .8]]];
const HATS = [.9, .45, .75, .5, .85, .45, .7, .55];

// how loud each layer is in each mood (0 = silent and not scheduled)
const MOODS = {
  menu: { ep: 1, bass: 1, drums: 1, mel: 1, crackle: 1 },
  pie: { ep: 1, bass: 1, drums: .85, mel: 1.5, crackle: 1 },
  brief: { ep: .75, bass: .7, crackle: .7 },
  look: { drone: 1, heart: 1 },
  think: { pad: 1 },
  bake: { pad: .8, hum: 1, bells: 1 },
  off: {},
};
const BASE = { ep: .5, bass: .2, drums: .32, mel: .28, crackle: .6, drone: .34, heart: .75, pad: .45, hum: .3, bells: .45 };
const SEND = { ep: .35, mel: .6, pad: .5, bells: .7, drone: .2 };   // how much of each goes into the room

let c = null, out = null, verb = null, noiseBuf = null, L = {}, IN = {}, cont = {}, built = false;
let on = true, want = 'off', opts = {}, timer = 0, duckUntil = 0;
let nextT = 0, step = 0, comp = COMPS[0], lastChord = null, voiced = [55, 59, 64, 67], phrase = 0, deg = 4;
let heartT = 0, bellT = 0, padMoveT = 0, droneMoveT = 0, padLp = null, droneLp = null;

function build() {
  if (built) return true;
  c = c || audio(); if (!c) return false;
  out = c.createGain(); out.gain.value = 0; out.connect(c.destination);
  // a soft room: 2.4 s of decaying stereo noise
  const len = Math.floor(c.sampleRate * 2.4), ir = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2; }
  verb = c.createConvolver(); verb.buffer = ir; verb.connect(out);
  noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  for (const k of Object.keys(BASE)) {
    const g = c.createGain(); g.gain.value = 0; g.connect(out); L[k] = g;
    if (SEND[k]) { const s = c.createGain(); s.gain.value = SEND[k]; g.connect(s).connect(verb); }
    IN[k] = g;
  }
  // electric piano bus: warm low-pass and a slow tremolo
  const epLp = filt('lowpass', 2300, .5), trem = c.createGain(), lfo = c.createOscillator(), depth = c.createGain();
  lfo.frequency.value = 4.3; depth.gain.value = .12; trem.gain.value = .88; lfo.connect(depth).connect(trem.gain); lfo.start();
  epLp.connect(trem).connect(L.ep); IN.ep = epLp;
  const melLp = filt('lowpass', 3200, .5); melLp.connect(L.mel); IN.mel = melLp;
  const bassLp = filt('lowpass', 650, .7); bassLp.connect(L.bass); IN.bass = bassLp;
  const drumLp = filt('lowpass', 5200, .4); drumLp.connect(L.drums); IN.drums = drumLp;
  built = true; return true;
}
function filt(type, f, q) { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }

// ------------------------------------------------------------------ voices
function ep(dest, t, m, dur, v, bright = 1) {     // two-operator FM: a bell-ish attack that mellows, like a Rhodes
  const f = mtof(m), car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), a = c.createGain();
  car.frequency.value = f; mod.frequency.value = f;
  mg.gain.setValueAtTime(f * bright * (.5 + v), t); mg.gain.setTargetAtTime(f * .16, t, .22);
  mod.connect(mg).connect(car.frequency);
  a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(v * .2, t + .006);
  a.gain.setTargetAtTime(v * .065, t + .006, .7); a.gain.setTargetAtTime(0, t + dur, .2);
  car.connect(a).connect(dest);
  const end = t + dur + 1.4; car.start(t); mod.start(t); car.stop(end); mod.stop(end);
}
function bassNote(t, m, dur, v) {
  const f = mtof(m), o = c.createOscillator(), o2 = c.createOscillator(), g2 = c.createGain(), a = c.createGain();
  o.frequency.value = f; o2.type = 'triangle'; o2.frequency.value = f * 2; g2.gain.value = .22;   // the octave lets phone speakers hear it
  a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(v * .4, t + .012);
  a.gain.setTargetAtTime(v * .26, t + .012, .35); a.gain.setTargetAtTime(0, t + dur, .05);
  o.connect(a); o2.connect(g2).connect(a); a.connect(IN.bass);
  o.start(t); o2.start(t); o.stop(t + dur + .4); o2.stop(t + dur + .4);
}
function thump(t, v, f0, f1, decay, dest) {
  const o = c.createOscillator(), a = c.createGain();
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + .1);
  a.gain.setValueAtTime(v, t); a.gain.setTargetAtTime(0, t + .008, decay);
  o.connect(a).connect(dest); o.start(t); o.stop(t + decay * 8);
}
function beat(t, v) {        // lub or dub: a felt thump plus a soft knock that phone speakers can actually play
  thump(t, .5 * v, 150, 52, .09, L.heart); hiss(t, .9 * v, 'bandpass', 380, 1.2, .035, L.heart);
}
function hiss(t, v, type, f, q, decay, dest) {
  const s = c.createBufferSource(), b = filt(type, f, q), a = c.createGain();
  s.buffer = noiseBuf; a.gain.setValueAtTime(v, t); a.gain.setTargetAtTime(0, t + .002, decay);
  s.connect(b).connect(a).connect(dest); s.start(t, Math.random() * .5); s.stop(t + decay * 7 + .02);
}

// ------------------------------------------------------------------ continuous layers (started and stopped with the mood)
function loopSrc(buf, chain) { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(chain[0]); for (let i = 1; i < chain.length; i++) chain[i - 1].connect(chain[i]); s.start(); return s; }
function fader(dest) { const g = c.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(1, c.currentTime, .4); g.connect(dest); return g; }
const CONT = {
  crackle() {     // vinyl: faint hiss and a few soft pops, 4 s loop
    const n = c.sampleRate * 4, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * .01;
    for (let k = 0; k < 22; k++) { const at = Math.floor(Math.random() * (n - 64)), amp = rnd(.05, .3) * pick([1, -1]); for (let j = 0; j < 48; j++) d[at + j] += amp * Math.exp(-j / 5) * (j % 2 ? -.6 : 1); }
    const g = fader(L.crackle), s = loopSrc(b, [filt('highpass', 500, .5), filt('lowpass', 3600, .5), g]);
    return { stop: at => { g.gain.setTargetAtTime(0, at, .3); s.stop(at + 2); } };
  },
  hum() {         // the oven: brown noise, very low
    const n = c.sampleRate * 3, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    let y = 0; for (let i = 0; i < n; i++) { y = (y + .02 * (Math.random() * 2 - 1)) / 1.02; d[i] = y * 3.2; }
    const g = fader(L.hum), s = loopSrc(b, [filt('lowpass', 220, .6), g]);
    return { stop: at => { g.gain.setTargetAtTime(0, at, .3); s.stop(at + 2); } };
  },
  pad(o) {        // a held chord: each note two detuned triangles; the filter wanders (never in a loop)
    const notes = o.notes || [55, 60, 62, 67], lp = filt('lowpass', 600, .7), g = fader(L.pad), oscs = [];
    lp.connect(g); padLp = lp;
    for (const m of notes) for (const det of [-7, 7]) {
      const x = c.createOscillator(), a = c.createGain(); x.type = 'triangle'; x.frequency.value = mtof(m); x.detune.value = det + rnd(-2, 2);
      a.gain.value = .05; x.connect(a).connect(lp); x.start(); oscs.push(x);
    }
    return { stop: at => { g.gain.setTargetAtTime(0, at, .5); oscs.forEach(x => x.stop(at + 3)); } };
  },
  drone(o) {      // the look: root and fifth, detuned saws behind a resonant filter
    const r = (lastChord || F9).root, lp = filt('lowpass', 300, 5), g = fader(L.drone), oscs = [];
    lp.connect(g); droneLp = lp;
    for (const [m, det] of [[r + 12, -6], [r + 12, 6], [r + 19, 0], [r + 24, 3]]) {   // an octave up: phones can play it
      const x = c.createOscillator(), a = c.createGain(); x.type = 'sawtooth'; x.frequency.value = mtof(m); x.detune.value = det;
      a.gain.value = .09; x.connect(a).connect(lp); x.start(); oscs.push(x);
    }
    const t = c.currentTime;
    if (o.T && !o.noClock) { lp.frequency.setValueAtTime(300, t); lp.frequency.linearRampToValueAtTime(1400, t + o.T); }
    droneMoveT = o.noClock ? t : Infinity;
    return { stop: at => { g.gain.setTargetAtTime(0, at, .12); oscs.forEach(x => x.stop(at + 1)); } };
  },
};

// ------------------------------------------------------------------ the sequencer
function voice(pcs) {        // nearest notes to where the hand already is: smooth, close voicings
  const centre = Math.min(64, Math.max(56, voiced.reduce((a, b) => a + b) / voiced.length));
  voiced = pcs.map(pc => { let best = 0; for (let m = 50; m <= 76; m++) if (m % 12 === pc && (!best || Math.abs(m - centre) < Math.abs(best - centre))) best = m; return best; }).sort((a, b) => a - b);
  return voiced;
}
function bandStep(t0, M) {
  const bar = Math.floor(step / 8) % 8, pos = step % 8, t = t0 + (pos % 2 ? (SWING - .5) * 2 * E8 : 0), ch = chordAt(bar, pos);
  if (ch !== lastChord) { voice(ch.pcs); lastChord = ch; }
  if (pos === 0) comp = bar === 7 ? [[0, 3, 1], [4, 4, .85]] : pick(COMPS);
  if (M.ep) for (const [p, len, v] of comp) if (p === pos) voiced.forEach((m, i) => ep(IN.ep, t + i * rnd(.008, .016), m, len * E8, v * rnd(.8, 1)));
  if (M.bass) {
    const hits = bar === 7 ? [[0, 3, 1, 0], [4, 3, .9, 0]] : [[0, 3, 1, 0], [3, 1, .45, pick([7, 12])], [5, 2, .8, 0]];
    for (const [p, len, v, off] of hits) if (p === pos && (p !== 3 || Math.random() < .55)) bassNote(t, ch.root + off, len * E8 * .95, v);
  }
  if (M.drums) {
    if (pos === 0) thump(t, .45, 110, 44, .07, IN.drums);       // kicks kept soft: they only boom on headphones
    if (pos === 5) thump(t, .3, 110, 44, .07, IN.drums);
    if (pos === 3 && Math.random() < .3) thump(t, .22, 110, 44, .07, IN.drums);
    if (pos === 2 || pos === 6) { hiss(t, .5, 'bandpass', 1700, .8, .045, IN.drums); thump(t, .18, 200, 160, .03, IN.drums); }
    if (bar === 7 && pos === 7 && Math.random() < .5) hiss(t, .18, 'bandpass', 1900, .8, .03, IN.drums);
    if (Math.random() > .08) hiss(t, .3 * HATS[pos] * rnd(.7, 1), 'highpass', 7200, .5, .012, IN.drums);
  }
  if (M.mel) {
    if (phrase > 0) {
      if (Math.random() < .6) { deg = Math.max(0, Math.min(7, deg + pick([-2, -1, -1, 1, 1, 2]))); ep(IN.mel, t, 72 + PENTA[deg % 5] + 12 * Math.floor(deg / 5), E8 * rnd(1.5, 3), rnd(.55, .8), 1.5); phrase--; }
    } else if (Math.random() < .035 * M.mel) phrase = 3 + Math.floor(rnd(0, 4));
  }
}
function scheduleUntil(until) {
  const M = MOODS[want] || {}, now = c.currentTime;
  if (nextT < now) nextT = now + .05;                  // after a pause: no burst of missed notes
  if (heartT < now) heartT = now + .15;
  if (bellT < now) bellT = now + rnd(.3, 1.6);
  while (nextT < until) { if (M.ep || M.bass || M.drums || M.mel) bandStep(nextT, M); step++; nextT += E8; }
  if (M.heart) while (heartT < until) { beat(heartT, 1); beat(heartT + .27, .6); heartT += 60 / rnd(70, 86); }
  if (M.bells) while (bellT < until) { ep(L.bells, bellT, pick([77, 79, 81, 84, 86, 89]), 2.4, rnd(.4, .65), 1.8); bellT += .45 - Math.log(1 - Math.random()) * 2; }
  if (M.pad && padLp && now > padMoveT) { padLp.frequency.setTargetAtTime(rnd(380, 950), now, 1.4); padMoveT = now + rnd(1.7, 5.5); }
  if (M.drone && droneLp && now > droneMoveT) { droneLp.frequency.setTargetAtTime(rnd(300, 1200), now, .8); droneMoveT = now + rnd(.6, 2.2); }
}
function tick() {
  if (!c || c.state !== 'running' || !on || isMuted() || want === 'off') return;
  scheduleUntil(c.currentTime + .22);
}

// ------------------------------------------------------------------ moods
function contOpts(k) { return k === 'pad' ? { notes: want === 'bake' ? [53, 57, 60, 64] : [55, 60, 62, 67] } : k === 'drone' ? opts : {}; }
function contKey(k, o) { return k === 'pad' ? o.notes.join() : k; }    // a pad with other notes is a new pad
function apply() {
  if (!build()) return;
  const live = on && !isMuted(), M = live ? (MOODS[want] || {}) : {}, now = c.currentTime;
  hold(out.gain, now); out.gain.setTargetAtTime(live ? LEVEL : 0, now, .3);
  for (const k of Object.keys(BASE)) {
    const lv = (M[k] || 0) * BASE[k], g = L[k].gain;
    hold(g, now); g.setTargetAtTime(lv, now, lv ? .5 : .25);
    if (!CONT[k]) continue;
    const o = contOpts(k), key = contKey(k, o);
    if (cont[k] && (!lv || cont[k].key !== key)) { cont[k].stop(now); cont[k] = null; }
    if (lv && !cont[k]) { cont[k] = CONT[k](o); cont[k].key = key; }
  }
}
function hold(p, t) { if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else { const v = p.value; p.cancelScheduledValues(t); p.setValueAtTime(v, t); } }

/** Set the music for this part of the game: menu, pie, brief, look ({T, noClock}), think, bake or off. */
export function mood(name, o = {}) {
  if (name === want && name !== 'look') return;
  if (name === 'look' && cont.drone) { cont.drone.stop(c.currentTime); cont.drone = null; }
  want = name; opts = o; if (c || audio()) apply();
}
/** Start the clock (after the first tap has unlocked audio). Safe to call again. */
export function start() { if (!build()) return; if (!timer) timer = setInterval(tick, 40); apply(); }
/** Dip under a big sound effect (a roast, a level up). */
export function duck(depth = .35, secs = 1.6) {
  if (!built || !on || isMuted()) return;
  const now = c.currentTime; duckUntil = now + secs;
  hold(out.gain, now); out.gain.setTargetAtTime(LEVEL * depth, now, .04); out.gain.setTargetAtTime(LEVEL, now + secs, .6);
}
export function setOn(v) { on = !!v; if (built) apply(); }
export const isOn = () => on;
export function sync() { if (built) apply(); }         // after the sound button changes
/** Suspend all audio while the app is in the background (the Android app calls window.BS_PAUSE too). */
export function pause(p) { const a = audio(); if (!a) return; try { (p ? a.suspend() : a.resume()).catch(() => {}); } catch { /* old WebView */ } }
document.addEventListener('visibilitychange', () => pause(document.hidden));
window.BS_PAUSE = pause;

/** Test and preview hook: render `sec` seconds of a mood offline and return the AudioBuffer. */
export async function render(sec, name = 'menu', o = {}) {
  const oc = new OfflineAudioContext(2, Math.round(sec * 44100), 44100);
  const saved = [c, out, verb, noiseBuf, L, IN, cont, built, want, opts, nextT, step, padLp, droneLp];
  c = oc; out = null; L = {}; IN = {}; cont = {}; built = false; nextT = 0; step = 0; heartT = bellT = padMoveT = 0;
  want = name; opts = o; build(); out.gain.value = LEVEL;
  for (const k of Object.keys(BASE)) {
    const lv = (MOODS[name][k] || 0) * BASE[k]; L[k].gain.value = lv;
    if (lv && CONT[k]) cont[k] = CONT[k](contOpts(k));
  }
  scheduleUntil(sec);
  const buf = await oc.startRendering();
  [c, out, verb, noiseBuf, L, IN, cont, built, want, opts, nextT, step, padLp, droneLp] = saved;
  return buf;
}
window.BS_MUSIC = { mood, render, state: () => ({ want, on, running: c?.state, built }) };
