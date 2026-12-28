import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, isObject, movieWithTwoHugeEdits, movie320, show, useBinary, useTemp, workerJobs } from './helpers.ts';

const showBin = useBinary('deep-show');
const temp = useTemp('elst');

function answersAndStaysUp(mediaTime: bigint, op: 'probe' | 'decode'): void {
  const dir = temp();
  const crafted = join(dir, 'two-huge-edits.mp4');
  const bytes = movieWithTwoHugeEdits(mediaTime);
  expect(bytes.length, 'the crafted movie is under 1 KiB').toBeLessThan(1024);
  writeFileSync(crafted, bytes);
  const good = join(dir, 'good.mp4');
  movie320(good);
  const job = (path: string, out: string): Record<string, string> => (op === 'probe' ? { op, path } : { op, path, out: join(dir, out) });
  const run = workerJobs(showBin(), 'decode-worker', '{}', [job(crafted, 'crafted'), job(good, 'good')]);
  expect(run.stderr, `the worker's ${op} of the crafted movie overflows no sum (stderr: ${run.stderr.slice(-800)})`).not.toMatch(/attempt to (add|subtract|multiply) with overflow|panicked/);
  expect(run.replies.length, `the worker answers both jobs: ${show(run.replies)}`).toBe(2);
  const first = run.replies[0]!;
  const answered = isObject(first['asset']) || isObject(first['decoded']) || isObject(first['refused']);
  expect(answered, `the crafted movie's ${op} is answered with a probe or a refusal: ${show(first)}`).toBe(true);
  const second = run.replies[1]!;
  expect(isObject(second['asset']) || isObject(second['decoded']), `the worker stays up and answers the next job on a good movie: ${show(second)}`).toBe(true);
  expect(run.status, 'the worker exits 0 when its stdin closes').toBe(0);
}

describe(`${AC[1]} sums over numbers read from a movie file never overflow in the decode worker`, () => {
  it(`${AC[1]} a 421-byte movie whose version-1 edit list holds two edits of duration 0x7FFFFFFFFFFFFFFF is probed with no overflow, answered, and the worker probes a good movie next`, () => {
    answersAndStaysUp(0n, 'probe');
  }, TIMEOUT);

  it(`${AC[1]} the same two edits as empty edits (media time -1) are probed and decoded with no overflow, answered, and the worker answers the next job`, () => {
    answersAndStaysUp(-1n, 'probe');
    answersAndStaysUp(-1n, 'decode');
  }, TIMEOUT);
});
