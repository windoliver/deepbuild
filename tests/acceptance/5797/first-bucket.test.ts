import { describe, expect, it } from 'vitest';
import {
  ANCHOR_AT_ZERO, CRITERIA, LAST_FIRST_BUCKET_FRAME, TIMEOUT, firstBucket, misplacedAt, playFirstSecond, seekOneFrame, show,
  useDeepGpu, useTempDir, type Played,
} from './helpers.ts';

const gpu = useDeepGpu();
const tmp = useTempDir();
const SOUGHT = [1, LAST_FIRST_BUCKET_FRAME];
let played: Played | undefined;
const playedOnce = (): Played => (played ??= playFirstSecond(gpu(), tmp()));

describe(`${CRITERIA[2]} a world-space emitter on a linear logic write whose step 0 is away from 0 draws its first-bucket particles at step 0's value`, () => {
  it(`${CRITERIA[2]} played from frame 0, every frame while they live draws dust's first-bucket particles at walker's place at t = 0, step 0's value of the linear write z held`, () => {
    const { births, drawn, hashes } = playedOnce();
    expect(firstBucket(births).length, `dust births particles in its first bucket: ${show(births.slice(0, 4))}`).toBeGreaterThan(0);
    const misplaced = Array.from({ length: LAST_FIRST_BUCKET_FRAME }, (_, i) => i + 1)
      .map((n) => misplacedAt(n, hashes[n]!, births, drawn, 'played'))
      .filter((m): m is string => m !== null);
    expect(misplaced, `played: dust's first-bucket particles stand at ${show(ANCHOR_AT_ZERO)} at frames 1 to ${LAST_FIRST_BUCKET_FRAME}`).toEqual([]);
  }, TIMEOUT);

  it(`${CRITERIA[2]} seeked in a fresh process to frames ${SOUGHT.join(' and ')}, dust's first-bucket particles stand at walker's place at t = 0, step 0's value of the linear write z held`, () => {
    const { births, drawn } = playedOnce();
    const misplaced = SOUGHT
      .map((n) => misplacedAt(n, seekOneFrame(gpu(), tmp(), n), births, drawn, 'seeked'))
      .filter((m): m is string => m !== null);
    expect(misplaced, `seeked: dust's first-bucket particles stand at ${show(ANCHOR_AT_ZERO)} at frames ${SOUGHT.join(' and ')}`).toEqual([]);
  }, TIMEOUT);
});
