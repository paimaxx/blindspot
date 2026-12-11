// Blind Spot — puzzle engine. Pure JS (no Three.js), runs in the browser and in Node.
// A puzzle is fully determined by its key ("L1".."L12" or "D2026-12-04"), so every
// player sees the same bag and the global stats compare like with like.
//
// FAIRNESS CONTRACT: every fruit that counts toward the answer is visible (>=30% of
// its face, net ignored) for at least MIN_SEEN seconds of the viewing window.
// Hiders are fruit visible for less than ~1.2 s in total.

export const isApple = it => it.kind === 'red' || it.kind === 'green';
export const FPS = 15;               // visibility sampling rate
export const R = 0.5;                // apple radius (world units)
const MIN_SEEN = 0.27;               // seconds an apple must be >=30% visible
const HIDER_MAX = 1.0;               // seconds at >=50% in view; below this an apple is a "hider"

// ------------------------------------------------------------------ rng
export function hashStr(s) {
  let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return (h ^= h >>> 16) >>> 0; };
}
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * f());
  f.pick = arr => arr[Math.floor(f() * arr.length)];
  return f;
}

// ------------------------------------------------------------------ levels
// Every bag: the player is only told "count the apples". After the lights go out they get the
// count question plus surprise questions they were never warned about (inattentional blindness).
//   ask:     surprise questions: 'green' | 'dir' | 'lemon' | 'track' | 'ring'
//   lemon:   a lemon is really in the bag (the lemon question is also asked when there is none)
//   flicker: mid-look the screen blinks and one red apple becomes green (change blindness)
//   track:   one apple glows gold for the first second; later you must find it again (object tracking)
//   vanish:  an apple is removed while hidden; the count is what's there when the lights go out
//   size:    spread of apple sizes; big apples make a bag look like it holds fewer (numerosity bias)
//   hand:    a hand on a sleeve reaches in front of the bag mid-look and covers part of it for about a second
//   thief:   ...and leaves with an apple (in plain view); the count is what's left in the bag
//   ring:    (question) was the hand wearing a ring? Everyone watches the apples, nobody the hand
//   tomato:  this many tomatoes ride along: round and red, but not apples (they don't count)
//   same:    every red apple wears the same skin, so there are no landmarks to remember
//   noClock: no timer bar: the lights go out without warning, so the count can't be paced
//   anchor:  offset of the number printed on the bag's label from the true count (incidental anchoring)
export const LEVELS = [
  { n: 8,  T: 6.0, w: 1.3, tilt: .08, anchor: +2, ask: [] },
  { n: 10, T: 5.5, w: 1.45, tilt: .09, size: .2, anchor: -2, hiders: 1, ask: ['dir'] },
  { n: 11, T: 5.5, w: 1.5, tilt: .10, decoy: 1, tomato: 1, hiders: 1, anchor: +2, ask: ['lemon'] },
  { n: 12, T: 5.0, w: 1.6, tilt: .10, same: true, hiders: 1, reverse: .55, anchor: -1, ask: ['dir'] },
  { n: 12, T: 5.0, w: 1.55, tilt: .10, hand: true, green: 3, greenHider: true, tomato: 1, anchor: -2, ask: ['green', 'ring'] },
  { n: 13, T: 5.5, w: 1.45, tilt: .10, same: true, track: true, hiders: 1, anchor: +1, ask: ['track'] },
  { n: 13, T: 5.0, w: 1.7, tilt: .09, hand: true, thief: true, tomato: 1, hiders: 1, anchor: -2, ask: ['lemon'] },
  { n: 13, T: 5.0, w: 1.55, tilt: .10, same: true, green: 2, flicker: true, hiders: 1, noClock: true, anchor: +2, ask: ['green'] },
  { n: 14, T: 5.5, w: 1.55, tilt: .10, vanish: true, size: .22, tomato: 2, noClock: true, anchor: +1, ask: ['dir'] },
  { n: 14, T: 5.0, w: 1.6, tilt: .16, net: 1.6, size: .25, same: true, hand: true, thief: true, hiders: 2, noClock: true, anchor: -2, ask: ['ring', 'lemon'] },
  { n: 15, T: 5.5, w: 1.6, tilt: .12, same: true, tomato: 1, track: true, reverse: .5, wobbleSpeed: true, hiders: 1, noClock: true, anchor: +2, ask: ['track', 'dir'] },
  { n: 15, T: 4.8, w: 1.7, tilt: .12, lemon: true, hand: true, tomato: 1, hiders: 2, noClock: true, anchor: -1, ask: ['ring', 'lemon'] },
  { n: 16, T: 5.0, w: 1.7, tilt: .12, same: true, tomato: 2, green: 2, flicker: true, vanish: true, hiders: 2, size: .2, noClock: true, anchor: -2, ask: ['green', 'lemon'] },
  { n: 16, T: 5.0, w: 1.75, tilt: .12, same: true, hand: true, thief: true, reverse: .6, hiders: 2, noClock: true, anchor: +2, ask: ['dir', 'ring'] },
  { n: 17, T: 5.0, w: 1.75, tilt: .12, same: true, hand: true, thief: true, vanish: true, tomato: 2, hiders: 2, size: .2, noClock: true, anchor: -2, ask: ['ring', 'lemon'] },
];

function dailyLevel(key) {
  const r = rng(hashStr('daily:' + key)());
  const ask = [], lv = { n: r.int(12, 16), same: r() < .55, noClock: r() < .6, T: r.range(4.5, 6), w: r.range(1.4, 1.9), tilt: r.range(.08, .14), size: r() < .5 ? r.range(.15, .25) : 0,
    hiders: r.int(1, 2), reverse: r() < .45 ? r.range(.4, .6) : 0, wobbleSpeed: r() < .4, net: r() < .3 ? 1.5 : 1,
    anchor: r.pick([-2, -1, 1, 2]), vanish: r() < .3 };
  lv.hand = r() < .6; lv.thief = lv.hand && r() < .45;
  const pool = ['green', 'dir', 'lemon', 'track'].concat(lv.hand ? ['ring', 'ring'] : []);
  for (let k = 0; k < 2; k++) { const q = pool.splice(r.int(0, pool.length - 1), 1)[0]; if (ask.includes(q)) k--; else ask.push(q); }
  if (ask.includes('green')) { lv.green = r.int(2, 3); lv.flicker = r() < .5; lv.greenHider = !lv.flicker; }
  if (ask.includes('lemon')) lv.lemon = r() < .5;
  lv.tomato = r() < .55 ? r.int(1, 2) : 0;
  if (ask.includes('track')) lv.track = true;
  return { ...lv, ask };
}

export function levelFor(key) {
  if (key[0] === 'L') { const i = parseInt(key.slice(1)); return { ...LEVELS[i - 1], index: i }; }
  return { ...dailyLevel(key), index: 0 };
}

// ------------------------------------------------------------------ cast
const RED = ['apple_gala_a', 'apple_gala_b', 'apple_gala_c', 'apple_crimson'];
function cast(lv, r) {
  const items = [];
  const greens = lv.green || lv.decoy || 0;
  const skin = r.pick(RED);
  for (let i = 0; i < lv.n; i++) items.push({ mesh: i < greens ? 'apple_green' : lv.same ? skin : r.pick(RED), kind: i < greens ? 'green' : 'red' });
  if (lv.lemon) items.push({ mesh: 'lemon', kind: 'lemon' });
  for (let i = 0; i < (lv.tomato || 0); i++) items.push({ mesh: 'tomato', kind: 'tomato' });
  for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [items[i], items[j]] = [items[j], items[i]]; }
  return items;
}

// ------------------------------------------------------------------ physics layout
// Bag hangs from the origin, Y up. Gravity down, net tension pulls toward the axis
// (stronger higher up, which makes the teardrop), a bowl catches the bottom.
export const TUNE = { squeeze: 0.02, grav: 0.004, axis: 0.012, core: 0.2 };
function layout(count, r, core = [], round = false, size = 0) {
  const grav = round ? TUNE.grav * 0.25 : TUNE.grav, axis = round ? 0 : TUNE.axis;
  // The stretched net squeezes the bunch toward its middle from every side; a little
  // gravity makes the teardrop, a pull toward the string keeps it centred under it.
  const radii = Array.from({ length: count }, () => R * r.range(1 - Math.max(.07, size), 1 + Math.max(.07, size)));
  const p = radii.map(() => [r.range(-1.2, 1.2), r.range(-1.2, 1.2), r.range(-1.2, 1.2)]);
  for (let it = 0; it < 500; it++) {
    const m = [0, 0, 0];
    p.forEach(q => { m[0] += q[0] / count; m[1] += q[1] / count; m[2] += q[2] / count; });
    for (let i = 0; i < count; i++) {
      const q = p[i], k = core.includes(i) && it > 40 ? TUNE.core : TUNE.squeeze;
      for (let a = 0; a < 3; a++) q[a] += (m[a] - q[a]) * k;
      q[1] -= grav * (q[1] < m[1] ? 1 : 0.3);
      q[0] *= 1 - axis; q[2] *= 1 - axis;
    }
    for (let pass = 0; pass < 3; pass++)
      for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) {
        const a = p[i], b = p[j];
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
        const d = Math.hypot(dx, dy, dz) || 1e-6, mm = (radii[i] + radii[j]) * 0.985;
        if (d < mm) { const s = (mm - d) / d * 0.5; a[0] -= dx * s; a[1] -= dy * s; a[2] -= dz * s; b[0] += dx * s; b[1] += dy * s; b[2] += dz * s; }
      }
  }
  // centre under the string; hang it so the top of the bunch sits 1.6 below the knot
  const cx = p.reduce((a, q) => a + q[0], 0) / count, cz = p.reduce((a, q) => a + q[2], 0) / count;
  p.forEach(q => { q[0] -= cx; q[2] -= cz; });
  const top = Math.max(...p.map((q, i) => q[1] + radii[i]));
  p.forEach(q => { q[1] -= top + 1.6; });
  return { pos: p, radii, top: -1.6, bottom: Math.min(...p.map((q, i) => q[1] - radii[i])) };
}

// ------------------------------------------------------------------ motion
// Pose at time t: spin about the string, plus a pendulum tilt. Deterministic.
export function makeMotion(lv, r) {
  const dt = 1 / 240, T = lv.T + 30;                     // long tail for the replay
  const dir = r() < .5 ? 1 : -1, p1 = r.range(0, 6.28), p2 = r.range(0, 6.28), p3 = r.range(0, 6.28);
  const tipAt = r.range(.35, .7) * lv.T, tipSign = r() < .5 ? 1 : -1;
  const steps = Math.ceil(T / dt) + 2, ang = new Float32Array(steps);
  let a = r.range(0, 6.28);
  for (let i = 0; i < steps; i++) {
    const t = i * dt;
    let w = lv.w * dir;
    if (lv.reverse) { const tr = lv.reverse * lv.T, s = Math.min(1, Math.max(0, (t - tr) / 0.7)); w *= 1 - 2 * (s * s * (3 - 2 * s)); }
    if (lv.wobbleSpeed) w *= 1 + 0.55 * Math.sin(1.1 * t + p3);
    ang[i] = a; a += w * dt;
  }
  const tilt = lv.tilt;
  return {
    reverseAt: lv.reverse ? lv.reverse * lv.T : null,
    pose(t) {
      const f = Math.min(steps - 2, Math.max(0, t / dt)), i = Math.floor(f), u = f - i;
      const tip = (lv.hiders || lv.greenHider) ? 0.30 * Math.exp(-(((t - tipAt) / 0.55) ** 2)) * tipSign : 0;
      return {
        spin: ang[i] * (1 - u) + ang[i + 1] * u,
        tx: tilt * Math.sin(1.9 * t + p1) + tip,
        tz: tilt * 0.7 * Math.sin(1.45 * t + p2),
      };
    },
  };
}

// ------------------------------------------------------------------ the hand
// A hand on a sleeve reaches in from one side, in front of the bag, holds still for a moment, and leaves.
// Coordinates are in the bag's plane (z = 0); the game scales the mesh so its silhouette lands exactly here.
// HAND_BOX is the mesh silhouette relative to the fingertip (y up), measured from the Blender model;
// the fairness check uses it grown by HAND_PAD to cover perspective and finger wiggle.
export const HAND_BOX = { len: 2.05, up: 0.53, down: 0.61 };
const HAND_PAD = 0.24;
export function makeHand(lv, r, lay) {
  const s = r() < .5 ? 1 : -1, mid = (lay.top + lay.bottom) / 2;
  const enter = 0.4, hold = r.range(.75, 1.0), leave = lv.thief ? 0.55 : 0.4;
  const t0 = r.range(.28, .5) * lv.T, reach = r.range(.15, .5);
  const y = mid + r.range(-.45, .3), z = Math.max(...lay.pos.map((p, i) => Math.hypot(p[0], p[2]) + lay.radii[i])) + 0.5;
  const out = s * 5.2, inn = -s * reach;
  const ease = k => k * k * (3 - 2 * k);
  return {
    side: s, y, z, t0, enter, hold, leave, ring: lv.ask.includes('ring') ? r() < .5 : r() < .3,
    grabAt: t0 + enter + hold * 0.5,
    // fingertip x at time t, or null when the hand is out of the picture
    tip(t) {
      const u = t - t0;
      if (u <= 0 || u >= enter + hold + leave) return null;
      if (u < enter) return out + (inn - out) * ease(u / enter);
      if (u < enter + hold) return inn + s * 0.04 * Math.sin((u - enter) * 9);
      return inn + (out - inn) * ease((u - enter - hold) / leave);
    },
    // fairness occluder at time t: is a point of the bag's plane behind the hand?
    occ(t) {
      const x0 = this.tip(t); if (x0 == null) return null;
      const lo = y - HAND_BOX.down - HAND_PAD, hi = y + HAND_BOX.up + HAND_PAD, e = x0 - s * HAND_PAD;
      return (px, py) => py > lo && py < hi && (s > 0 ? px > e : px < e);
    },
  };
}

// world position of a bag-local point under a pose: R = Rz(tz) * Rx(tx) * Ry(spin)  (Three.js 'ZXY' order)
export function apply(pose, v) {
  let [x, y, z] = v;
  const cs = Math.cos(pose.spin), ss = Math.sin(pose.spin);
  [x, z] = [x * cs + z * ss, -x * ss + z * cs];
  const cx = Math.cos(pose.tx), sx = Math.sin(pose.tx);
  [y, z] = [y * cx - z * sx, y * sx + z * cx];
  const cz = Math.cos(pose.tz), sz = Math.sin(pose.tz);
  [x, y] = [x * cz - y * sz, x * sz + y * cz];
  return [x, y, z];
}

// ------------------------------------------------------------------ visibility (camera looks down -Z)
const SAMPLES = (() => {
  const out = [], n = 64, g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) { const y = 1 - (i + .5) / n * 2, rr = Math.sqrt(1 - y * y); out.push([Math.cos(g * i) * rr, y, Math.sin(g * i) * rr]); }
  return out;
})();

export function visibleFractions(centers, radii, alive, occ = null) {
  const n = centers.length, out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (!alive[i]) continue;
    let tot = 0, vis = 0;
    const c = centers[i], ri = radii[i];
    for (const s of SAMPLES) {
      if (s[2] <= 0.05) continue;                         // back-facing
      const px = c[0] + s[0] * ri, py = c[1] + s[1] * ri, pz = c[2] + s[2] * ri;
      tot += s[2];
      let hit = occ ? occ(px, py) : false;
      for (let j = 0; j < n && !hit; j++) {
        if (j === i || !alive[j]) continue;
        const cj = centers[j], dx = px - cj[0], dy = py - cj[1], d2 = dx * dx + dy * dy, rj = radii[j];
        if (d2 < rj * rj && cj[2] + Math.sqrt(rj * rj - d2) > pz + 1e-3) hit = true;
      }
      if (!hit) vis += s[2];
    }
    out[i] = tot ? vis / tot : 0;
  }
  return out;
}

// removed: [{ index, t }] fruit that leave the bag at time t (vanish, the thief)
function scan(lay, motion, T, removed = [], hand = null) {
  const frames = Math.ceil(T * FPS), n = lay.pos.length;
  const vis = Array.from({ length: n }, () => new Float32Array(frames));
  for (let f = 0; f < frames; f++) {
    const pose = motion.pose(f / FPS);
    const centers = lay.pos.map(p => apply(pose, p));
    const alive = lay.pos.map((_, i) => !removed.some(g => g.index === i && f / FPS >= g.t));
    const v = visibleFractions(centers, lay.radii, alive, hand && hand.occ(f / FPS));
    for (let i = 0; i < n; i++) vis[i][f] = v[i];
  }
  return vis;
}

const seenSeconds = (arr, th = 0.3) => arr.reduce((s, v) => s + (v >= th ? 1 : 0), 0) / FPS;

// ------------------------------------------------------------------ build
const sum = (a, lo, hi) => { let s = 0; for (let f = lo; f < hi; f++) s += a[f]; return s; };

// If a bag can't be made fair, loosen one trick at a time (deterministic, so everyone still gets the same bag).
const RELAX = [lv => lv, lv => ({ ...lv, vanish: false }), lv => ({ ...lv, vanish: false, tomato: Math.min(1, lv.tomato || 0), flicker: false, greenHider: !!lv.green }),
  lv => ({ ...RELAX[2](lv), n: lv.n - 1 }), lv => ({ ...RELAX[2](lv), n: lv.n - 2, hiders: Math.min(1, lv.hiders || 0) }),
  lv => ({ ...RELAX[2](lv), n: lv.n - 2, hiders: Math.min(1, lv.hiders || 0), thief: false })];
export function makePuzzle(key) {
  for (let k = 0; ; k++) {
    try { return buildPuzzle(key, RELAX[k](levelFor(key)), k ? 40 : key[0] === 'D' ? 70 : 150); } catch (e) { if (k === RELAX.length - 1) throw e; }
  }
}
function buildPuzzle(key, lv, tries) {
  const root = hashStr('blindspot:' + key);
  const items = cast(lv, rng(root()));
  const cr = rng(root());
  const pickIdx = pred => { const ids = items.map((it, i) => pred(it, i) ? i : -1).filter(i => i >= 0); return ids[Math.floor(cr() * ids.length)]; };
  const core = [];
  for (let h = 0; h < (lv.hiders || 0); h++) core.push(pickIdx((it, i) => it.kind === 'red' && !core.includes(i)));
  if (lv.greenHider) core.push(pickIdx(it => it.kind === 'green'));
  if (lv.lemon) core.push(items.findIndex(it => it.kind === 'lemon'));
  const F = Math.ceil(lv.T * FPS);
  let best = null;
  for (let attempt = 0; attempt < tries; attempt++) {
    if (best && attempt >= 40) break;               // a fair bag exists: stop polishing it (keeps phones quick)
    const r = rng(root());
    const lay = layout(items.length, r, core, core.length > 0 || !!lv.vanish, lv.size || 0);
    const motion = makeMotion(lv, r);
    const hand = lv.hand ? makeHand(lv, rng(Math.floor(r() * 4294967296)), lay) : null;
    let vanish = null, thief = null, vis = scan(lay, motion, lv.T, [], hand);
    // the thief: the hand takes an apple that was clearly seen before it arrived, from right under its fingers
    if (lv.thief) {
      const tg = hand.grabAt, pose = motion.pose(tg), x0 = hand.tip(tg), f0 = Math.floor(hand.t0 * FPS), cands = [];
      items.forEach((it, i) => {
        if (it.kind !== 'red' || core.includes(i)) return;
        const c = apply(pose, lay.pos[i]), dx = (c[0] - x0) * hand.side;
        if (c[2] > 0 && dx > 0.25 && dx < 1.4 && Math.abs(c[1] - hand.y) < 0.35 && seenSeconds(vis[i].subarray(0, f0), 0.5) >= 0.8) cands.push(i);
      });
      if (!cands.length) continue;
      thief = { index: r.pick(cands), t: tg };
      vis = scan(lay, motion, lv.T, [thief], hand);
    }
    if (lv.vanish) {
      const f0 = Math.floor(F * .35), f1 = Math.floor(F * .75), need = Math.round(.35 * FPS), cands = [];
      items.forEach((it, i) => {
        if (it.kind !== 'red' || core.includes(i) || (thief && thief.index === i) || seenSeconds(vis[i].subarray(0, f0)) < 0.5) return;
        for (let f = f0; f < f1; f++) {
          let ok = true;
          for (let k = -need; k <= need && ok; k++) if (vis[i][f + k] > 0.04) ok = false;
          if (ok) { cands.push({ index: i, t: f / FPS }); break; }
        }
      });
      if (!cands.length) continue;
      vanish = r.pick(cands);
      vis = scan(lay, motion, lv.T, [vanish, thief].filter(Boolean), hand);
    }
    const gone = i => (vanish && vanish.index === i) || (thief && thief.index === i);
    // flicker: a red apple in clear view at the blink turns green, and stays in view a while after
    let flicker = null;
    if (lv.flicker) {
      const fb = Math.floor(F * r.range(.45, .6)), cands = [];
      items.forEach((it, i) => {
        if (it.kind !== 'red' || gone(i) || core.includes(i)) return;
        if (vis[i][fb] >= 0.6 && seenSeconds(vis[i].subarray(0, fb)) >= 0.6 && seenSeconds(vis[i].subarray(fb + 2)) >= 0.6) cands.push(i);
      });
      if (!cands.length) continue;
      flicker = { index: r.pick(cands), t: fb / FPS };
    }
    // tracking: the gold apple is in clear view while it glows and when the lights go out
    let track = null;
    if (lv.track) {
      const g = Math.round(1.4 * FPS), cands = [];
      items.forEach((it, i) => {
        if (it.kind !== 'red' || gone(i) || core.includes(i) || (flicker && flicker.index === i)) return;
        if (sum(vis[i], 0, g) / g >= 0.5 && vis[i][F - 1] >= 0.5) cands.push(i);
      });
      if (!cands.length) continue;
      track = { index: r.pick(cands), glow: 1.4 };
    }
    const seen = vis.map(a => seenSeconds(a));
    const clear = vis.map(a => seenSeconds(a, 0.5));
    const counted = items.map((it, i) => !gone(i) && isApple(it));
    if (!seen.every((s, i) => gone(i) || s >= MIN_SEEN)) continue;   // fairness: everything in the bag can be seen (lemon, tomatoes too)
    if (items.some((it, i) => it.kind === 'tomato' && clear[i] < 0.6)) continue;   // tomatoes get a proper look: the calyx is the tell
    const hiders = clear.map((s, i) => ({ i, s })).filter(o => counted[o.i] && o.s < HIDER_MAX);
    let score = 0;
    if (lv.hiders) score += Math.min(hiders.length, lv.hiders) * 10 - Math.max(0, hiders.length - lv.hiders - 1) * 4;
    if (lv.greenHider) score += hiders.some(h => items[h.i].kind === 'green') ? 10 : 0;
    if (lv.lemon) { const li = items.findIndex(it => it.kind === 'lemon'); score += clear[li] < 1.2 ? 8 : 0; }
    if (!best || score > best.score) best = { score, lay, motion, hand, thief, vanish, flicker, track, vis, seen, clear, hiders: hiders.map(h => h.i), attempt };
    const target = (lv.hiders || 0) * 10 + (lv.greenHider ? 10 : 0) + (lv.lemon ? 8 : 0);
    if (score >= target) break;
  }
  if (!best) throw new Error('no fair layout for ' + key);
  const { lay, motion, hand, thief, vanish, flicker, track, vis, seen, clear, hiders, attempt } = best;
  const count = lv.n - (vanish ? 1 : 0) - (thief ? 1 : 0);
  const greens = items.filter((it, i) => it.kind === 'green' && !(vanish && vanish.index === i)).length + (flicker ? 1 : 0);
  const p0 = motion.pose(lv.T - 0.08), p1 = motion.pose(lv.T);
  const dir = p1.spin - p0.spin > 0 ? 'right' : 'left';
  const endVisible = items.map((_, i) => i).filter(i => vis[i][Math.ceil(lv.T * FPS) - 1] >= 0.35);
  const questions = [{ id: 'count', type: 'number', text: 'How many apples were in the bag when the lights went out?', truth: count }];
  for (const q of lv.ask) {
    if (q === 'green') questions.push({ id: 'green', type: 'number', text: 'How many of them were green?', truth: greens });
    if (q === 'dir') questions.push({ id: 'dir', type: 'choice', text: 'Which way was the front of the bag moving at the end?', options: [['left', 'Left'], ['right', 'Right']], truth: dir });
    if (q === 'lemon') questions.push({ id: 'lemon', type: 'choice', text: 'Was there anything in the bag that was not an apple?', options: [['yes', 'Yes'], ['no', 'No']], truth: lv.lemon || lv.tomato ? 'yes' : 'no' });
    if (q === 'ring' && hand) questions.push({ id: 'ring', type: 'choice', text: 'The hand that reached in: was it wearing a ring?', options: [['yes', 'Yes'], ['no', 'No']], truth: hand.ring ? 'yes' : 'no' });
    if (q === 'track') questions.push({ id: 'track', type: 'tap', text: 'One apple glowed gold at the very start. Tap it.', truth: track.index });
  }
  return {
    key, level: lv, items, hand, thief, vanish, flicker, track, seen, clear, hiders, attempt, questions, endVisible, dir,
    truth: count, tomatoes: lv.tomato || 0, anchor: lv.anchor ? count + lv.anchor : null,
    fruit: items.map((it, i) => ({ ...it, pos: lay.pos[i], r: lay.radii[i], counted: isApple(it) && !(vanish && vanish.index === i) && !(thief && thief.index === i) })),
    top: lay.top, bottom: lay.bottom, motion,
  };
}

export function todayKey(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `D${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
