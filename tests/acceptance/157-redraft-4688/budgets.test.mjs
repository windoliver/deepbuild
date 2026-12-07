import test from 'node:test';
import { fingerprint } from '../../../scripts/benchmark.mjs';
import { BUILD_MS, DECODE_LIMIT_S, PROBE_LIMIT_S, RUN_MS, exportOnce, judged, pinLoad, recordNamesCriterion, settle, showBinary, unfit } from './helpers.mjs';

const RUNS = 5;
const CRITERION = '#157.d2250c69';

// deadline: the release build's BUILD_MS, then a warm-up and five runs each stopped by measureOnce at RUN_MS, plus a minute for the fingerprint and the record
test(`${CRITERION} on a fit reference Mac, a 10 s 1080p60 H.264 delivery's fidelity decode takes at most 1.25 s (8x real time) and its color probe under 1 s, judged by judgeLimit on each run's idle cores with the load planted above the cores`, { timeout: BUILD_MS + (RUNS + 1) * RUN_MS + 60_000 }, (t) => {
  recordNamesCriterion();
  const machine = fingerprint();
  console.log(`${CRITERION} machine: ${JSON.stringify(machine)}`);
  const problems = unfit(machine);
  if (problems.length) return t.skip(`INCONCLUSIVE: the budgets count only on a fit reference Mac, and this one isn't: ${problems.join('; ')}`);
  const bin = showBinary();
  const pinned = pinLoad();
  console.log(`${CRITERION} the one-minute load is planted at ${pinned}, above the machine's cores; the cores' ticks stay real`);
  exportOnce(bin, pinned, 'warm-up');
  const readings = Array.from({ length: RUNS }, (_, k) => exportOnce(bin, pinned, `run ${k + 1}`));
  const loaded = readings.map((r, k) => [k + 1, r.idle]).filter(([, idle]) => idle === null || idle < 1000);
  if (loaded.length) return t.skip(`INCONCLUSIVE: ${loaded.map(([k, idle]) => `run ${k} left ${idle === null ? 'unread' : `${idle} thousandths of a core`} idle`).join('; ')}, under one core: loaded runs count neither way`);
  const decode = judged('decode', DECODE_LIMIT_S, readings, machine);
  const probe = judged('probe', PROBE_LIMIT_S, readings, machine);
  settle(decode);
  settle(probe);
});
