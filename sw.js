// Offline cache so the installed Android app opens without a connection. Bump VERSION on every release.
const VERSION = 'blindspot-v7';
const CORE = ['./', 'index.html', 'manifest.webmanifest', 'js/game.js', 'js/puzzle.js', 'js/stats.js', 'js/sfx.js', 'js/juice.js', 'js/bakery.js', 'js/music.js', 'version.json',
  'vendor/three/build/three.module.js', 'vendor/three/build/three.core.js',
  'vendor/three/examples/jsm/loaders/GLTFLoader.js', 'vendor/three/examples/jsm/utils/BufferGeometryUtils.js',
  'vendor/three/examples/jsm/utils/SkeletonUtils.js', 'vendor/three/examples/jsm/environments/RoomEnvironment.js',
  'assets/fruit.glb', 'assets/icon-192.png', 'assets/icon-512.png',
  'fonts/fonts.css', 'fonts/dm-sans-latin-400-normal.woff2', 'fonts/dm-sans-latin-500-normal.woff2', 'fonts/dm-sans-latin-700-normal.woff2', 'fonts/unbounded-latin-500-normal.woff2', 'fonts/unbounded-latin-700-normal.woff2', 'fonts/unbounded-latin-800-normal.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // stats calls go straight to the network
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
});
