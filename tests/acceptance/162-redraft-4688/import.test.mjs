import test from 'node:test';
import { ID, MIB, RUNS, decide, importOnce, importRequest, scratch, show } from './helpers.mjs';

test(`#162.30ea626f importing a 1 MB Lottie file takes under 2 s and under 200 MB, five runs after a warm-up judged by judgeLimit on idle cores, on a fit reference Mac`, { timeout: 900_000 }, (t) => { // deadline: six imports, each bounded at 120 s
  const dir = scratch(t, 'deep162-import-');
  const { request, bytes, layers } = importRequest(dir);
  if (bytes < MIB || bytes >= 1.1 * MIB) throw Error(`BLOCKED: the generated Lottie file is ${bytes} bytes, not 1 MB`);
  console.log(`${ID} import file: ${bytes} bytes, ${layers} layers`);
  const warm = importOnce(request, layers);
  console.log(`${ID} import warm-up: ${JSON.stringify(warm)}`);
  const rows = [];
  for (let n = 1; n <= RUNS; n++) rows.push(importOnce(request, layers));
  show('import', rows);
  decide(t, [
    { name: 'import of the 1 MB Lottie file, ms', limit: 2000, metric: 'elapsedMs' },
    { name: 'import of the 1 MB Lottie file, peak bytes', limit: 200_000_000, metric: 'peakBytes' },
  ], rows);
});
