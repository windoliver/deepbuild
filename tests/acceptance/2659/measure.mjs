import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseInstructions } from '../../../scripts/benchmark.mjs';
import { animated, oneShown, withEvidence } from './lib.mjs';

const SIZES = [200, 2_000];
const ROUNDS = 15;
const WARM = 2;
const TIMED = 30;

const bin = process.argv[2];
const scratch = mkdtempSync(join(tmpdir(), 'acceptance-2659-instructions-'));

function instructionsOf(count, frames) {
  const doc = animated(count);
  const scenario = oneShown(doc, [
    { call: 'eval', doc: doc.id, t: 0 },
    { call: 'frames', doc: doc.id, count: frames, from: '1s', step: '1f', pixels: false },
  ]);
  const report = join(scratch, 'time');
  const run = withEvidence(scenario, (s) => spawnSync('/usr/bin/time', ['-l', '-o', report, bin, 'run'], { input: `${JSON.stringify(s)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000, killSignal: 'SIGKILL' }));
  if (run.error || run.status !== 0) throw Error(`deep-show run with ${count} items exited ${run.status ?? run.error?.message}: ${String(run.stderr).slice(-1500)}`);
  const answer = JSON.parse(run.stdout.trim().split('\n').at(-1));
  const ran = answer.replies?.[1]?.frames?.map((f) => f.ran) ?? [];
  if (answer.ok !== true || ran.length !== frames || ran.some((r) => !(r > 0))) throw Error(`deep-show ran no frames of ${count} items: ${JSON.stringify(answer).slice(0, 1500)}`);
  return parseInstructions(readFileSync(report, 'utf8'), process.platform);
}

const rounds = [];
try {
  for (let round = 0; round < ROUNDS; round++) {
    const order = round % 2 ? [...SIZES].reverse() : SIZES;
    const perItem = {};
    const load = loadavg()[0];
    for (const count of order) {
      const warm = instructionsOf(count, WARM);
      const timed = instructionsOf(count, WARM + TIMED);
      perItem[count] = warm === null || timed === null ? null : (timed - warm) / TIMED / count;
    }
    const [small, large] = SIZES.map((n) => perItem[n]);
    rounds.push({ round, order, load, perItem, ratio: small && large ? large / small : null });
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
console.log(JSON.stringify({ sizes: SIZES, frames: TIMED, rounds }));
