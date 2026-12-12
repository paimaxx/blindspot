// Writes the update feed the Android app checks: every game file with its SHA-256 and size.
//   node tools/release.mjs <base-url> > update/latest.json
// <base-url> is where the files are served, pinned to one commit, e.g.
//   https://raw.githubusercontent.com/paimaxx/blindspot/<commit>/
// tools/publish-update.sh does the whole release (commit the files, then the feed pointing at that commit).
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const GAME = ['index.html', 'manifest.webmanifest', 'version.json', 'js', 'assets', 'vendor', 'fonts'];   // what the app plays
const SKIP = /(^|\/)(\.|LICENSE|README)|\.md$/;
const base = process.argv[2];
if (!base || !/^https?:\/\/.+\/$/.test(base)) { console.error('usage: node tools/release.mjs <base-url ending in />'); process.exit(1); }

const files = {};
const walk = p => {
  const full = join(ROOT, p);
  if (statSync(full).isDirectory()) { for (const n of readdirSync(full).sort()) walk(join(p, n)); return; }
  const rel = relative(ROOT, full).split('\\').join('/');
  if (SKIP.test(rel)) return;
  const buf = readFileSync(full);
  files[rel] = [createHash('sha256').update(buf).digest('hex'), buf.length];
};
GAME.forEach(walk);
const v = JSON.parse(readFileSync(join(ROOT, 'version.json'), 'utf8'));
const feed = {
  version: v.version,
  notes: v.notes || '',
  minNative: v.minNative || 1,          // bump (and ship a new APK) only when the Java side changes
  apk: v.apk || 'https://github.com/paimaxx/blindspot/raw/main/download/BlindSpot.apk',
  minNativeIOS: v.minNativeIOS || 1,    // the iPhone app's own: bump (and ship a new app) only when the Swift side changes
  ios: v.ios || 'https://github.com/paimaxx/blindspot#iphone',
  base,
  files,
};
process.stdout.write(JSON.stringify(feed, null, 1) + '\n');
console.error(`v${feed.version}: ${Object.keys(files).length} files, ${(Object.values(files).reduce((a, f) => a + f[1], 0) / 1048576).toFixed(2)} MB`);
