import { describe, expect, test } from 'vitest';
import {
  AC, KEEPS_ROTATION, RATE, STEPS, TIMEOUT, ask, checkpointBefore, followRead, named, prebuild, restoreCall, seekFailures,
  shownHeadings, turnAt, turnBake,
} from './helpers.ts';

prebuild(['release']);

const SEEK_TO = 3 * RATE;

describe(`${AC[1]} a kinematic disc whose follow names an item's at turns by that item's rotation channel`, () => {
  test(`${AC[1]} the disc's rotation equals the channel's at every step within 1e-5, its heading is 90.00° within 0.01° at 6 s after 450° in all, and a seek to 3 s from a checkpoint equals playing by step hash`, () => {
    const baked = ask([turnBake(false, { checkpoints: true })]);
    expect(baked.problem, `${baked.what} answers`).toBe('');
    const read = followRead(baked.replies[0]!, turnAt, 'the turning disc');
    if (read.headings.length) console.log(`the turning disc's heading beside its channel: ${shownHeadings(read, turnAt)}; ${read.total?.toFixed(4)}° in all`);
    const failures = [...read.failures];
    const cp = checkpointBefore(baked.replies[0]!, SEEK_TO);
    if (typeof cp === 'string') failures.push(cp);
    else {
      const from = cp['step'] as number;
      const sought = ask([restoreCall(cp, SEEK_TO - from)]);
      expect(sought.problem, `${sought.what} answers`).toBe('');
      failures.push(...seekFailures(baked.replies[0]!, sought.replies[0]!, from, SEEK_TO, `the seek to 3 s from the checkpoint at step ${from}`));
      console.log(`the seek to 3 s restored the checkpoint at step ${from} and stepped ${SEEK_TO - from} steps`);
    }
    expect(failures, `the turning disc over ${STEPS} steps:\n  ${failures.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  test(`${AC[1]} a planted wrapper that keeps the rotation as written leaves the heading at 0° and fails, naming the disc and the first step`, () => {
    const run = ask([turnBake(false)], KEEPS_ROTATION);
    expect(run.problem, `${run.what} answers`).toBe('');
    const read = followRead(run.replies[0]!, turnAt, `the turning disc under ${KEEPS_ROTATION}`);
    if (read.headings.length) console.log(`under ${KEEPS_ROTATION}: ${shownHeadings(read, turnAt)}`);
    expect(read.headings.length, `the planted bake gives the disc's states: ${read.failures.join('; ')}`).toBe(STEPS + 1);
    expect(Math.max(...read.headings.map(Math.abs)), `under ${KEEPS_ROTATION} the disc's heading stays at 0°`).toBeLessThanOrEqual(0.01);
    named(read.failures, ['disc', 'step 1 is the first step'], `${KEEPS_ROTATION}, judged on the turning disc`);
  }, TIMEOUT);
});
