import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCommandCheck } from '../../../packages/checks-command/src/index.ts';
import { BOUND_MS, DEADLINE_MS, LOOP_TEST, VITEST, check, loopProject, namesFileOrTimer, openWorld, planted, readingProblems, readingText, timed, titlePrefix, type World } from './helpers.ts';

const ID = titlePrefix(1);
let world: World;
beforeAll(async () => { world = await openWorld(); });
afterAll(async () => { await world?.close(); });

describe(`${ID} a test that awaits a timer forever is read at its 5 s deadline before its stop`, () => {
  it(`${ID} ends overran no later than the deadline plus 1.5 s, and its evidence holds a reading naming ${LOOP_TEST} in a frame or a live timer`, async () => {
    const { host, marks } = timed(world.host);
    const r = await runCommandCheck(check(host, loopProject(), VITEST));
    expect(r.outcome, r.output.stderr.slice(0, 1200)).toBe('overran');
    expect(r.exit?.cause).toBe('deadline');
    expect(marks.waited! - marks.started!.at, 'from the start to the end of the run, in ms').toBeLessThanOrEqual(DEADLINE_MS + BOUND_MS);
    expect(readingProblems(r), 'the run keeps a reading by its hash').toEqual([]);
    expect(namesFileOrTimer(readingText(r)), `the reading names ${LOOP_TEST} or a timer: ${readingText(r).slice(0, 600)}`).toBe(true);
  }, 180_000);

  it(`${ID} a planted host that stops the run before it reads keeps no reading, and the judge that passes the real host fails it naming the run`, async () => {
    const [real, wrong] = await Promise.all([
      runCommandCheck(check(world.host, loopProject(), VITEST)),
      runCommandCheck(check(world.host, loopProject(), VITEST, planted('stops-before-reading'))),
    ]);
    if (readingProblems(real).length) throw Error(`BLOCKED: the real host keeps no reading either, so the planted twin proves nothing: ${readingProblems(real).join('; ')}`);
    expect(wrong.outcome).toBe('overran');
    const found = readingProblems(wrong);
    expect(found.length, 'the judge must fail the planted host').toBeGreaterThan(0);
    expect(found[0]).toContain(wrong.run);
  }, 180_000);
});
