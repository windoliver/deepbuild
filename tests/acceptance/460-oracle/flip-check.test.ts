import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  AC, FLIP_COMMIT, FLIP_TEST_MEAN, REPO, TIMEOUT, crossWorld, deepOracle, deepShow, fixtureName, flipImages, lastJson, rendererPlan, rowOf, runOn, studio,
  type JsonObject,
} from './helpers.ts';

function check(planted?: string): { status: number | null; answer: JsonObject } {
  const bin = deepOracle();
  flipImages();
  const r = spawnSync(bin, ['check', ...(planted ? ['--planted', planted] : [])], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, answer: lastJson(r, `deep-oracle check${planted ? ` --planted ${planted}` : ''}`) };
}

it(`${AC[8]} deep-oracle check reproduces the mean 0.159691 FLIP's own test expects for its reference and test images at ${FLIP_COMMIT.slice(0, 8)}, the FLIP nv-flip 0.1.2 builds`, () => {
  const { status, answer } = check();
  expect(readFileSync(join(REPO, 'Cargo.lock'), 'utf8'), 'the oracle builds nv-flip 0.1.2').toMatch(/name = "nv-flip"\nversion = "0\.1\.2"/);
  expect({ verdict: answer['verdict'], expected: answer['expected'], flip_commit: answer['flip_commit'] }, JSON.stringify(answer)).toEqual({ verdict: 'PASS', expected: FLIP_TEST_MEAN, flip_commit: FLIP_COMMIT });
  expect((answer['mean'] as number).toFixed(6), 'the mean at six decimals').toBe(FLIP_TEST_MEAN.toFixed(6));
  expect(status, 'the check exits 0 on PASS').toBe(0);
}, TIMEOUT);

it(`${AC[8]} planted test_shifted: with the test image moved one pixel to the right the check misses 0.159691 and FAILs naming both means`, () => {
  const { status, answer } = check('test_shifted');
  const mean = answer['mean'] as number;
  expect(answer['verdict'], JSON.stringify(answer)).toBe('FAIL');
  expect(mean.toFixed(6), 'the shifted pair misses the expected mean').not.toBe(FLIP_TEST_MEAN.toFixed(6));
  const reason = String(answer['reason']);
  expect(reason, 'the reason names the expected mean').toContain('0.159691');
  expect(reason.includes(String(mean)) || reason.includes(mean.toFixed(6)), `the reason names the measured mean ${mean}: ${reason}`).toBe(true);
  expect(status, 'the check exits non-zero when it misses').not.toBe(0);
}, TIMEOUT);

it(`${AC[8]} planted flip_test_shifted on run cross: the lane runs the check before its first perceptual comparison, and with the check missing the perceptual result is BLOCKED flip_check`, () => {
  deepOracle();
  deepShow();
  flipImages();
  const room = fixtureName('cross-room');
  const w = crossWorld(
    [{ slug: 'cross-room', lanes: ['cross'], doc: studio('cross-room', 0.18), perceptual: { pooling: 'subject', subject: 'subject' }, comparisons: [], twins: [] }],
    { ours: rendererPlan('ours', '0'), there: rendererPlan('ours', '0 on the second machine', { [room]: { gain: 1.02 } }) },
  );
  const row = rowOf(runOn(w, 'cross', 'flip_test_shifted'), room);
  expect(row['verdict'], `${room}'s row: ${String(row['reason'])}`).toBe('BLOCKED');
  expect(String(row['reason'])).toMatch(/^flip_check/);
}, TIMEOUT);
