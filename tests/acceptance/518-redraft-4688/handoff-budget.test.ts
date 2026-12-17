import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  FRAMES, ID, LIMIT, REPO, baseShow, bench, buildShow, exportFilm, loadNow, mergeBase, plantLoad, removeTemps, restoreLoad, unfit, type Load,
} from './helpers.ts';

const RUNS = 5;
let planted = 0;
beforeAll(() => { planted = plantLoad(); });
afterAll(() => { restoreLoad(); removeTemps(); });

test(`#518.b0585e2f on the reference Mac, the hand-off to the encode job adds under 5% to a 1080p60 export's time over the merge base (five paired runs, judged by idle cores)`, async (ctx) => {
  const b = await bench();
  const first = unfit(b, b.fingerprint());
  if (first) ctx.skip(`INCONCLUSIVE: the budget counts only on a fit reference Mac, so no run is made here: ${first}`);

  const change = { bin: buildShow(), cwd: REPO };
  const base = mergeBase();
  const old = baseShow(base.sha, change.bin);

  const warm = exportFilm(change, 'the change');
  exportFilm(old, 'the merge base');
  const encoder = warm.receipt['encoder'];
  expect(typeof encoder?.['name'] === 'string' && ['surface', 'copy'].includes(warm.receipt['handoff']), `the change's export of ${FRAMES} frames goes to an encode tool through the hand-off: receipt encoder ${JSON.stringify(encoder ?? null)}, handoff ${JSON.stringify(warm.receipt['handoff'] ?? null)}`).toBe(true);

  const runs: number[] = [];
  const idle: (number | null)[] = [];
  const loads: Load[] = [];
  const shown: string[] = [];
  for (let k = 0; k < RUNS; k++) {
    const start = loadNow();
    const mark = b.idleMark();
    const changeFirst = k % 2 === 0;
    const one = changeFirst ? exportFilm(change, 'the change') : exportFilm(old, 'the merge base');
    const two = changeFirst ? exportFilm(old, 'the merge base') : exportFilm(change, 'the change');
    idle.push(b.idleSince(mark));
    loads.push({ start, end: loadNow() });
    const [mine, theirs] = changeFirst ? [one.wall, two.wall] : [two.wall, one.wall];
    runs.push(mine / theirs);
    shown.push(`run ${k + 1}: ${mine.toFixed(3)} s vs ${theirs.toFixed(3)} s = ${(mine / theirs).toFixed(4)}, idle ${idle[k] ?? 'unread'}`);
  }

  const machine = b.fingerprint();
  const result = b.judgeLimit({ limit: LIMIT, runs, fingerprint: machine, loads, idle });
  const reading = `${shown.join('; ')}; load planted at ${planted}; merge base ${base.sha.slice(0, 12)} (${base.how}; ${old.how}); judged ${result.status}${result.reason ? `: ${result.reason}` : ''}`;
  console.log(`${ID} ${reading}`);
  if (result.status === 'BLOCKED') throw Error(`BLOCKED: ${reading}`);
  if (result.status === 'INCONCLUSIVE') {
    const why = unfit(b, machine);
    const loaded = idle.some((cores) => cores === null || cores < 1000);
    expect(why === null && !loaded, `INCONCLUSIVE on a fit reference Mac with every run leaving a core or more idle: the judge read the planted load, not the idle cores. ${reading}`).toBe(false);
    ctx.skip(`INCONCLUSIVE: ${why ?? 'a run left under one core idle, or its idle cores weren\'t read'}; ${reading}`);
  }
  expect(result.status, `the change's export time over the merge base's stays under ${LIMIT} in each of five paired runs: ${reading}`).toBe('PASS');
}, 1_140_000); // deadline: under the lane's 20-minute cap: two deep-show builds at most and twelve 10 s 1080p60 exports
