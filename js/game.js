import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makePuzzle, LEVELS, todayKey, rng, hashStr, apply } from './puzzle.js';
import * as Stats from './stats.js';
import { sfx, unlock, setMuted, isMuted, buzz, audio } from './sfx.js';
import * as J from './juice.js';
import * as Bk from './bakery.js';
import * as M from './music.js';
import * as Shop from './shop.js';

{
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const body = document.body, wrap = $('#stage-wrap'), canvas = $('#stage'), sheet = $('#sheet'), tagsEl = $('#tags');
const store = Stats.store;
const NLEV = LEVELS.length;

// ------------------------------------------------------------------ renderer + stage lighting
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.32;
const keyLight = new THREE.DirectionalLight(0xffe0c0, 2.8); keyLight.position.set(-3, 3, 6);
const rimLight = new THREE.DirectionalLight(0xbfd2ff, 2.0); rimLight.position.set(4, 1, -5);
const lightTarget = new THREE.Object3D(); keyLight.target = lightTarget; rimLight.target = lightTarget;
scene.add(keyLight, rimLight, lightTarget, new THREE.HemisphereLight(0xfff0e0, 0x1a0f0a, 0.55));
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);

let hand = null, ring = null, handRig = null, held = null;
let bag = null, pz = null, mode = 'none', lookStart = 0, lastTick = -1, frameFit = 1.25;
function frame() {
  if (!bag) return;
  const w = wrap.clientWidth, h = wrap.clientHeight, cy = (pz.top + pz.bottom) / 2;
  const hh = (pz.top - pz.bottom) / 2 + 0.7, hw = Math.max(...pz.fruit.map(f => Math.hypot(f.pos[0], f.pos[2]) + f.r)) + 0.35;
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const title = body.classList.contains('title');
  let d = Math.max(hh / tan, hw / (tan * (w / h))) * frameFit * (title && w > h ? 1.25 : 1), lift = h * (h > w * 0.9 ? 0.17 : 0.22);
  if (title && w < h) {
    // portrait title: fit the bag into the real free space between the tagline and the menu, whatever the phone's shape
    const top = $('#tagline').getBoundingClientRect().bottom + 6, bot = $('#title .menu').getBoundingClientRect().top - 6;
    const gap = Math.max(bot - top, h * 0.18);
    d = Math.max(hh / (tan * gap / h), hw / (tan * (w / h) * 0.8), d * 0.8);
    lift = h / 2 - (top + bot) / 2;
  }
  camera.position.set(0, cy, d); camera.lookAt(0, cy, 0); lightTarget.position.set(0, cy, 0);
  // on the title the menu fills the lower half: lift the bag into the space above it
  if (title) camera.setViewOffset(w, h, 0, lift, w, h); else camera.clearViewOffset();
}
function resize() {
  const w = wrap.clientWidth, h = wrap.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); frame();
}
const ro = new ResizeObserver(resize); ro.observe(wrap);

// ------------------------------------------------------------------ fruit from Blender
const protos = {}, protoScale = {};
async function fruitSource() {
  // Hosts that cannot serve .glb (e.g. the Claude preview) set window.BS_FRUIT_MODULE to a JS module
  // that exports the same file as base64.
  if (!window.BS_FRUIT_MODULE) return null;
  const b64 = (await import(window.BS_FRUIT_MODULE)).default, bin = atob(b64), buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return buf.buffer;
}
async function loadFruit() {
  const packed = await fruitSource();
  return new Promise((res, rej) => {
  const onLoad = g => {
    for (const name of ['apple_gala_a', 'apple_gala_b', 'apple_gala_c', 'apple_crimson', 'apple_green', 'lemon', 'tomato']) {
      const o = g.scene.getObjectByName(name);
      if (!o) { rej(new Error('missing ' + name)); return; }
      o.position.set(0, 0, 0);
      const box = new THREE.Box3().setFromObject(o), size = box.getSize(new THREE.Vector3());
      protoScale[name] = 2 / Math.max(size.x, size.z) * (name === 'lemon' ? 1.05 : 1);
      protos[name] = o;
    }
    hand = g.scene.getObjectByName('hand'); ring = g.scene.getObjectByName('hand_ring');
    if (!hand || !ring) { rej(new Error('missing hand')); return; }
    handRig = new THREE.Group(); hand.position.set(0, 0, 0);   // the ring keeps its own offset (on the ring finger)
    handRig.add(hand, ring); handRig.visible = false; scene.add(handRig);
    res();
  };
  const loader = new GLTFLoader();
  if (packed) loader.parse(packed, '', onLoad, rej);
  else loader.load('assets/fruit.glb', onLoad, e => { if (e.total) $('#load-msg').textContent = `Packing the apples… ${Math.round(e.loaded / e.total * 100)}%`; }, rej);
  });
}

// ------------------------------------------------------------------ the net: two spiral families -> diamond mesh
const netMat = new THREE.MeshStandardMaterial({ color: 0xece3d3, roughness: 0.85, transparent: true });
function buildNet(p) {
  const cen = new THREE.Vector3();
  p.fruit.forEach(f => cen.add(new THREE.Vector3(...f.pos)));
  cen.divideScalar(p.fruit.length);
  const pts = p.fruit.map(f => new THREE.Vector3(...f.pos).sub(cen)), knot = new THREE.Vector3(0, -0.04, 0);
  const d = new THREE.Vector3();
  const surf = (th, ph) => {
    d.set(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
    let h = 0; pts.forEach((q, i) => { h = Math.max(h, q.dot(d) + p.fruit[i].r * 1.07); });
    const q = cen.clone().addScaledVector(d, h);
    if (d.y > 0.3) q.lerp(knot, Math.pow(Math.min(1, (d.y - 0.3) / 0.7), 0.8));
    return q;
  };
  const K = Math.round(20 * (p.level.net || 1)), N = 60, twist = 2.4, geos = [];
  const radius = 0.008 / Math.sqrt(p.level.net || 1) + 0.003;
  for (let k = 0; k < K; k++) for (const sg of [1, -1]) {
    const line = [];
    for (let i = 0; i < N; i++) { const th = 0.03 + (Math.PI - 0.05) * i / (N - 1); line.push(surf(th, 2 * Math.PI * k / K + sg * twist * th)); }
    geos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), N + 10, radius, 4, false));
  }
  const g = mergeGeometries(geos); geos.forEach(x => x.dispose());
  return new THREE.Mesh(g, netMat);
}

function buildBag(p) {
  const group = new THREE.Group(); group.rotation.order = 'ZXY';
  const r = rng(hashStr('look:' + p.key)());
  const meshes = p.fruit.map(f => {
    const m = protos[f.mesh].clone(true);
    m.traverse(o => { if (o.isMesh) o.material = o.material.clone(); });
    m.scale.setScalar(f.r * protoScale[f.mesh]);
    m.position.set(...f.pos);
    m.rotation.set(r.range(-1.2, 1.2), r.range(0, 6.28), r.range(-1.2, 1.2));
    group.add(m); return m;
  });
  let twin = null;
  if (p.flicker) {                       // the green apple that replaces a red one during the blink
    const f = p.fruit[p.flicker.index], src = meshes[p.flicker.index];
    twin = protos.apple_green.clone(true);
    twin.traverse(o => { if (o.isMesh) o.material = o.material.clone(); });
    twin.scale.setScalar(f.r * protoScale.apple_green); twin.position.copy(src.position); twin.rotation.copy(src.rotation);
    twin.visible = false; group.add(twin);
  }
  if (p.thief) {                         // the apple the hand walks off with
    const f = p.fruit[p.thief.index];
    held = protos[f.mesh].clone(true); held.traverse(o => { if (o.isMesh) o.material = o.material.clone(); });
    held.rotation.copy(meshes[p.thief.index].rotation); held.visible = false; scene.add(held);
    held.userData = { from: apply(p.motion.pose(p.thief.t), f.pos), size: f.r * protoScale[f.mesh] };
  }
  const net = buildNet(p); group.add(net);
  const str = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 40, 6), netMat);
  str.position.y = 20; group.add(str);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), netMat); group.add(knot);
  return { group, meshes, net, twin };
}
// show the bag as it is at look-time t (vanish + swap applied)
function stateAt(t) {
  if (pz.vanish) bag.meshes[pz.vanish.index].visible = t < pz.vanish.t;
  if (pz.thief) bag.meshes[pz.thief.index].visible = t < pz.thief.t;
  if (bag.twin) { const sw = t >= pz.flicker.t; bag.twin.visible = sw; bag.meshes[pz.flicker.index].visible = !sw; }
}
function glow(i, k) { bag.meshes[i].traverse(o => { if (o.isMesh && o.material.emissive) { o.material.emissive.setRGB(1.0 * k, 0.7 * k, 0.05 * k); } }); }
function setBag(p) {
  clearBag();
  pz = p; bag = buildBag(p); scene.add(bag.group); frame();
}
function clearBag() {
  if (handRig) handRig.visible = false;
  if (held) { scene.remove(held); held.traverse(o => { if (o.isMesh) o.material.dispose(); }); held = null; }
  if (!bag) return;
  scene.remove(bag.group);
  bag.net.geometry.dispose();
  bag.meshes.concat(bag.twin ? [bag.twin] : []).forEach(m => m.traverse(o => { if (o.isMesh) o.material.dispose(); }));
  bag = null; tagsEl.innerHTML = ''; tags = [];
}
function xray(on, hiders = []) {
  netMat.opacity = on ? 0.18 : 1; netMat.depthWrite = !on;
  bag.meshes.concat(bag.twin ? [bag.twin] : []).forEach((m, i) => m.traverse(o => {
    if (!o.isMesh) return;
    const mt = o.material, hot = on && hiders.includes(i);
    mt.transparent = on && !hot; mt.opacity = on && !hot ? 0.42 : 1; mt.depthWrite = !mt.transparent;
    if (mt.emissive) { mt.emissive.setHex(hot ? 0x7a0d06 : 0x000000); }
    mt.needsUpdate = true;
  }));
}

// the hand: its silhouette must land on the bag's plane exactly where the puzzle engine put it
function poseHand(t) {
  const H = pz && pz.hand, x = H ? H.tip(t) : null;
  handRig.visible = x != null;
  if (held) held.visible = false;
  if (x == null) return;
  const d = camera.position.z, cy = camera.position.y, f = (d - H.z) / d;
  handRig.position.set(x * f, cy + (H.y - cy) * f, H.z);
  handRig.scale.set(H.side * f, f, f);
  ring.visible = H.ring;
  if (held && t >= pz.thief.t) {
    const k = Math.min(1, (t - pz.thief.t) / 0.22), e = k * k * (3 - 2 * k), from = held.userData.from;
    const gx = (x + H.side * 0.5) * f, gy = cy + (H.y - 0.08 - cy) * f, gz = H.z + 0.32;
    held.position.set(from[0] + (gx - from[0]) * e, from[1] + (gy - from[1]) * e, from[2] + (gz - from[2]) * e);
    held.scale.setScalar(held.userData.size * (1 + (f - 1) * e));
    held.visible = true;
  }
}

// ------------------------------------------------------------------ main loop
const _v = new THREE.Vector3();
let tags = [];
function poseBag(pose) { bag.group.rotation.set(pose.tx, pose.spin, pose.tz); }
function loop(now) {
  requestAnimationFrame(loop);
  if (bag) {
    const t = now / 1000;
    if (mode === 'look') {
      const lt = window.BS_PEEK ?? (now - lookStart) / 1000, T = pz.level.T;   // BS_PEEK: test hook, freezes the look at a time
      poseBag(pz.motion.pose(Math.min(lt, T)));
      stateAt(lt); if (handRig) poseHand(lt);
      if (pz.track) glow(pz.track.index, lt < pz.track.glow ? Math.min(1, (pz.track.glow - lt) / 0.4) * 0.75 : 0);
      if (pz.flicker) wrap.style.visibility = lt >= pz.flicker.t - 0.06 && lt < pz.flicker.t + 0.09 ? 'hidden' : '';
      $('#bar i').style.transform = `scaleX(${Math.max(0, 1 - lt / T)})`;
      const hurry = !pz.level.noClock && T - lt < 1.6;          // no clock: the ticks stay steady, no warning
      const tick = Math.floor(lt * (hurry ? 4 : 2));
      if (tick !== lastTick) { lastTick = tick; sfx.tick(hurry); }
      if (lt >= T) endLook();
    } else if (mode === 'frozen') {
      poseBag(pz.motion.pose(pz.level.T));
    } else if (mode === 'demo') {
      poseBag({ spin: t * 0.5, tx: 0.06 * Math.sin(t * 1.3), tz: 0.05 * Math.sin(t * 0.9) });
    } else if (mode === 'xray') {
      poseBag({ spin: xrayBase + t * 0.45, tx: 0.32 * Math.sin(t * 0.8), tz: 0.12 * Math.sin(t * 0.6) });
    }
    if (tags.length) {
      const w = wrap.clientWidth, h = wrap.clientHeight;
      bag.group.updateMatrixWorld();
      for (const tg of tags) {
        _v.set(...pz.fruit[tg.i].pos).applyMatrix4(bag.group.matrixWorld).project(camera);
        tg.el.style.left = ((_v.x + 1) / 2 * w).toFixed(1) + 'px';
        tg.el.style.top = ((1 - _v.y) / 2 * h).toFixed(1) + 'px';
      }
    }
  }
  renderer.render(scene, camera);
}
let xrayBase = 0;

// ------------------------------------------------------------------ profile: xp, streak, stars
const prof = Object.assign({ xp: 0, streak: 0, bestStreak: 0, stars: {} }, store.get('profile', {}));
const saveProf = () => store.set('profile', prof);
const totalStars = () => Object.values(prof.stars).reduce((a, b) => a + b, 0);

// ------------------------------------------------------------------ progress
const results = () => store.get('results2', {});
function saveResult(key, rec) { const r = results(); if (!r[key]) { r[key] = rec; store.set('results2', r); } }
function nextLevel() { const r = results(); for (let i = 1; i <= NLEV; i++) if (!r['L' + i]) return i; return NLEV; }
function setSheet(html, cls) { sheet.innerHTML = html; sheet.scrollTop = 0; body.className = cls; }
Bk.init({ prof, save: saveProf, setSheet, showTitle });
// Android back button (the APK asks this first): 'exit' on the title, presses the screen's own way out if it has one,
// 'busy' mid-bag or mid-pie (the app then wants a second press to quit)
window.BS_BACK = () => {
  if ($('#pie')) { const d = $('#pie-done') || $('#pie-later'); if (d) { d.click(); return 'done'; } return 'busy'; }
  if (body.classList.contains('title')) return 'exit';
  if (body.classList.contains('sheet')) for (const id of ['#bk-back', '#back', '#b-menu', '#menu', '#s-menu', '#nm-skip']) {
    const b = sheet.querySelector(id); if (b) { b.click(); return 'done'; }
  }
  return 'busy';
};
// ------------------------------------------------------------------ the player's name (asked once, changeable)
function greet() {
  const n = prof.name, h = new Date().getHours();
  if (!n) return 'One spinning bag. One look. Count the apples.';
  const hi = h >= 5 && h < 12 ? `Morning, ${n}.` : h >= 12 && h < 17 ? `Afternoon, ${n}.` : h >= 17 && h < 22 ? `Evening, ${n}.` : `Up late, ${n}?`;
  return `${hi} One look. Count the apples.`;
}
const cleanName = v => String(v).replace(/[\u0000-\u001f<>"]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
function askName(first) {
  setSheet(`<div class="name-top"><div class="gala-wrap ${J.MOODS.happy}">${J.GALA}</div>
    <div><p class="eyebrow">${first ? 'Before the first bag' : 'Your name'}</p>
    <h2 class="sheet-title">${first ? "Hi, I'm Gala. What should I call you?" : 'What should Gala call you?'}</h2></div></div>
    <p class="lede">${first ? 'I pack the bags. You count the apples. Build my bakery and your name goes up in lights.' : 'It goes up in lights on the bakery, too.'}</p>
    <input id="nm" class="name-in" maxlength="14" autocomplete="nickname" autocapitalize="words" spellcheck="false" enterkeyhint="done" placeholder="Your name" value="${esc(prof.name || '')}">
    <button class="cta" id="nm-ok"${prof.name ? '' : ' disabled'}>${first ? "That's me" : 'Save'}</button>
    <button class="ghost-btn" id="nm-skip">${first ? 'Skip' : 'Cancel'}</button>`, 'sheet name-sheet');
  const inp = $('#nm'), ok = $('#nm-ok');
  inp.oninput = () => { ok.disabled = !cleanName(inp.value); };
  const done = v => {
    if (v !== null) { prof.name = v; saveProf(); }
    showTitle();
    if (v && first) toast(`Nice to meet you, ${v}.`);
  };
  ok.onclick = () => { const v = cleanName(inp.value); if (v) { sfx.key(); done(v); } };
  inp.onkeydown = e => { if (e.key === 'Enter') ok.click(); };
  $('#nm-skip').onclick = () => done(first ? '' : null);
  setTimeout(() => inp.focus({ preventScroll: true }), 420);
}
window.BS_NAME = () => askName(false);

// ------------------------------------------------------------------ game updates (the Android app downloads them; see Updater.java)
let upd = null;
window.BS_UPDATE = u => { upd = u; if (body.classList.contains('title')) updCard(); };
function updCard() {
  if (!upd && window.BlindSpotApp && BlindSpotApp.update) { try { const j = BlindSpotApp.update(); if (j) upd = JSON.parse(j); } catch { /* none */ } }
  const el = $('#update');
  if (!upd) { el.innerHTML = ''; refit(); return; }
  el.innerHTML = `<div class="upd-card"><span class="upd-box" aria-hidden="true">📦</span><div><b>${upd.needsApp ? 'A new Blind Spot app is out' : `Fresh delivery: v${esc(upd.version)}`}</b>
    <small>${esc(upd.notes || (upd.needsApp ? 'Get it to keep getting new bags.' : 'New from the kitchen.'))}</small></div>
    <button class="upd-go" id="upd-go">${upd.needsApp ? 'Get it' : 'Open it'}</button></div>`;
  refit();
  $('#upd-go').onclick = () => {
    sfx.key();
    if (upd.needsApp) BlindSpotApp.openUrl(upd.apk); else { toast('Unpacking the delivery…'); BlindSpotApp.applyUpdate(); }
  };
}
// the privacy policy and help pages live on the game's website (the stores link there too)
const SITE = 'https://paimaxx.github.io/blindspot/';
function openPage(page) {
  sfx.key();
  if (window.BlindSpotApp && BlindSpotApp.openUrl) BlindSpotApp.openUrl(SITE + page);
  else window.open(page, '_blank', 'noopener');
}
const refit = () => { if (bag) frame(); };       // a card above the menu moves the free space: re-place the bag
// iPhone Safari has no install button: say once how to put the game on the Home Screen (full screen, offline)
const IOS = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function homeHint() {
  if (!IOS || window.BlindSpotApp || navigator.standalone || matchMedia('(display-mode: standalone)').matches || store.get('homeHint', 0)) return '';
  if (!Object.keys(prof.stars || {}).length) return '';                    // after their first bag, not over the welcome
  return `📲 Share → <b>Add to Home Screen</b> for full screen <button class="link" id="hint-ok">OK</button>`;
}
// once per version: after an update lands, say what's new
let arrivedChecked = false;
function arrived() {
  if (arrivedChecked) return; arrivedChecked = true;
  fetch('version.json').then(r => r.json()).then(v => {
    const seen = store.get('seenVersion', 0);
    store.set('seenVersion', v.version);
    if (seen && v.version > seen) { sfx.levelUp(); toast(`Updated to v${v.version}. ${v.notes || ''}`, 5000); }
  }).catch(() => {});
}
function toast(msg, ms = 2200) { const t = $('#toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => { t.style.display = 'none'; }, ms); }

// ------------------------------------------------------------------ title
let demo = null;
function showTitle() {
  mode = 'none'; wrap.style.visibility = ''; body.className = 'title'; M.mood('menu');
  const r = results(), nx = nextLevel();
  $('#levels').innerHTML = LEVELS.map((_, i) => {
    const k = 'L' + (i + 1), res = r[k], locked = i + 1 > nx, paid = !Shop.canPlay(k);
    const st = prof.stars[k] || 0;
    return `<button class="lv ${res ? (res.ok ? 'ok' : 'no') : ''} ${locked ? 'locked' : ''} ${paid ? 'paid' : ''} ${!res && i + 1 === nx ? 'next' : ''}" data-k="${k}" aria-label="Bag ${i + 1}${res ? `, ${st} stars` : locked ? ', locked' : ''}${paid ? ', in the Full Basket' : ''}">${i + 1}${res ? `<i class="mini">${'★'.repeat(st)}${'☆'.repeat(3 - st)}</i>` : ''}</button>`;
  }).join('');
  const rk = J.rankOf(prof.xp);
  $('#tagline').textContent = greet();
  $('#me').innerHTML = `<div class="me-row"><b>${prof.name ? `<button class="me-name" id="me-name" aria-label="Change your name">${esc(prof.name)}</button>, ` : ''}${esc(rk.name)}</b><span>${totalStars()} / ${NLEV * 3} ★${prof.streak >= 2 ? ` · streak ${prof.streak}` : ''}</span></div><div class="rb"><i style="width:${(rk.frac * 100).toFixed(1)}%"></i></div><div class="rb-sub">${prof.xp.toLocaleString()} pts${rk.next ? ` · ${rk.toNext.toLocaleString()} to ${esc(rk.next)}` : ''}</div>`;
  const done = Object.keys(r).filter(k => k[0] === 'L').length;
  $('#play').textContent = done >= NLEV ? 'See your score' : done ? `Play bag ${nx}` : 'Play';
  if ($('#me-name')) $('#me-name').onclick = () => { unlock(); sfx.key(); askName(false); };
  $('#bakery').innerHTML = Bk.card();
  updCard(); arrived(); Shop.refresh();
  if (window.BlindSpotApp && BlindSpotApp.booted) BlindSpotApp.booted();      // tells the app's update watchdog all is well
  $('#bk-card').onclick = () => { unlock(); sfx.key(); Bk.pieReady() ? Bk.pieNight(showTitle) : Bk.openBakery(showTitle); };
  const dres = r[todayKey()];
  $('#daily-note').textContent = dres ? `Today's bag: ${dres.ok ? 'passed' : 'it got you'}. A new one lands at midnight.` : 'A new bag every day.';
  const hint = homeHint();                       // iPhone Safari, once: how to install (in the footer, so the menu never grows)
  if (hint) { const n = $('#daily-note'), was = n.textContent; n.innerHTML = hint; $('#hint-ok').onclick = () => { sfx.key(); store.set('homeHint', 1); n.textContent = was; }; }
  if (!demo) demo = makePuzzle('DEMO');
  frameFit = 2.3; setBag(demo); mode = 'demo';
}
$('#levels').addEventListener('click', e => { const b = e.target.closest('.lv'); if (b) { unlock(); brief(b.dataset.k); } });
$('#play').addEventListener('click', () => { unlock(); Object.keys(results()).filter(k => k[0] === 'L').length >= NLEV ? summary() : brief('L' + nextLevel()); });
$('#daily').addEventListener('click', () => { unlock(); brief(todayKey()); });
$('#how').addEventListener('click', () => {
  setSheet(`<p class="eyebrow">Rules</p><h2 class="sheet-title">Count the apples.</h2>
  <p class="lede">A bag spins once, for a few seconds. Then the lights go out and the questions start.</p>
  <p class="lede">Answer every question right to pass the bag.</p>
  <p class="lede">Nothing is impossible. Everything you will be asked about was in plain view.</p>
  <p class="lede">Every bag fills your basket. Every 3 bags it's Pie Night: slice, top and bake a pie to earn coins and build Gala's Bakery. Careful: a tomato you counted ends up in the pie.</p>
  <button class="cta" id="back">Got it</button>
  <p class="rules-foot">${prof.name ? `Playing as <b>${esc(prof.name)}</b> · ` : ''}<button class="link" id="rename">${prof.name ? 'Change name' : 'Add your name'}</button><span id="ver"></span></p>
  <p class="rules-foot"><button class="link" id="privacy">Privacy</button> · <button class="link" id="support">Help &amp; contact</button></p>`, 'sheet title-sheet');
  $('#back').onclick = showTitle;
  $('#rename').onclick = () => askName(false);
  $('#privacy').onclick = () => openPage('privacy.html');
  $('#support').onclick = () => openPage('support.html');
  fetch('version.json').then(r => r.json()).then(v => { $('#ver').textContent = ` · v${v.version}`; }).catch(() => {});
});
$('#mute').addEventListener('click', () => {
  setMuted(!isMuted()); store.set('muted', isMuted());
  $('#wave').style.display = isMuted() ? 'none' : ''; $('#mute').setAttribute('aria-label', isMuted() ? 'Sound off' : 'Sound on');
  if (!isMuted()) { unlock(); sfx.key(); M.start(); }
  M.sync();
});
$('#music').addEventListener('click', () => {
  M.setOn(!M.isOn()); store.set('music', M.isOn()); musicIcon();
  if (M.isOn()) { unlock(); M.start(); }
});
const musicIcon = () => { $('#music').classList.toggle('off', !M.isOn()); $('#music').setAttribute('aria-label', M.isOn() ? 'Music on' : 'Music off'); };
M.setOn(store.get('music', true)); musicIcon();
// music starts with the first tap anywhere (browsers need one); the Android app may start it straight away
// iPhones only let sound start inside a real tap (touchend/click, not always pointerdown): keep trying until it runs
const UNLOCK = ['pointerdown', 'touchend', 'click', 'keydown'];
const firstTap = () => {
  unlock(); M.start();
  const a = audio(); if (a && a.state === 'running') UNLOCK.forEach(t => document.removeEventListener(t, firstTap, true));
};
UNLOCK.forEach(t => document.addEventListener(t, firstTap, true));
try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* not Safari */ }   // follow the silent switch, mix with the player's own music
if (window.BlindSpotApp) firstTap();

// ------------------------------------------------------------------ brief: says as little as possible
function labelFor(key) {
  if (key[0] === 'L') return `Bag ${key.slice(1)} of ${NLEV}`;
  const [y, m, d] = key.slice(1).split('-').map(Number);
  return 'Daily bag · ' + new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
let current = null;
function brief(key) {
  if (!Shop.canPlay(key)) { fullBasket(key); return; }
  mode = 'none'; clearBag(); frameFit = 1.25; wrap.style.visibility = ''; M.mood('brief');
  setSheet(`<div class="brief-top"><div><p class="eyebrow">${esc(labelFor(key))}</p>
    <h2 class="sheet-title">Count the apples.</h2><p class="lede" id="lede">One look.</p></div>
    <div class="label-sticker" id="lot" hidden></div></div>
    <button class="cta" id="ready" disabled>Packing…</button>
    <button class="ghost-btn" id="b-menu">Back</button>`, 'sheet brief');
  $('#b-menu').onclick = showTitle;
  setTimeout(() => {
    let p;
    try { p = makePuzzle(key); } catch { toast('That bag could not be packed. Try another.'); return; }
    current = { p, key, answers: {} };
    if (p.level.noClock) $('#lede').innerHTML = 'One look. <b>No clock.</b>';
    if (p.anchor != null) { const l = $('#lot'); l.hidden = false; l.innerHTML = `<small>N°</small>${p.anchor}`; }
    const b = $('#ready'); b.disabled = false; b.textContent = "I'm ready"; b.onclick = countdown; b.focus({ preventScroll: true });
  }, 40);
}

// ------------------------------------------------------------------ the Full Basket (js/shop.js): bags 6+ are one purchase
let shopOff = null;
function fullBasket(key) {
  mode = 'none'; clearBag(); wrap.style.visibility = ''; M.mood('menu');
  const n = +key.slice(1);
  const draw = () => {
    if (Shop.canPlay(key)) { if (shopOff) shopOff(); shopOff = null; toast('Unlocked. Enjoy the full basket!'); confettiSoon(); brief(key); return; }
    const s = Shop.state(), busy = s === 'buying', pr = Shop.price();
    const note = s === 'pending' ? 'Your purchase is waiting for approval. The bags open as soon as it goes through.'
      : s === 'failed' ? "The store couldn't finish that. Nothing was charged; try again in a moment."
      : s === 'restored-none' ? 'No earlier purchase was found for this store account.'
      : s === 'unavailable' ? "The store isn't reachable right now. Check your connection and try again." : '';
    const links = [Shop.STORE_LINKS.ios && `<button class="ghost-btn" data-go="${esc(Shop.STORE_LINKS.ios)}">App Store</button>`,
      Shop.STORE_LINKS.android && `<button class="ghost-btn" data-go="${esc(Shop.STORE_LINKS.android)}">Google Play</button>`].filter(Boolean).join('');
    setSheet(`<p class="eyebrow">Gala's Full Basket</p>
      <h2 class="sheet-title">${n === Shop.FREE_BAGS + 1 ? 'You made it through the free bags.' : `Bag ${n} is in the Full Basket.`}</h2>
      <p class="lede">Unlock bags ${Shop.FREE_BAGS + 1} to ${NLEV}, every bag added later and the rest of Gala's tricks. One payment, yours for good. No ads, ever.</p>
      <p class="lede">The Daily Bag stays free for everyone.</p>
      ${note ? `<p class="lede"><b>${esc(note)}</b></p>` : ''}
      ${Shop.canBuy()
        ? `<button class="cta" id="fb-buy" ${busy ? 'disabled' : ''}>${busy ? 'Opening the store…' : pr ? `Unlock for ${esc(pr)}` : 'Unlock the Full Basket'}</button>
           <button class="ghost-btn" id="fb-restore" ${busy ? 'disabled' : ''}>Restore purchase</button>`
        : `<p class="lede">The Full Basket is in the Blind Spot app.</p>${links}`}
      <button class="ghost-btn" id="fb-back">Not now</button>`, 'sheet title-sheet');
    if ($('#fb-buy')) $('#fb-buy').onclick = () => { unlock(); sfx.key(); Shop.buy(); };
    if ($('#fb-restore')) $('#fb-restore').onclick = () => { unlock(); sfx.key(); Shop.restore(); };
    sheet.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => { sfx.key(); window.open(b.dataset.go, '_blank', 'noopener'); }; });
    $('#fb-back').onclick = () => { if (shopOff) shopOff(); shopOff = null; showTitle(); };
  };
  if (shopOff) shopOff();
  shopOff = Shop.onChange(draw);
  Shop.refresh();
  draw();
}
const confettiSoon = () => { try { J.rain(); sfx.key(); } catch { /* optional */ } };

// ------------------------------------------------------------------ look
function countdown() {
  unlock();
  body.className = 'counting';
  const c = $('#count'); c.style.display = 'grid';
  let n = 3;
  const step = () => {
    if (n === 0) { c.style.display = 'none'; startLook(); return; }
    c.textContent = n; c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); sfx.count(3 - n); n--; setTimeout(step, 520);
  };
  step();
}
function startLook() {
  setBag(current.p);
  body.className = 'look' + (current.p.level.noClock ? ' noclock' : '');
  $('#hud').style.display = 'block';
  sfx.go(); lastTick = -1;
  lookStart = performance.now(); mode = 'look';
  M.mood('look', { T: current.p.level.T, noClock: !!current.p.level.noClock });
}
function endLook() {
  mode = 'none'; wrap.style.visibility = ''; if (handRig) handRig.visible = false; if (held) held.visible = false;
  $('#hud').style.display = 'none';
  body.classList.add('blackout'); sfx.blackout(); buzz(25); M.mood('think');
  setTimeout(() => { clearBag(); ask(0); }, 120);
}

// ------------------------------------------------------------------ questions
function ordered(p) {             // number / choice questions first, the tap question last (it shows the bag)
  return p.questions.filter(q => q.type !== 'tap').concat(p.questions.filter(q => q.type === 'tap'));
}
let typed = '';
function ask(i) {
  const qs = ordered(current.p), q = qs[i];
  if (!q) return reveal();
  const step = qs.length > 1 ? `Question ${i + 1} of ${qs.length}` : labelFor(current.key);
  const t0 = performance.now();
  const done = a => {
    if (current.answers[q.id] !== undefined) return;
    current.answers[q.id] = a;
    const secs = (performance.now() - t0) / 1000;
    react(q, a, secs, () => ask(i + 1));
  };
  if (q.type === 'number') {
    typed = '';
    setSheet(`<p class="eyebrow">${step}</p><h2 class="sheet-title">${esc(q.text)}</h2>
      <div class="display empty" id="disp">?</div>
      <div class="pad" id="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-n="${n}">${n}</button>`).join('')}<button data-n="clear" aria-label="Clear">C</button><button data-n="0">0</button><button data-n="del" aria-label="Delete">&larr;</button></div>
      <button class="cta" id="lock" disabled>Lock it in</button>`, 'sheet full-sheet answer blackout');
    $('#pad').onclick = e => { const b = e.target.closest('button'); if (b) press(b.dataset.n); };
    $('#lock').onclick = () => typed !== '' && done(+typed);
  } else if (q.type === 'choice') {
    setSheet(`<p class="eyebrow">${step}</p><h2 class="sheet-title">${esc(q.text)}</h2>
      <div class="row2 choices">${q.options.map(([v, l]) => `<button class="cta" data-v="${v}">${esc(l)}</button>`).join('')}</div>`, 'sheet answer blackout');
    sheet.querySelectorAll('[data-v]').forEach(b => { b.onclick = () => done(b.dataset.v); });
  } else {
    // the bag as it was when the lights went out, frozen, every visible fruit tagged
    setSheet(`<p class="eyebrow">${step}</p><h2 class="sheet-title">${esc(q.text)}</h2><p class="small">Tap a tag on the bag.</p>`, 'sheet split answer');
    frameFit = 1.15; setBag(current.p); stateAt(current.p.level.T); mode = 'frozen';
    const vis = current.p.endVisible.filter(j => !(current.p.vanish && current.p.vanish.index === j));
    tags = vis.map((j, k) => {
      const el = document.createElement('button');
      el.className = 'tag on tap'; el.textContent = k + 1; el.setAttribute('aria-label', 'Fruit ' + (k + 1));
      el.onclick = () => done(j);
      tagsEl.appendChild(el); return { i: j, el };
    });
  }
}
function press(n) {
  if (n === 'del') typed = typed.slice(0, -1);
  else if (n === 'clear') typed = '';
  else if (typed.length < 2) typed = (typed === '0' ? '' : typed) + n;
  sfx.key();
  const d = $('#disp'); d.textContent = typed || '?'; d.classList.toggle('empty', !typed);
  $('#lock').disabled = typed === '';
}
document.addEventListener('keydown', e => {
  if (!$('#pad')) return;
  if (/^[0-9]$/.test(e.key)) press(e.key);
  else if (e.key === 'Backspace') press('del');
  else if (e.key === 'Enter' && typed !== '') $('#lock').click();
});

// ------------------------------------------------------------------ instant reaction to every answer
function judge(q, a, secs) {
  if (a === q.truth) {
    prof.streak++; prof.bestStreak = Math.max(prof.bestStreak, prof.streak);
    const speed = Math.max(0, Math.round(50 - 12 * Math.max(0, secs - 2.5))), pts = Math.round((100 + speed) * J.multOf(prof.streak));
    return { kind: 'right', pts, speed };
  }
  prof.streak = 0;
  if (q.type === 'number' && Math.abs(a - q.truth) === 1) return { kind: 'near', pts: 30 };
  return { kind: 'wrong', pts: 0 };
}
function react(q, a, secs, next) {
  const r = judge(q, a, secs), st = prof.streak, p = current.p;
  // counted the tomato(es)? roast it, unless a later question would give the tomato away
  const spoils = p.questions.some(x => x.id === 'lemon' && !(x.id in current.answers));
  const diff = a - q.truth, cnt = q.id === 'count';
  const roast = !cnt ? null
    : p.thief && p.tomatoes && !spoils && diff === p.tomatoes + 1 ? 'both'
    : p.thief && diff === 1 ? 'thief'
    : p.tomatoes && !spoils && diff === p.tomatoes ? 'tomato' : null;
  if (roast) { r.kind = 'wrong'; r.pts = 0; }
  current.pts = (current.pts || 0) + r.pts; current.fast = (current.fast || []).concat(secs);
  let mood, head, sub;
  M.duck();
  if (r.kind === 'right') {
    mood = st >= 5 ? 'cool' : 'happy'; head = J.line('right', { streak: st });
    sub = `+${r.pts}${J.multOf(st) > 1 ? `  ·  x${J.multOf(st)} streak` : ''}${r.speed >= 35 ? '  ·  quick!' : ''}`;
    sfx.combo(st); buzz([15, 30, 15]);
  } else if (r.kind === 'near') {
    mood = 'shock'; head = J.line('near'); sub = '+30 for being close'; sfx.ooh(); buzz(40);
  } else {
    const kind = roast ? roast
      : q.id === 'count' ? (a > q.truth ? 'over' : 'under') : q.id === 'lemon' ? (q.truth === 'yes' ? 'lemonYes' : 'lemonNo') : q.id === 'ring' ? (q.truth === 'yes' ? 'ringYes' : 'ringNo') : q.id;
    mood = Math.random() < .5 ? 'lol' : 'smug'; head = J.line(kind, { diff: a - q.truth });
    sub = prof.streak === 0 && current.hadStreak ? 'Streak lost' : 'The bag wins this one';
    Math.random() < .5 ? sfx.trombone() : sfx.boing(); buzz([60, 40, 120]); J.shake();
  }
  current.hadStreak = st > 0;
  head = J.named(head, prof.name, r.kind === 'right');
  const el = $('#react');
  el.innerHTML = `<div class="react-card ${r.kind}"><div class="gala-wrap ${J.MOODS[mood]}">${J.GALA}</div><p class="r-head">${esc(head)}</p><p class="r-sub">${esc(sub)}</p></div>`;
  el.className = 'show';
  const box = el.querySelector('.gala-wrap').getBoundingClientRect(), x = box.left + box.width / 2, y = box.top + box.height / 2;
  if (r.kind === 'right') { J.burst(x, y, 40 + Math.min(st, 10) * 12); J.floatText('+' + r.pts, x, y - 70, 'good'); }
  else if (r.kind === 'near') J.floatText('+30', x, y - 70);
  else J.puff(x, y);
  let gone = false;
  const finish = () => { if (gone) return; gone = true; el.className = ''; el.onclick = null; next(); };
  el.onclick = finish;
  setTimeout(finish, r.kind === 'right' ? 1150 : 1600);
  saveProf();
}

// ------------------------------------------------------------------ reveal
function explain(p, A) {
  const L = p.level, out = [], c = A.count, T = L.T.toFixed(1).replace(/\.0$/, '');
  if (p.hand) out.push(['The hand', `A hand covered part of the bag from ${(p.hand.t0 + 0.2).toFixed(1)} s for about a second. An interruption knocks a running count out of working memory, so you restart, or guess.`]);
  if (p.thief) out.push(['The thief', `At ${p.thief.t.toFixed(1)} s the hand left with an apple, in plain view. You had already counted it, and counting forward is easy; taking one back off is not.${c - p.truth === 1 ? ' You kept it.' : ''}`]);
  if ('ring' in A) out.push(['The ring', p.hand.ring ? 'The hand wore a gold ring. Everybody watches the apples; the hand is just "in the way".' : 'No ring. The question made you picture one.']);
  if (p.tomatoes) out.push(['Impostors', `${p.tomatoes > 1 ? p.tomatoes + ' tomatoes' : 'A tomato'} rode along (tagged in the replay). Round and red reads as "apple": the brain counts shapes first and checks for a stem later, if ever.${c - p.truth === p.tomatoes ? ' You counted ' + (p.tomatoes > 1 ? 'them.' : 'it.') : ''}`]);
  if (L.same) out.push(['Clones', 'Every red apple wore the exact same skin. With no landmarks, you can\'t tell which ones you already counted.']);
  if (L.noClock) out.push(['No clock', `The lights went out at ${T} s without warning. Without a clock you can't pace a count, so most people are mid-sweep when it ends.`]);
  if (c !== p.truth && !p.vanish && c - p.truth !== p.tomatoes && !(p.thief && c - p.truth === 1)) out.push(c > p.truth
    ? ['Look-alikes', 'Identical apples coming back round look new, so at least one got counted twice.']
    : ['Glimpses', 'The ones people miss are the ones they only saw in slivers between the others.']);
  if (p.anchor != null) out.push(['The label', `The bag's label said N° ${p.anchor}. It had nothing to do with the count, but a number seen just before estimating drags the estimate toward it.${c === p.anchor ? ' You said exactly that.' : ''}`]);
  if (p.hiders.length) out.push(['The hider', `${p.hiders.length > 1 ? p.hiders.length + ' apples' : 'One apple'} sat deep in the middle (glowing red in the replay), more than half in view for under a second of ${T}.`]);
  if (L.size) out.push(['Big and small', 'Mixed sizes: big apples take up the space, so the bag looks like it holds fewer.']);
  if (p.vanish) out.push(['Now you see it', `One apple left the bag at ${p.vanish.t.toFixed(1)} s, while the others hid it. You saw it earlier, so memory kept counting it.`]);
  if (p.flicker) out.push(['The blink', `At ${p.flicker.t.toFixed(1)} s the screen blinked and a red apple turned green. Changes during a blink are almost invisible.`]);
  if ('green' in A && !p.flicker) out.push(['Colour by area', 'Greens seen only in slivers behind red rarely get counted.']);
  if (p.track) out.push(['The gold one', 'Following one apple among identical ones through a spin: most people lose it at the first pass behind the bunch.']);
  if ('dir' in A) out.push([L.reverse ? 'U-turn' : 'Direction', L.reverse ? `The spin reversed at ${(L.reverse * L.T).toFixed(1)} s. Busy counting, few people notice.` : 'Counting takes all your attention. The spin direction was right in front of you.']);
  if ('lemon' in A) out.push(['Something else', L.lemon || p.tomatoes ? `There was ${[L.lemon && 'a lemon', p.tomatoes && (p.tomatoes > 1 ? p.tomatoes + ' tomatoes' : 'a tomato')].filter(Boolean).join(' and ')} in the bag. When you hunt for apples, your brain filters out whatever is not one.` : 'There was nothing but apples. A question about something else plants a doubt.']);
  if (L.reverse && !('dir' in A)) out.push(['U-turn', `The spin reversed at ${(L.reverse * L.T).toFixed(1)} s, so apples you had counted came round again.`]);
  return out;
}
const fmt = (q, v) => q.type === 'choice' ? q.options.find(o => o[0] === v)?.[1] ?? v : q.type === 'tap' ? (v === q.truth ? 'that one' : 'a different one') : v;

function reveal() {
  const p = current.p, key = current.key, A = current.answers, qs = ordered(p);
  const marks = qs.map(q => A[q.id] === q.truth), ok = marks.every(Boolean);
  saveResult(key, { ok, t: Date.now() }); M.mood('menu');
  const basket = Bk.addBag(p, A, ok), pie = Bk.pieReady();
  const idx = key[0] === 'L' ? +key.slice(1) : 0, last = idx === NLEV;
  const tricks = explain(p, A);
  // stars: 1 = count right, 2 = everything right, 3 = everything right and quick (avg under 4 s)
  const avg = current.fast.reduce((a, b) => a + b, 0) / current.fast.length;
  const stars = !marks[0] ? 0 : !ok ? 1 : avg < 4 ? 3 : 2;
  const bonus = ok ? 250 + 50 * qs.length : 0, gained = (current.pts || 0) + bonus;
  const xp0 = prof.xp, rank0 = J.rankOf(xp0);
  prof.xp += gained;
  const prevStars = prof.stars[key] || 0; if (stars > prevStars) prof.stars[key] = stars;
  saveProf();
  const rank1 = J.rankOf(prof.xp), rankUp = rank1.i > rank0.i;
  setSheet(`<div class="tally"><div class="sticker ${ok ? 'ok' : 'no'}">${ok ? 'Passed' : 'Fooled'}</div>
      <div class="stars" aria-label="${stars} of 3 stars">${[0, 1, 2].map(i => `<span class="st" data-i="${i}">★</span>`).join('')}</div>
      <div class="score"><b id="pts">0</b><small>points${bonus ? ` · incl. ${bonus} pass bonus` : ''}</small></div></div>
    <div class="rankbar"><div class="rb-top"><b id="rk">${esc(rank0.name)}</b><span>${prof.streak >= 2 ? `Streak ${prof.streak}` : `Best streak ${prof.bestStreak}`}</span></div>
      <div class="rb"><i id="rbar" style="width:${(rank0.frac * 100).toFixed(1)}%"></i></div>
      <div class="rb-sub" id="rsub">${rank1.next ? `${rank1.toNext.toLocaleString()} to ${esc(rank1.next)}` : 'Top rank'}</div></div>
    ${Bk.basketNote(basket)}
    <ul class="answers">${qs.map((q, i) => `<li class="${marks[i] ? 'r' : 'w'}"><span>${esc(q.text)}</span><b>${marks[i] ? 'Right' : `You: ${esc(fmt(q, A[q.id]))} · Answer: ${esc(q.type === 'tap' ? 'gold tag in the replay' : fmt(q, q.truth))}`}</b></li>`).join('')}</ul>
    ${tricks.length ? `<details class="how"><summary>How it got you</summary><ul class="tricks">${tricks.map(([h, t]) => `<li><b>${esc(h)}</b><span>${esc(t)}</span></li>`).join('')}</ul></details>` : ''}
    <div class="row2" style="margin-top:14px"><button class="ghost-btn" id="share">${window.BlindSpotApp || (navigator.share && matchMedia('(pointer: coarse)').matches) ? 'Share result' : 'Copy result'}</button><button class="ghost-btn" id="menu">Menu</button></div>
    <button class="cta pulse" id="next">${pie ? 'Pie Night 🥧' : key[0] !== 'L' ? 'Done' : last ? 'Your score' : ok ? 'Next bag' : 'Get revenge: next bag'}</button>`, 'sheet split reveal');
  $('#menu').onclick = showTitle;
  const onward = () => key[0] !== 'L' ? showTitle() : last ? summary() : brief('L' + (idx + 1));
  $('#next').onclick = () => pie ? (mode = 'none', Bk.pieNight(onward)) : onward();
  $('#share').onclick = async () => {
    const text = `Blind Spot · ${labelFor(key)}${prof.name ? ` · ${prof.name}` : ''}\n${marks.map(m => m ? '🟩' : '🟥').join('')} ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)} ${gained} pts\nOne look. Count the apples.`;
    if (window.BlindSpotApp) { BlindSpotApp.share(text); return; }   // the Android and iPhone apps: native share sheet
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(text); toast('Copied.'); } catch { toast('Copy is blocked here.'); }
  };
  // the payoff, in order: stars pop, points count up, the rank bar fills (and maybe ranks up)
  ok ? (J.rain(ok && stars === 3 ? 140 : 70)) : 0;
  [0, 1, 2].forEach(i => setTimeout(() => {
    const el = sheet.querySelector(`.st[data-i="${i}"]`); if (!el) return;
    if (i < stars) { el.classList.add('on'); sfx.star(i); const b = el.getBoundingClientRect(); J.burst(b.left + b.width / 2, b.top + b.height / 2, 16, ['#f2c230', '#ffe27a']); }
    else el.classList.add('off');
  }, 350 + i * 330));
  setTimeout(() => { const el = $('#pts'); if (el) J.countUp(el, 0, gained, 900, v => v % 7 === 0 && sfx.coin()); }, 1350);
  setTimeout(() => {
    const bar = $('#rbar'); if (!bar) return;
    if (rankUp) {
      bar.style.width = '100%';
      setTimeout(() => {
        bar.style.transition = 'none'; bar.style.width = '0%'; void bar.offsetWidth; bar.style.transition = ''; bar.style.width = (rank1.frac * 100).toFixed(1) + '%';
        $('#rk').textContent = rank1.name; $('#rk').classList.add('up');
        sfx.levelUp(); J.rain(160); buzz([30, 50, 30, 50, 80]);
        toast(`Rank up: ${rank1.name}`);
      }, 700);
    } else bar.style.width = (rank1.frac * 100).toFixed(1) + '%';
  }, 2300);
  // x-ray replay: hiders glow red, the gold apple gets a gold tag, final state shown
  frameFit = 1.15; setBag(p); stateAt(p.level.T); xray(true, p.hiders); xrayBase = -performance.now() / 1000 * 0.45; mode = 'xray';
  const ang = i => Math.atan2(p.fruit[i].pos[0], p.fruit[i].pos[2]);
  const ord = p.fruit.map((_, i) => i).sort((a, b) => ang(a) - ang(b));
  const seq = ord.filter(i => !p.hiders.includes(i)).concat(ord.filter(i => p.hiders.includes(i)));
  let n = 0; tags = [];
  seq.forEach((i, k) => {
    const f = p.fruit[i], el = document.createElement('div'), stolen = p.thief && p.thief.index === i, gone = (p.vanish && p.vanish.index === i) || stolen;
    const isGold = p.track && p.track.index === i, swapped = p.flicker && p.flicker.index === i;
    el.className = 'tag' + (gone ? ' ghost' : f.kind === 'lemon' ? ' lemon' : f.kind === 'tomato' ? ' tomato' : isGold ? ' gold' : p.hiders.includes(i) ? ' hider' : swapped ? ' swap' : '');
    el.textContent = stolen ? 'stolen' : gone ? 'gone' : f.kind === 'lemon' ? 'lemon' : f.kind === 'tomato' ? '🍅' : ++n;
    tagsEl.appendChild(el); tags.push({ i, el });
    setTimeout(() => { el.classList.add('on'); p.hiders.includes(i) ? sfx.hider() : sfx.pop(k); }, 3200 + k * 170);
  });
}

// ------------------------------------------------------------------ summary
function summary() {
  M.mood('menu');
  const r = results(), marks = LEVELS.map((_, i) => r['L' + (i + 1)]);
  const score = marks.filter(m => m && m.ok).length;
  const line = score >= 10 ? 'Almost nobody gets here.' : score >= 6 ? 'Sharper than most. The deep bags still got you.' : score >= 3 ? 'About where most people land.' : 'The bags won. Now you know they lie.';
  setSheet(`<p class="eyebrow">All ${NLEV} bags</p><h2 class="sheet-title">You passed ${score} of ${NLEV}.</h2>
    <p class="lede">${esc(line)}</p>
    <div class="levels" style="flex-wrap:wrap">${marks.map((m, i) => `<span class="lv ${m ? (m.ok ? 'ok' : 'no') : 'locked'}">${i + 1}</span>`).join('')}</div>
    <button class="cta" id="s-daily">Try today's bag</button>
    <button class="ghost-btn" id="s-reset">Start over</button><button class="ghost-btn" id="s-menu">Menu</button>`, 'sheet title-sheet');
  $('#s-daily').onclick = () => brief(todayKey());
  $('#s-reset').onclick = () => { store.set('results2', {}); showTitle(); };  // stars and rank are kept: replays can still earn them
  $('#s-menu').onclick = showTitle;
}

// ------------------------------------------------------------------ boot
setMuted(!!store.get('muted', false));
if (isMuted()) { $('#wave').style.display = 'none'; $('#mute').setAttribute('aria-label', 'Sound off'); }
requestAnimationFrame(loop);
loadFruit().then(() => {
  $('#loading').remove(); resize(); showTitle();
  if (prof.name === undefined) askName(true);          // first launch: Gala introduces herself
}).catch(e => {
  console.error('boot', e && e.stack || e);
  if (!$('#err')) return;
  $('#err').style.display = 'block';
  $('#err').textContent = 'The apples did not load (' + (e && e.message || e) + '). Check your connection and reload.';
});
if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.BlindSpotApp) {   // the app serves its own files
  try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch { /* sandboxed */ }
}
}
