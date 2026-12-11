// Gala's Bakery: the game around the bags.
// Every bag drops its apples into a basket (fresh if you passed it, bruised if it fooled you). Every 3 bags
// comes Pie Night: three quick games for the eyes (slice, lattice, bake). The pie's score earns coins and
// coins build the bakery, piece by piece. Your mistakes come back: a tomato you counted as an apple goes
// into the pie, and an apple you counted after Sticky Fingers (the hand) stole it leaves a gap.
import { sfx, buzz } from './sfx.js';
import * as J from './juice.js';
import * as Mu from './music.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const TAU = Math.PI * 2;

export const PIE_EVERY = 3;
export const BUILDS = [
  { name: 'Brick oven', cost: 100, line: 'Every bakery starts with fire.' },
  { name: 'The shop', cost: 220, line: 'Walls, a door, a window. Very official.' },
  { name: 'Striped awning', cost: 360, line: 'Now it looks like a real bakery.' },
  { name: 'Pie window', cost: 520, line: 'Pies in the window. People stop and stare.' },
  { name: 'Neon sign', cost: 720, line: "GALA'S, in glowing red. The street is jealous." },
  { name: 'Golden Gala', cost: 1000, line: 'A golden statue of yours truly. About time.' },
];

let P, save, setSheet, showTitle;
const neon = () => P && P.name ? `GALA & ${P.name.toUpperCase()}` : "GALA'S";           // your name, in lights
const buildLine = i => i === 4 && P.name ? `${neon()}, in glowing red. You're famous now.` : BUILDS[i].line;
const B = () => P.bake;
export function init(o) {
  ({ prof: P, save, setSheet, showTitle } = o);
  P.bake = Object.assign({ bags: 0, coins: 0, built: 0, pies: 0, best: 0, sticky: 0 }, P.bake || {});
  P.bake.basket = Object.assign({ good: 0, bruised: 0, tomatoes: 0, ghosts: 0 }, P.bake.basket || {});
}
export const pieReady = () => B().bags >= PIE_EVERY;

// ------------------------------------------------------------------ the basket
// Called once per finished bag. Works out what the player's count put into the basket.
export function addBag(p, A, ok) {
  const b = B(), k = b.basket, diff = (A.count ?? p.truth) - p.truth;
  const kind = p.thief && p.tomatoes && diff === p.tomatoes + 1 ? 'both'
    : p.thief && diff === 1 ? 'ghost'
    : p.tomatoes && diff === p.tomatoes ? 'tomato' : null;
  const tom = kind === 'both' || kind === 'tomato' ? p.tomatoes : 0, ghost = kind === 'both' || kind === 'ghost' ? 1 : 0;
  if (ok) k.good += p.truth; else k.bruised += p.truth;
  k.tomatoes += tom; k.ghosts += ghost;
  if (p.thief) b.sticky++;
  b.bags++;
  save();
  return { apples: p.truth, ok, tom, ghost };
}
export function basketNote(r) {
  const b = B(), left = PIE_EVERY - b.bags;
  return `<p class="basket-note"><span class="bn-ico" aria-hidden="true">🧺</span><span>+${r.apples} ${r.ok ? 'fresh' : 'bruised'} apples`
    + (r.tom ? ` · and ${plural(r.tom, 'tomato', 'tomatoes')} you counted` : '') + (r.ghost ? ' · and a ghost apple Sticky took' : '')
    + `</span><b>${left > 0 ? `Pie Night in ${plural(left, 'bag')}` : 'Pie Night is ready'}</b></p>`;
}

// ------------------------------------------------------------------ the bakery picture (one SVG, pieces switch on as they're built)
const APPLE = 'M60 26 C44 14 16 20 14 50 C12 80 34 108 52 106 C56 105 58 103 60 103 C62 103 64 105 68 106 C86 108 108 80 106 50 C104 20 76 14 60 26 Z';
let uid = 0;
export function scene(built, sticky = 0, fresh = 0) {
  const u = 'bk' + (++uid), nw = i => fresh === i ? ' class="bk-new"' : '';
  const stripes = (x0, n, w, y0, h, a, b) => Array.from({ length: n }, (_, i) =>
    `<path d="M${x0 + i * w} ${y0}h${w}v${h}a${w / 2} ${w / 2} 0 0 1 -${w} 0z" fill="${i % 2 ? b : a}"/>`).join('');
  return `<svg class="bk-svg" viewBox="0 0 360 200" role="img" aria-label="Gala's Bakery, ${built} of ${BUILDS.length} built">
  <defs><linearGradient id="${u}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1220"/><stop offset="1" stop-color="#3d2419"/></linearGradient>
    <linearGradient id="${u}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe3a3"/><stop offset="1" stop-color="#e8923a"/></linearGradient>
    <linearGradient id="${u}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff1a8"/><stop offset=".5" stop-color="#f2c230"/><stop offset="1" stop-color="#b8861a"/></linearGradient>
    <filter id="${u}n" x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
  <rect width="360" height="200" rx="16" fill="url(#${u}s)"/>
  <circle cx="318" cy="30" r="11" fill="#f4ecdf" opacity=".85"/><g fill="#f4ecdf" opacity=".5"><circle cx="40" cy="24" r="1.2"/><circle cx="96" cy="40" r="1"/><circle cx="250" cy="18" r="1.3"/><circle cx="210" cy="44" r=".9"/><circle cx="150" cy="22" r="1"/></g>
  <rect y="170" width="360" height="30" fill="#1d1411"/><rect y="168" width="360" height="4" fill="#5a4033"/>
  ${built < 2 ? `<rect x="110" y="72" width="140" height="98" fill="none" stroke="#f4ecdf55" stroke-width="2" stroke-dasharray="6 5"/>
    <rect x="176" y="122" width="6" height="48" fill="#8a5a3a"/><rect x="138" y="98" width="84" height="34" rx="4" fill="#c89a6a"/>
    <text x="180" y="112" text-anchor="middle" font-size="9" font-weight="800" fill="#1d1411" font-family="Unbounded,sans-serif">COMING SOON</text>
    <text x="180" y="125" text-anchor="middle" font-size="8" font-weight="700" fill="#5a3a24" font-family="DM Sans,sans-serif">Gala's Bakery</text>` : ''}
  ${built >= 1 ? `<g${nw(1)}><rect x="60" y="80" width="12" height="40" fill="#8c3b2a"/>
    <g class="bk-smoke" fill="#f4ecdf"><circle cx="66" cy="70" r="5" opacity=".25"/><circle cx="72" cy="57" r="7" opacity=".18"/><circle cx="64" cy="43" r="9" opacity=".12"/></g>
    <path d="M30 170V140Q30 104 66 104Q102 104 102 140V170Z" fill="#b5523a"/>
    <path d="M34 132H98M31 150H101M50 116V132M82 116V132M44 132V150M66 132V150M88 132V150" stroke="#8c3b2a" stroke-width="2" fill="none"/>
    <path d="M48 170V150Q48 132 66 132Q84 132 84 150V170Z" fill="#2a120c"/><ellipse cx="66" cy="163" rx="13" ry="6" fill="#ff9a3a"/><ellipse cx="66" cy="164" rx="7" ry="3.5" fill="#ffe08a"/></g>` : ''}
  ${built >= 2 ? `<g${nw(2)}><rect x="110" y="72" width="140" height="98" fill="#f4ecdf"/><rect x="104" y="64" width="152" height="10" rx="2" fill="#7a2a1e"/><rect x="110" y="162" width="140" height="8" fill="#d8cbb8"/>
    <rect x="122" y="106" width="66" height="48" rx="3" fill="url(#${u}w)" stroke="#7a2a1e" stroke-width="3"/><path d="M155 106V154" stroke="#7a2a1e" stroke-width="2"/>
    <rect x="200" y="106" width="38" height="64" rx="3" fill="#d42f24"/><rect x="207" y="113" width="24" height="18" rx="2" fill="#ffd98a"/><circle cx="232" cy="142" r="2.2" fill="#f2c230"/></g>` : ''}
  ${built >= 4 ? `<g${nw(4)}><path d="M124 147H186" stroke="#7a2a1e" stroke-width="2.5"/>
    ${[134, 155, 176].map(x => `<ellipse cx="${x}" cy="142" rx="9" ry="5" fill="#d9a04a" stroke="#9a5a22" stroke-width="1.2"/><path d="M${x - 5} 140L${x + 3} 145M${x - 1} 138L${x + 6} 143M${x - 6} 143L${x + 5} 139" stroke="#9a5a22" stroke-width=".9"/>`).join('')}
    <circle cx="134" cy="124" r="5" fill="#d42f24"/><circle cx="145" cy="126" r="5" fill="#b8241b"/><circle cx="170" cy="125" r="5" fill="#d42f24"/></g>` : ''}
  ${built >= 3 ? `<g${nw(3)}><rect x="114" y="88" width="132" height="4" fill="#7a2a1e"/>${stripes(116, 8, 16, 92, 10, '#d42f24', '#fbf6ee')}</g>` : ''}
  ${built >= 5 ? `<g${nw(5)}><text class="bk-neon" x="180" y="85" text-anchor="middle" font-size="13" font-weight="800" fill="#ff6a5a" font-family="Unbounded,sans-serif" filter="url(#${u}n)"${neon().length > 11 ? ' textLength="150" lengthAdjust="spacingAndGlyphs"' : ''}>${esc(neon())}</text></g>` : ''}
  ${built >= 6 ? `<g${nw(6)}><rect x="168" y="52" width="24" height="12" rx="2" fill="#b08a2a"/>
    <g transform="translate(166 21) scale(.24)"><path d="M60 22C60 14 63 9 68 6" stroke="#7a5a10" stroke-width="7" fill="none"/><path d="${APPLE}" fill="url(#${u}g)"/>
    <path d="M36 60Q45 50 54 60M66 60Q75 50 84 60" stroke="#7a5a10" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M42 78Q60 102 78 78Z" fill="#7a5a10"/></g>
    <g class="bk-twinkle" fill="#fff1a8"><path d="M150 30l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M206 24l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z"/></g></g>` : ''}
  ${sticky ? `<g class="bk-sticky">${sticky >= 6 ? '<rect x="276" y="78" width="60" height="22" fill="#4a3c32"/><rect x="284" y="84" width="10" height="9" fill="#9fd46a" opacity=".5"/><rect x="318" y="84" width="10" height="9" fill="#9fd46a" opacity=".5"/>' : ''}
    <path d="M276 112V164M334 112V164" stroke="#8a7a6a" stroke-width="2"/>${stripes(270, 6, 12, 112, 8, '#4f6b3a', '#c9c0a8')}
    <rect x="272" y="134" width="66" height="28" rx="2" fill="#5b4b40"/><circle cx="286" cy="166" r="6" fill="#2a1a14" stroke="#8a7a6a" stroke-width="2"/><circle cx="324" cy="166" r="6" fill="#2a1a14" stroke="#8a7a6a" stroke-width="2"/>
    <rect x="278" y="100" width="54" height="12" rx="2" fill="#2a1a14"/><text x="305" y="109" text-anchor="middle" font-size="7.5" font-weight="800" fill="#9fd46a" font-family="Unbounded,sans-serif">STICKY'S</text>
    <text x="305" y="152" text-anchor="middle" font-size="9" font-weight="700" fill="#f4ecdf" font-family="DM Sans,sans-serif">${sticky} stolen</text></g>` : ''}
</svg>`;
}

// title-screen card
export function card() {
  const b = B(), ready = pieReady(), left = PIE_EVERY - b.bags;
  return `<button class="bk-card${ready ? ' ready' : ''}" id="bk-card" aria-label="Gala's Bakery">
    <span class="bk-mini">${scene(b.built, b.sticky)}</span>
    <span class="bk-txt"><b>Gala's Bakery</b><small>${ready ? 'Pie Night is ready 🥧' : `Pie Night in ${plural(left, 'bag')}`} · ${b.coins.toLocaleString()} coins</small></span>
    <span class="bk-go" aria-hidden="true">›</span></button>`;
}

// the bakery screen: the picture, the build list, the build button
export function openBakery(back = showTitle, fresh = 0, backLabel = 'Back') {
  const b = B(), next = BUILDS[b.built], can = next && b.coins >= next.cost;
  setSheet(`<p class="eyebrow">Gala's Bakery · ${plural(b.pies, 'pie')} baked${b.best ? ` · best pie ${b.best}` : ''}</p>
    <h2 class="sheet-title">${fresh ? esc(BUILDS[fresh - 1].name) + ': built!' : b.built >= BUILDS.length ? 'Open for business.' : b.built ? 'Coming along.' : 'An empty lot. For now.'}</h2>
    ${fresh ? `<p class="bk-line">${esc(buildLine(fresh - 1))}</p>` : ''}
    <div class="bk-scene">${scene(b.built, b.sticky, fresh)}</div>
    <div class="bk-coins"><b>${b.coins.toLocaleString()}</b><span>coins</span></div>
    <ol class="bk-builds">${BUILDS.map((x, i) => `<li class="${i < b.built ? 'done' : i === b.built ? 'next' : ''}"><span>${esc(x.name)}</span><b>${i < b.built ? 'Built' : x.cost.toLocaleString()}</b></li>`).join('')}</ol>
    ${next ? `<button class="cta${can ? ' pulse' : ''}" id="bk-build"${can ? '' : ' disabled'}>${can ? `Build: ${esc(next.name)}` : `${esc(next.name)}: ${(next.cost - b.coins).toLocaleString()} to go`}</button>`
      : '<p class="bk-line">Fully built. The County Fair is coming, and Sticky Fingers is practising.</p>'}
    ${pieReady() ? '<button class="cta pulse" id="bk-pie">Pie Night 🥧</button>' : `<p class="bk-line small">Pie Night comes every ${PIE_EVERY} bags. ${plural(PIE_EVERY - b.bags, 'bag')} to go.</p>`}
    ${b.sticky ? `<p class="bk-line small">Across the street: Sticky's, a stall built on ${plural(b.sticky, 'apple')} lifted from your bags.</p>` : ''}
    <button class="ghost-btn" id="bk-back">${esc(backLabel)}</button>`, 'sheet full-sheet bakery');
  $('#bk-back').onclick = back;
  if ($('#bk-pie')) $('#bk-pie').onclick = () => pieNight(back);
  if (can) $('#bk-build').onclick = () => { build(); openBakery(back, b.built, backLabel); };
  if (fresh) { sfx.levelUp(); J.rain(110); buzz([20, 40, 20, 40, 60]); }
}
function build() { const b = B(), x = BUILDS[b.built]; if (!x || b.coins < x.cost) return; b.coins -= x.cost; b.built++; save(); }

// ------------------------------------------------------------------ Pie Night
let ov = null, busy = false;
function frame(step, title, sub, stage, foot) {
  ov.innerHTML = `<div class="pie-top"><p class="pie-step">Pie Night${step ? ` · ${step} of 3` : ''}</p><h2 class="pie-h">${title}</h2><p class="pie-sub" id="pie-sub">${sub}</p></div>
    <div class="pie-stage">${stage}</div><div class="pie-foot" id="pie-foot">${foot}</div>`;
}
const setFoot = html => { $('#pie-foot').innerHTML = html; };
const setSub = html => { $('#pie-sub').innerHTML = html; };
const nextBtn = (label = 'Next') => new Promise(r => { setFoot(`<button class="cta pulse" id="pie-next">${label}</button>`); $('#pie-next').onclick = () => { sfx.key(); r(); }; });
function close() { if (ov) ov.remove(); ov = null; busy = false; }

export async function pieNight(done = showTitle) {
  if (busy) return; busy = true;
  ov = document.createElement('div'); ov.id = 'pie'; document.body.appendChild(ov); Mu.mood('pie');
  const b = B(), k = { ...b.basket }, n = b.pies, total = k.good + k.bruised;
  const notes = [];
  if (k.tomatoes) notes.push(`<p class="pie-note bad">🍅 ${plural(k.tomatoes, 'tomato', 'tomatoes')} you counted as ${k.tomatoes > 1 ? 'apples' : 'an apple'}. ${k.tomatoes > 1 ? "They're" : "It's"} going in the pie.</p>`);
  if (k.ghosts) notes.push(`<p class="pie-note bad">🖐 ${plural(k.ghosts, 'apple')} you counted after Sticky Fingers took ${k.ghosts > 1 ? 'them' : 'it'}. The pie will be short.</p>`);
  if (!notes.length) notes.push('<p class="pie-note">No tomatoes, no ghost apples. A clean basket.</p>');
  frame(0, 'Pie Night 🥧', `Your basket: ${plural(total, 'apple')}${k.bruised ? ` (${k.good} fresh, ${k.bruised} bruised)` : total ? ', all fresh' : ''}.`,
    `<div class="gala-wrap ${J.MOODS[k.tomatoes || k.ghosts ? 'smug' : 'happy']}">${J.GALA}</div>${notes.join('')}
     <p class="pie-note small">Slice it, top it, bake it. Better pie, more coins, bigger bakery.</p>`,
    '<button class="cta pulse" id="pie-go">Start baking</button><button class="ghost-btn" id="pie-later">Later</button>');
  const go = await new Promise(r => { $('#pie-go').onclick = () => r(true); $('#pie-later').onclick = () => r(false); });
  if (!go) { close(); done(); return; }
  sfx.go();
  const s1 = await slice(n), s2 = await lattice(n), s3 = await bake();
  await finale(k, s1, s2, s3, done);
}

// --- 1. Slice: the apple spins at a wobbling speed; six taps of a fixed knife should give six 60° slices.
function slice(n) {
  return new Promise(resolve => {
    const size = Math.round(Math.min(innerWidth * 0.86, innerHeight * 0.44, 380));
    frame(1, 'Slice', 'Cut the apple into <b>6 equal slices</b>. Tap anywhere to cut.',
      `<canvas id="pie-cv" style="width:${size}px;height:${size}px"></canvas><p class="pie-count" id="pie-left">6 cuts</p>`, '<button class="cta" id="pie-cut">Cut</button>');
    const cv = $('#pie-cv'), d = Math.min(devicePixelRatio || 1, 2), c = cv.getContext('2d');
    cv.width = cv.height = size * d; c.scale(d, d);
    const R = size * 0.34, cx = size / 2, cy = size / 2 + size * 0.06, ph = Math.random() * 6;
    const speed = TAU * 0.34 * (1 + 0.06 * Math.min(n, 5));
    let rot = Math.random() * TAU, last = performance.now(), t = 0, chop = 0, over = false;
    const cuts = [];
    const draw = gaps => {
      c.clearRect(0, 0, size, size);
      c.fillStyle = '#fbf6ee'; c.beginPath(); c.arc(cx, cy, R * 1.3, 0, TAU); c.fill();
      c.strokeStyle = '#e6d8c4'; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, R * 1.17, 0, TAU); c.stroke();
      c.save(); c.translate(cx, cy); c.rotate(rot);
      const g = c.createRadialGradient(-R * .2, -R * .2, R * .1, 0, 0, R); g.addColorStop(0, '#ec5a40'); g.addColorStop(.7, '#c42a1e'); g.addColorStop(1, '#8e1a12');
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.fill();
      c.strokeStyle = '#f7a35a55'; c.lineWidth = 3;                 // streaks: they show the spin
      for (let i = 0; i < 9; i++) { const a = i * 0.7 + (i % 3) * 0.2; c.beginPath(); c.arc(0, 0, R * (0.45 + (i % 4) * 0.13), a, a + 0.5); c.stroke(); }
      c.fillStyle = '#5e130d'; c.beginPath(); c.arc(0, 0, R * 0.12, 0, TAU); c.fill();
      c.fillStyle = '#3fa02a'; c.beginPath(); c.ellipse(R * 0.26, -R * 0.08, R * 0.2, R * 0.08, 0.5, 0, TAU); c.fill();
      c.strokeStyle = '#4a2a14'; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 0); c.lineTo(R * 0.12, -R * 0.06); c.stroke();
      if (gaps) {
        const s = [...cuts].sort((a, b) => a - b);
        s.forEach((a, i) => {
          const b = i + 1 < s.length ? s[i + 1] : s[0] + TAU, dev = Math.abs((b - a) * 180 / Math.PI - 60);
          c.fillStyle = dev <= 5 ? '#5fae3a88' : dev <= 12 ? '#f2c23088' : '#1d141199';
          c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R, a, b); c.closePath(); c.fill();
          const m = (a + b) / 2; c.save(); c.translate(Math.cos(m) * R * 0.66, Math.sin(m) * R * 0.66); c.rotate(-rot);
          c.font = `800 ${Math.round(R * 0.17)}px Unbounded, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
          c.fillStyle = '#000a'; c.fillText(Math.round((b - a) * 180 / Math.PI) + '°', 1, 2); c.fillStyle = '#fff'; c.fillText(Math.round((b - a) * 180 / Math.PI) + '°', 0, 0); c.restore();
        });
      }
      for (const a of cuts) {
        c.strokeStyle = '#3a0c08'; c.lineWidth = 5; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * R * 1.02, Math.sin(a) * R * 1.02); c.stroke();
        c.strokeStyle = '#fff3e0'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * R * 1.02, Math.sin(a) * R * 1.02); c.stroke();
      }
      c.restore();
      c.fillStyle = '#ffffff22'; c.beginPath(); c.ellipse(cx - R * .35, cy - R * .4, R * .25, R * .12, -0.6, 0, TAU); c.fill();
      if (!gaps) {                                                  // the knife, fixed at twelve o'clock
        const y = cy - R - 30 + chop * 16;
        c.fillStyle = '#4a2a14'; c.fillRect(cx - 7, y - 34, 14, 30);
        const kg = c.createLinearGradient(cx - 8, 0, cx + 8, 0); kg.addColorStop(0, '#9aa3ab'); kg.addColorStop(.5, '#f2f5f7'); kg.addColorStop(1, '#8a939b');
        c.fillStyle = kg; c.beginPath(); c.moveTo(cx - 8, y); c.lineTo(cx + 8, y); c.lineTo(cx + 2, y + 40); c.lineTo(cx - 1, y + 44); c.closePath(); c.fill();
      }
    };
    const tick = now => {
      if (over) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
      rot += speed * (1 + 0.5 * Math.sin(1.7 * t + ph)) * dt; chop = Math.max(0, chop - dt * 7);
      draw(); requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const cut = e => {
      if (over) return; e.preventDefault();
      cuts.push(((-Math.PI / 2 - rot) % TAU + TAU) % TAU); chop = 1; sfx.chop(); buzz(12);
      const left = 6 - cuts.length; $('#pie-left').textContent = left ? `${left} cut${left > 1 ? 's' : ''}` : '';
      if (!left) finish();
    };
    ov.querySelector('.pie-stage').addEventListener('pointerdown', cut);
    $('#pie-cut').addEventListener('pointerdown', cut);
    async function finish() {
      over = true;
      const s = [...cuts].sort((a, b) => a - b), gaps = s.map((a, i) => ((i + 1 < s.length ? s[i + 1] : s[0] + TAU) - a) * 180 / Math.PI);
      const err = gaps.reduce((a, g) => a + Math.abs(g - 60), 0), score = clamp(Math.round(100 - err * 0.9), 0, 100);
      const perfect = gaps.every(g => Math.abs(g - 60) <= 5);
      draw(gaps);
      setSub(perfect ? '<b>Perfect slices.</b> Every one within 5°.' : `Slices from <b>${Math.round(Math.min(...gaps))}°</b> to <b>${Math.round(Math.max(...gaps))}°</b>. Even is 60°.`);
      $('#pie-left').innerHTML = `<span class="pie-score">${score}</span>`;
      if (perfect) { const r = cv.getBoundingClientRect(); J.burst(r.left + r.width / 2, r.top + r.height / 2, 70); sfx.combo(3); } else sfx.ding();
      await nextBtn('Next: the lattice');
      resolve({ score, gaps, cuts: s });
    }
  });
}

// --- 2. Lattice: a pattern of pastry strips flashes on the pie; rebuild it from memory.
const CELLS = Array.from({ length: 25 }, (_, i) => i).filter(i => ![0, 4, 20, 24].includes(i));
function lattice(n) {
  return new Promise(resolve => {
    const k = 5 + Math.min(3, Math.floor(n / 2)), showMs = 1900 - 100 * Math.min(4, n);
    const pat = new Set([...CELLS].sort(() => Math.random() - 0.5).slice(0, k));
    frame(2, 'Lattice', `Memorise the pastry. <b>${k} strips.</b>`,
      `<div class="lat-dish"><div class="lat" id="lat">${Array.from({ length: 25 }, (_, i) => CELLS.includes(i) ? `<button class="lc${pat.has(i) ? ' on' : ''}" data-i="${i}" disabled aria-label="square ${i + 1}"></button>` : '<span></span>').join('')}</div></div>
       <div class="lat-bar"><i id="lat-bar"></i></div>`, '<p class="pie-count" id="pie-left">&nbsp;</p>');
    const bar = $('#lat-bar'); bar.style.transition = `transform ${showMs}ms linear`; requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transform = 'scaleX(0)'; }));
    setTimeout(() => {
      ov.querySelectorAll('.lc').forEach(b => { b.classList.remove('on'); b.disabled = false; });
      $('#lat-bar').parentElement.style.visibility = 'hidden';
      setSub(`Rebuild it: tap the <b>${k}</b> squares that had pastry.`);
      sfx.go();
      let hits = 0, misses = 0;
      const left = () => { const l = k - hits - misses; $('#pie-left').textContent = l ? `${l} to place` : ''; };
      left();
      ov.querySelector('#lat').addEventListener('click', async e => {
        const btn = e.target.closest('.lc'); if (!btn || btn.disabled || hits + misses >= k) return;
        btn.disabled = true;
        const i = +btn.dataset.i;
        if (pat.has(i)) { hits++; btn.classList.add('on', 'pop'); sfx.pop(hits); buzz(8); } else { misses++; btn.classList.add('miss'); sfx.boing(); buzz([30, 20, 30]); }
        left();
        if (hits + misses < k) return;
        ov.querySelectorAll('.lc').forEach(b => { b.disabled = true; if (pat.has(+b.dataset.i) && !b.classList.contains('on')) b.classList.add('ghost'); });
        const score = clamp(Math.round(100 * Math.max(0, hits - 0.5 * misses) / k), 0, 100);
        setSub(hits === k ? '<b>Spot on.</b> Every strip where it was.' : `${hits} of ${k} right. The dashed ones were the ones you lost.`);
        $('#pie-left').innerHTML = `<span class="pie-score">${score}</span>`;
        if (hits === k) { const r = $('#lat').getBoundingClientRect(); J.burst(r.left + r.width / 2, r.top + r.height / 2, 60); sfx.combo(3); } else sfx.ding();
        const cells = {}; ov.querySelectorAll('.lc').forEach(b => { cells[b.dataset.i] = b.classList.contains('miss') ? 'miss' : b.classList.contains('on') ? 'on' : ''; });
        await nextBtn('Next: into the oven');
        resolve({ score, cells });
      });
    }, showMs);
  });
}

// --- 3. Bake: take it out at exactly 7 seconds. No clock, no ticking, no countdown.
const TARGET = 7;
const CRUST = [[-3, [243, 226, 191]], [-1.2, [232, 199, 138]], [0, [212, 149, 63]], [1.2, [138, 74, 30]], [3, [43, 26, 18]]];
function crustOf(e) {
  e = clamp(e, -3, 3);
  for (let i = 0; i < CRUST.length - 1; i++) {
    const [a, ca] = CRUST[i], [b, cb] = CRUST[i + 1];
    if (e <= b) { const u = (e - a) / (b - a); return `rgb(${ca.map((v, j) => Math.round(v + (cb[j] - v) * u)).join(',')})`; }
  }
  return 'rgb(43,26,18)';
}
const OVEN = `<svg class="oven" id="oven" viewBox="0 0 240 200" aria-hidden="true">
  <path d="M20 196V110Q20 24 120 24Q220 24 220 110V196Z" fill="#b5523a"/>
  <path d="M24 70H216M20 110H220M20 150H220M70 30V70M120 24V70M170 30V70M45 70V110M95 70V110M145 70V110M195 70V110M70 110V150M120 110V150M170 110V150M45 150V196M95 150V196M145 150V196M195 150V196" stroke="#8c3b2a" stroke-width="3" fill="none"/>
  <path d="M58 196V140Q58 92 120 92Q182 92 182 140V196Z" fill="#2a120c"/>
  <g id="oven-pie" style="display:none"><ellipse cx="120" cy="172" rx="46" ry="15" fill="#8a8178"/><ellipse id="oven-crust" cx="120" cy="167" rx="42" ry="13"/></g>
  <path id="oven-glow" d="M58 196V140Q58 92 120 92Q182 92 182 140V196Z" fill="#ff8a2a" opacity="0"/>
  <g id="oven-door" style="display:none"><path d="M54 196V138Q54 88 120 88Q186 88 186 138V196Z" fill="#3a2a24" stroke="#1d1411" stroke-width="4"/>
    <ellipse id="oven-win" cx="120" cy="150" rx="40" ry="26" fill="#ff9a3a" opacity=".55"/><rect x="104" y="176" width="32" height="7" rx="3.5" fill="#c9c0b4"/></g>
</svg>`;
function bake() {
  return new Promise(resolve => {
    Mu.mood('bake');                // no beat in the kitchen: nothing to count the seconds with
    frame(3, 'Bake', `Take it out at <b>exactly ${TARGET} seconds</b>. No clock.`, OVEN, '<button class="cta pulse" id="pie-in">Slide it in</button>');
    $('#pie-in').onclick = () => {
      sfx.door(); buzz(20);
      $('#oven-door').style.display = '';
      setSub('Baking. Trust your gut.');
      setFoot('<button class="cta" id="pie-out">Take it out!</button>');
      const t0 = performance.now(); let on = true;
      const win = $('#oven-win');
      const flick = () => { if (!on) return; win.setAttribute('opacity', (0.45 + Math.random() * 0.25).toFixed(2)); setTimeout(flick, 60 + Math.random() * 260); };  // random, so it can't be counted
      flick();
      const out = async () => {
        if (!on) return; on = false;
        const t = (performance.now() - t0) / 1000, e = t - TARGET, crust = crustOf(e);
        const score = clamp(Math.round(100 - Math.abs(e) * 60), 0, 100);
        sfx.door(); setTimeout(() => sfx.ding(), 150); buzz(30);
        $('#oven-door').style.display = 'none'; $('#oven-pie').style.display = ''; $('#oven-crust').setAttribute('fill', crust);
        const label = Math.abs(e) <= 0.15 ? 'Perfect golden.' : e < -1.2 ? 'Raw in the middle.' : e < 0 ? 'A bit pale.' : e < 1.2 ? 'A bit dark.' : 'Charcoal.';
        setSub(`<b>${label}</b> You took it out at ${t.toFixed(2)} s, ${Math.abs(e).toFixed(2)} s ${e < 0 ? 'early' : 'late'}.`);
        if (Math.abs(e) <= 0.15) { const r = $('#oven').getBoundingClientRect(); J.burst(r.left + r.width / 2, r.top + r.height * .8, 70); sfx.combo(4); }
        setFoot(`<p class="pie-count"><span class="pie-score">${score}</span></p>`);
        await new Promise(r => setTimeout(r, 900));
        await nextBtn('See the pie');
        resolve({ score, e, t, crust });
      };
      $('#pie-out').onclick = out;
      setTimeout(out, 16000);                                        // nobody leaves a pie in forever
    };
  });
}

// --- the pie, the review, the coins
function drawPie(cv, size, { crust, cells, cuts, tomatoes, ghosts }) {
  const d = Math.min(devicePixelRatio || 1, 2), c = cv.getContext('2d');
  cv.width = cv.height = size * d; c.scale(d, d);
  const cx = size / 2, cy = size / 2, R = size * 0.46;
  c.fillStyle = '#9a9188'; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.fill();
  c.fillStyle = crust; c.beginPath(); c.arc(cx, cy, R * 0.92, 0, TAU); c.fill();
  for (let i = 0; i < 28; i++) { const a = i / 28 * TAU; c.fillStyle = '#00000022'; c.beginPath(); c.arc(cx + Math.cos(a) * R * 0.86, cy + Math.sin(a) * R * 0.86, R * 0.05, 0, TAU); c.fill(); }
  c.fillStyle = '#a5521f'; c.beginPath(); c.arc(cx, cy, R * 0.76, 0, TAU); c.fill();
  c.fillStyle = '#f0c67a';
  for (let i = 0; i < 14; i++) { const a = i * 2.4, r = R * (0.15 + (i % 5) * 0.12); c.beginPath(); c.ellipse(cx + Math.cos(a) * r, cy + Math.sin(a) * r, R * 0.1, R * 0.04, a, 0, TAU); c.fill(); }
  for (let i = 0; i < tomatoes; i++) for (let j = 0; j < 3; j++) {           // the tomato you counted
    const a = i * 2.1 + j * 0.5 + 0.7, r = R * (0.3 + j * 0.12), x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    c.fillStyle = '#d63a2a'; c.beginPath(); c.arc(x, y, R * 0.075, 0, TAU); c.fill();
    c.fillStyle = '#ffd98a'; for (let s = 0; s < 3; s++) { c.beginPath(); c.arc(x + Math.cos(s * 2) * R * 0.03, y + Math.sin(s * 2) * R * 0.03, R * 0.012, 0, TAU); c.fill(); }
  }
  const g = R * 0.28, x0 = cx - g * 2.5, y0 = cy - g * 2.5;
  for (const [i, st] of Object.entries(cells)) {
    if (!st) continue;
    const x = x0 + (i % 5) * g, y = y0 + Math.floor(i / 5) * g;
    c.fillStyle = st === 'miss' ? '#3a1d10' : crust; c.strokeStyle = '#00000033'; c.lineWidth = 1.5;
    c.beginPath(); c.roundRect(x + 2, y + 2, g - 4, g - 4, 4); c.fill(); c.stroke();
    if (st === 'on') { c.strokeStyle = '#ffffff40'; c.lineWidth = 2; c.beginPath(); c.moveTo(x + 6, y + g / 2); c.lineTo(x + g - 6, y + g / 2); c.stroke(); }
  }
  for (const a of cuts) { c.strokeStyle = '#2a1a1288'; c.lineWidth = 2; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * R * 0.92, cy + Math.sin(a) * R * 0.92); c.stroke(); }
  if (ghosts) {                                                    // the slice Sticky's apple never filled
    const w = Math.min(Math.PI * 0.6, 0.45 * ghosts), a = -Math.PI / 2 + 0.3;
    c.fillStyle = '#1d1411'; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R * 0.93, a, a + w); c.closePath(); c.fill();
    c.fillStyle = '#9a9188'; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R * 0.93, a, a + w); c.closePath(); c.globalAlpha = 0.35; c.fill(); c.globalAlpha = 1;
  }
}
const REVIEW = {
  tomato: ['"Is this... a tomato? In my apple pie?"', '"Bold choice, the tomato. Savoury. Wrong."', '"I found a tomato. I want to speak to the baker."'],
  ghost: ['"Why is a slice missing? Is that Sticky\'s doing?"', '"Half a pie short. Somebody counted an apple that left."'],
  3: ['"Best pie on the street. Don\'t tell Sticky."', '"I would queue in the rain for this."', '"I cried a little. Good tears."'],
  2: ['"Solid pie. Would eat again."', '"Nice crust. Nice everything, really."', '"That\'s a proper pie."'],
  1: ['"It\'s... a pie. Technically."', '"I\'ve had worse. Not recently."', '"Edible. Brave, but edible."'],
  0: ['"The pie fought back."', '"Was this pie in a fire? On purpose?"', '"I\'ll just have the box, thanks."'],
};
async function finale(k, s1, s2, s3, done) {
  Mu.mood('pie');
  const b = B(), total = k.good + k.bruised, fresh = total ? k.good / total : 1;
  const base = 0.3 * s1.score + 0.3 * s2.score + 0.4 * s3.score;
  const score = clamp(Math.round(base * (0.7 + 0.3 * fresh) - 12 * k.tomatoes - 8 * k.ghosts), 0, 100);
  const stars = score >= 85 ? 3 : score >= 65 ? 2 : score >= 40 ? 1 : 0;
  const coins = 50 + Math.round(2.5 * score) + (stars === 3 ? 50 : 0);
  const coins0 = b.coins;
  b.coins += coins; b.pies++; b.best = Math.max(b.best, score); b.bags = 0;
  b.basket = { good: 0, bruised: 0, tomatoes: 0, ghosts: 0 };
  save();
  const review = pick(REVIEW[k.tomatoes ? 'tomato' : k.ghosts ? 'ghost' : stars]);
  const mood = stars === 3 ? 'cool' : stars === 2 ? 'happy' : k.tomatoes || k.ghosts ? 'lol' : stars === 1 ? 'smug' : 'shock';
  const size = Math.round(Math.min(innerWidth * 0.5, innerHeight * 0.25, 230));
  const next = BUILDS[b.built], can = next && b.coins >= next.cost;
  const rows = [['Slice', s1.score], ['Lattice', s2.score], ['Bake', s3.score]];
  const verdict = stars === 3 ? 'A masterpiece.' : stars === 2 ? 'A good pie.' : stars === 1 ? 'A pie, of sorts.' : 'That\'s not a pie.';
  frame(0, P.name ? esc(verdict.replace(/\.$/, `, ${P.name}.`)) : verdict, review,
    `<div class="pie-result"><canvas id="pie-final" style="width:${size}px;height:${size}px"></canvas>
       <div class="pie-side"><div class="stars pie-stars">${[0, 1, 2].map(i => `<span class="st" data-i="${i}">★</span>`).join('')}</div>
       <div class="pie-total"><b id="pie-pts">0</b><small>pie score</small></div></div></div>
     <ul class="pie-rows">${rows.map(([h, v]) => `<li><span>${h}</span><b>${v}</b></li>`).join('')}
       ${k.bruised ? `<li><span>Bruised apples</span><b>×${(0.7 + 0.3 * fresh).toFixed(2)}</b></li>` : ''}
       ${k.tomatoes ? `<li class="bad"><span>🍅 Tomato in the pie</span><b>−${12 * k.tomatoes}</b></li>` : ''}
       ${k.ghosts ? `<li class="bad"><span>🖐 Ghost apples</span><b>−${8 * k.ghosts}</b></li>` : ''}</ul>
     <div class="pie-coins"><span>Coins</span><b id="pie-coins">${coins0.toLocaleString()}</b><small>+${coins}</small></div>
     ${next ? `<div class="rb pie-rb"><i id="pie-rb" style="width:${Math.min(100, coins0 / next.cost * 100).toFixed(1)}%"></i></div><p class="pie-next">${esc(next.name)}: ${next.cost.toLocaleString()} coins</p>` : ''}`,
    `${can ? `<button class="cta pulse" id="pie-build">Build: ${esc(next.name)}</button>` : ''}<button class="${can ? 'ghost-btn' : 'cta pulse'}" id="pie-done">Back to the bags</button>`);
  drawPie($('#pie-final'), size, { crust: s3.crust, cells: s2.cells, cuts: s1.cuts, tomatoes: k.tomatoes, ghosts: k.ghosts });
  ov.querySelector('.pie-top').insertAdjacentHTML('afterbegin', `<div class="gala-wrap pie-gala ${J.MOODS[mood]}">${J.GALA}</div>`);
  stars ? J.rain(stars * 45) : sfx.trombone();
  [0, 1, 2].forEach(i => setTimeout(() => {
    const el = ov && ov.querySelector(`.pie-stars .st[data-i="${i}"]`); if (!el) return;
    if (i < stars) { el.classList.add('on'); sfx.star(i); } else el.classList.add('off');
  }, 300 + i * 300));
  setTimeout(() => { const el = $('#pie-pts'); if (el) J.countUp(el, 0, score, 800); }, 1000);
  setTimeout(() => {
    const el = $('#pie-coins'); if (!el) return;
    J.countUp(el, coins0, b.coins, 900, v => v % 9 === 0 && sfx.coin());
    const rb = $('#pie-rb'); if (rb) rb.style.width = Math.min(100, b.coins / next.cost * 100).toFixed(1) + '%';
  }, 1900);
  await new Promise(r => {
    $('#pie-done').onclick = () => { close(); done(); r(); };
    if (can) $('#pie-build').onclick = () => { close(); build(); openBakery(done, B().built, 'Back to the bags'); r(); };
  });
}
