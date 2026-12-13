import test from 'node:test';
import { ID, RUNS, buildRelease, decide, exportOnce, scratch, show } from './helpers.mjs';

test(`#162.30ea626f exporting a 200-item title with 2,000 keys to Lottie takes under 1 s, five runs after a warm-up judged by judgeLimit on idle cores, on a fit reference Mac`, { timeout: 5_400_000 }, (t) => { // deadline: a release build bounded at 60 min, then six release deep-show exports, each bounded at 300 s
  buildRelease();
  const dir = scratch(t, 'deep162-export-');
  const warm = exportOnce(dir, 0);
  console.log(`${ID} export warm-up: ${JSON.stringify(warm)}`);
  const rows = [];
  for (let n = 1; n <= RUNS; n++) rows.push(exportOnce(dir, n));
  show('export', rows);
  decide(t, [{ name: 'export of the 200-item title, ms (receipt timing.wall)', limit: 1000, metric: 'wallMs' }], rows);
});
