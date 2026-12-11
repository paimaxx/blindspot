import { makePuzzle } from '../js/puzzle.js';
const keys = process.argv.slice(2).length ? process.argv.slice(2) : Array.from({length:12},(_,i)=>'L'+(i+1));
for (const k of keys) {
  const t0 = Date.now(); const p = makePuzzle(k);
  console.log(k.padEnd(12), 'n', p.level.n, 'hiders', JSON.stringify(p.hiders), 'vanish', p.vanish?p.vanish.t.toFixed(1):'-', 'flick', p.flicker?p.flicker.t.toFixed(1):'-', 'track', p.track?p.track.index:'-',
    '| Q:', p.questions.map(q=>q.id+'='+q.truth).join(' '), '| tries', p.attempt, (Date.now()-t0)+'ms');
}
