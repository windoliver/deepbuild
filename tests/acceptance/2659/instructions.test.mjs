import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { HERE, ID, deepShow, granted, tail } from './lib.mjs';

const LINE = 1.2;
const ROUNDS = 15;

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

test(`${ID[4]} a frame of 2,000 animated items retires at most ${LINE} times the instructions per item of a frame of 200, over ${ROUNDS} alternated rounds`, { timeout: 6 * 3_600_000 }, () => {
  const bin = deepShow();
  const run = granted('timed', [process.execPath, join(HERE, 'measure.mjs'), bin]);
  const last = (run.stdout ?? '').trim().split('\n').reverse().find((line) => line.startsWith('{'));
  if (run.status !== 0 || !last) assert.fail(`BLOCKED: measure.mjs exited ${run.status}: ${tail(run.stderr)}\n${tail(run.stdout)}`);
  const { rounds } = JSON.parse(last);
  const shown = rounds.map((r) => `round ${r.round} (load ${r.load.toFixed(1)}): ${Object.entries(r.perItem).map(([n, x]) => `${n} items ${x === null ? 'uncounted' : Math.round(x)}`).join(', ')} instructions per item a frame, ratio ${r.ratio === null ? 'none' : r.ratio.toFixed(3)}`).join('\n');
  const ratios = rounds.map((r) => r.ratio);
  if (rounds.length !== ROUNDS || ratios.some((r) => r === null)) assert.fail(`INCONCLUSIVE: instructions retired were not counted in every one of ${ROUNDS} rounds:\n${shown}`);
  const m = median(ratios);
  assert.ok(m <= LINE, `FAIL: the instructions per item of a 2,000-item frame are ${m.toFixed(3)} times a 200-item frame's (median of ${ROUNDS} rounds), over ${LINE}:\n${shown}`);
});
