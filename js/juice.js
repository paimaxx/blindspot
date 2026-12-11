// Blind Spot — the fun layer: Gala the apple mascot, reaction lines, confetti, points, ranks.

// ------------------------------------------------------------------ Gala (inline SVG, faces switched by class)
export const GALA = `<svg class="gala" viewBox="0 0 120 120" aria-hidden="true">
  <g class="g-body">
    <path class="g-stem" d="M60 22 C60 14 63 9 68 6" />
    <path class="g-leaf" d="M64 16 C72 4 88 6 92 10 C84 20 72 22 64 16 Z" />
    <path class="g-apple" d="M60 26 C44 14 16 20 14 50 C12 80 34 108 52 106 C56 105 58 103 60 103 C62 103 64 105 68 106 C86 108 108 80 106 50 C104 20 76 14 60 26 Z" />
    <ellipse class="g-shine" cx="36" cy="44" rx="7" ry="12" transform="rotate(-25 36 44)" />
    <g class="g-cheeks"><ellipse cx="34" cy="74" rx="8" ry="5"/><ellipse cx="86" cy="74" rx="8" ry="5"/></g>
    <g class="eyes open"><circle cx="45" cy="58" r="10" fill="#fff"/><circle cx="75" cy="58" r="10" fill="#fff"/><circle class="pupil" cx="47" cy="60" r="5"/><circle class="pupil" cx="77" cy="60" r="5"/></g>
    <g class="eyes shut"><path d="M36 60 Q45 50 54 60"/><path d="M66 60 Q75 50 84 60"/></g>
    <g class="eyes lids"><circle cx="45" cy="60" r="9" fill="#fff"/><circle cx="75" cy="60" r="9" fill="#fff"/><circle class="pupil" cx="48" cy="63" r="4.5"/><circle class="pupil" cx="78" cy="63" r="4.5"/><path class="lid" d="M35 58 H55 V50 H35Z M65 58 H85 V50 H65Z"/></g>
    <g class="eyes shades"><path d="M32 52 H58 V62 Q57 70 45 70 Q33 70 32 62Z M62 52 H88 V62 Q87 70 75 70 Q63 70 62 62Z M58 55 H62"/></g>
    <path class="mouth smile" d="M44 80 Q60 96 76 80" />
    <path class="mouth grin" d="M42 78 Q60 102 78 78 Z" />
    <path class="mouth o" d="M60 80 m-7 0 a7 9 0 1 0 14 0 a7 9 0 1 0 -14 0" />
    <path class="mouth smirk" d="M48 84 Q62 88 74 78" />
    <path class="mouth wobble" d="M44 86 Q52 80 60 86 Q68 92 76 84" />
  </g>
</svg>`;

// mood -> which eyes/mouth show (CSS does the rest)
export const MOODS = {
  idle: 'e-open m-smile', happy: 'e-shut m-grin bounce', cool: 'e-shades m-grin bounce', shock: 'e-open m-o shake',
  lol: 'e-shut m-grin lol', smug: 'e-lids m-smirk tilt', sad: 'e-open m-wobble droop',
};

const pick = a => a[Math.floor(Math.random() * a.length)];

// ------------------------------------------------------------------ what Gala says
export function line(kind, ctx = {}) {
  const d = ctx.diff, s = ctx.streak || 0;
  const L = {
    right: s >= 8 ? ['Okay, who taught you this?', 'Are you a bag yourself?', 'Unfoolable. Allegedly.']
      : s >= 5 ? ['You are scaring the apples.', 'Eagle eyes, confirmed.', 'The bag wants a rematch.']
      : s >= 3 ? [`${s} in a row. On fire.`, 'Apple whisperer.', 'The bag fears you.']
      : ['Clean.', 'Nailed it.', 'Sharp eyes.', 'Not fooled.', 'Too easy? Careful.'],
    near: ['SO close. One apple. ONE.', 'Off by one. The bag is sweating.', 'One apple away from glory.', 'Rounding error. Still wrong. Still impressive.'],
    over: [`You counted ${d} ghost${d > 1 ? 's' : ''}.`, 'Bold. Wrong, but bold.', 'Some apples got counted twice and loved it.', 'Those extra apples? Never met them.', 'Seeing double? The bag says yes.'],
    under: [`${-d} apple${d < -1 ? 's' : ''} hid from you and ${d < -1 ? "they're" : "it's"} proud.`, 'Hide and seek champions: the apples.', `You missed ${-d}. ${d < -1 ? 'They' : 'It'} saw you though.`, 'The quiet ones in the middle. Always the middle.'],
    dir: ['It spun right in front of you.', 'Counting ate your whole brain. Respect.', 'Left, right, who cares, right? (The bag cares.)'],
    lemonYes: ['There WAS a lemon. It waved.', 'A lemon. In plain sight. Classic.', 'The lemon is offended you missed it.'],
    lemonNo: ['Only apples. The question got you.', 'No lemon. You imagined a lemon.', 'A ghost lemon. Spooky.'],
    green: ['Greens are sneaky like that.', 'Green is the new invisible.', 'The colours played you.'],
    tomato: ['You counted the tomato. It is flattered.', 'That was a tomato. Botanically a fruit. Still not an apple.', 'Tomato 1, you 0.', 'Round, red, not an apple. Check for stems next time.'],
    thief: ['A hand STOLE one. Right in front of you.', 'You counted the apple that left. It waved goodbye.', 'The hand took one. Your count kept it anyway.', 'Robbed in broad daylight, and you counted the loot.'],
    both: ['The tomato AND the stolen one. Double fooled.', 'You counted a tomato and a ghost. Impressive.'],
    ringYes: ['It had a gold ring. Shiny. Ignored.', 'The ring was right there. Bling-blind.', 'Gold ring. You were busy. Fair.'],
    ringNo: ['No ring. You imagined jewellery.', 'Bare hand. The question bought you a ring.', 'A ghost ring. Fancy.'],
    tap: ['That apple is flattered, but no.', 'Gold? That one? Bless.', 'The gold one blended in. Rude.'],
  };
  return pick(L[kind] || L.right);
}

// ------------------------------------------------------------------ points + ranks
export const RANKS = [
  [0, 'Apple Intern'], [1500, 'Fruit Spotter'], [4000, 'Bag Inspector'], [8000, 'Orchard Detective'],
  [14000, 'Eagle Eye'], [22000, 'Orchard Oracle'], [34000, 'Unfoolable'],
];
export function rankOf(xp) {
  let i = 0; while (i + 1 < RANKS.length && xp >= RANKS[i + 1][0]) i++;
  const lo = RANKS[i][0], hi = RANKS[i + 1] ? RANKS[i + 1][0] : lo + 12000;
  return { i, name: RANKS[i][1], next: RANKS[i + 1] ? RANKS[i + 1][1] : null, frac: Math.min(1, (xp - lo) / (hi - lo)), toNext: hi - xp };
}
export const multOf = streak => streak >= 8 ? 3 : streak >= 5 ? 2 : streak >= 3 ? 1.5 : 1;

// ------------------------------------------------------------------ confetti (apple bits, leaves, stars)
const fx = document.createElement('canvas');
fx.id = 'fx'; document.body.appendChild(fx);
const cx = fx.getContext('2d');
let parts = [], raf = 0;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
function size() { const d = Math.min(devicePixelRatio || 1, 2); fx.width = innerWidth * d; fx.height = innerHeight * d; cx.setTransform(d, 0, 0, d, 0, 0); }
size(); addEventListener('resize', size);

export function burst(x, y, n = 60, palette = ['#d42f24', '#f2c230', '#5fae3a', '#fbf6ee', '#ff7a3a']) {
  if (reduced) n = Math.min(n, 12);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 9;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 6, g: 0.32, r: 4 + Math.random() * 6, rot: Math.random() * 6, vr: (Math.random() - .5) * .4,
      c: pick(palette), shape: pick(['dot', 'leaf', 'star', 'dot']), life: 70 + Math.random() * 40 });
  }
  if (!raf) raf = requestAnimationFrame(tick);
}
export function rain(n = 90) { for (let i = 0; i < n; i++) setTimeout(() => burst(Math.random() * innerWidth, -10, 1), i * 18); }
export function puff(x, y) { burst(x, y, 18, ['#7a6b60', '#a59587', '#5b4b40']); }
function star(r) { cx.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? r * .45 : r; cx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } cx.closePath(); cx.fill(); }
function tick() {
  cx.clearRect(0, 0, fx.width, fx.height);
  parts = parts.filter(p => p.life-- > 0 && p.y < innerHeight + 40);
  for (const p of parts) {
    p.vy += p.g; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
    cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot); cx.globalAlpha = Math.min(1, p.life / 25); cx.fillStyle = p.c;
    if (p.shape === 'leaf') { cx.beginPath(); cx.ellipse(0, 0, p.r * 1.4, p.r * .6, 0, 0, Math.PI * 2); cx.fill(); }
    else if (p.shape === 'star') star(p.r);
    else { cx.beginPath(); cx.arc(0, 0, p.r * .8, 0, Math.PI * 2); cx.fill(); }
    cx.restore();
  }
  raf = parts.length ? requestAnimationFrame(tick) : 0;
  if (!raf) cx.clearRect(0, 0, fx.width, fx.height);
}

// floating "+150" text
export function floatText(text, x, y, cls = '') {
  const el = document.createElement('div');
  el.className = 'float ' + cls; el.textContent = text;
  el.style.left = x + 'px'; el.style.top = y + 'px';
  document.body.appendChild(el); setTimeout(() => el.remove(), 1300);
}

// whole-screen shake
export function shake() { if (reduced) return; document.body.classList.remove('shaking'); void document.body.offsetWidth; document.body.classList.add('shaking'); setTimeout(() => document.body.classList.remove('shaking'), 500); }

// count a number up inside an element
export function countUp(el, from, to, ms, onStep) {
  const t0 = performance.now(); let last = from;
  const f = now => {
    const k = Math.min(1, (now - t0) / ms), v = Math.round(from + (to - from) * (1 - (1 - k) ** 3));
    el.textContent = v.toLocaleString(); if (v !== last && onStep) onStep(v); last = v;
    if (k < 1) requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}

// Gala uses your name now and then: about one line in three, never two close together, so it stays special.
let lastNamed = 0;
export function named(text, name, good) {
  if (!name || Date.now() - lastNamed < 15000 || Math.random() > .35) return text;
  lastNamed = Date.now();
  return `${name}${good ? '!' : '.'} ${text}`;
}
