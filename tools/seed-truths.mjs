// Prints SQL that registers every puzzle key with its true answer.
// Re-run (and apply the SQL) whenever js/puzzle.js changes level definitions.
//   node tools/seed-truths.mjs 2026-12-01 2027-12-31 > seed.sql
import { makePuzzle, LEVELS } from '../js/puzzle.js';
const [from = '2026-12-01', to = '2027-12-31'] = process.argv.slice(2);
const keys = LEVELS.map((_, i) => 'L' + (i + 1));
for (let d = new Date(from + 'T12:00:00'); d <= new Date(to + 'T12:00:00'); d.setDate(d.getDate() + 1)) {
  const p = n => String(n).padStart(2, '0');
  keys.push(`D${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`);
}
const rows = [], stats = { hiders: 0, fails: 0, ms: 0, max: 0 };
for (const k of keys) {
  const t = Date.now();
  try { const pz = makePuzzle(k); rows.push(`('${k}',${pz.truth})`); stats.hiders += pz.hiders.length > 0; }
  catch (e) { stats.fails++; console.error('FAIL', k, e.message); }
  const dt = Date.now() - t; stats.ms += dt; stats.max = Math.max(stats.max, dt);
}
console.log(`insert into public.blindspot_puzzles (puzzle_key, truth) values\n${rows.join(',\n')}\non conflict (puzzle_key) do update set truth = excluded.truth;`);
console.error(`${keys.length} keys, ${stats.fails} failed, ${stats.hiders} with hiders, avg ${(stats.ms / keys.length).toFixed(0)}ms, max ${stats.max}ms`);
