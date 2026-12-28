import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCommandCheck } from '../../../packages/checks-command/src/index.ts';
import { BOUND_MS, DEADLINE_MS, FOUR, aliveAt, check, fourProcessProject, membersBefore, noReadingEntry, openWorld, planted, stopByPid, stopProblems, stubReader, timed, titlePrefix, withStubReader, type World } from './helpers.ts';

const ID = titlePrefix(3);
let world: World;
beforeAll(async () => { world = await openWorld(); });
afterAll(async () => { await world?.close(); });

describe(`${ID} a stack reader that never returns doesn't hold the stop past the ${BOUND_MS} ms bound`, () => {
  it(`${ID} every process of a four-process run is gone by the deadline plus ${BOUND_MS} ms, and its reading is no_reading naming the bound`, async () => {
    const stub = stubReader();
    const { host, marks } = timed(world.host);
    const r = await withStubReader(stub.path, async () => {
      const running = runCommandCheck(check(host, fourProcessProject(), FOUR));
      const pids = await membersBefore(marks, DEADLINE_MS - 1_000);
      const left = await aliveAt(marks, DEADLINE_MS + BOUND_MS, pids);
      expect(stopProblems(marks, DEADLINE_MS, pids, left)).toEqual([]);
      stopByPid(stub.pids());
      return running;
    });
    expect(r.outcome).toBe('overran');
    const entry = noReadingEntry(r);
    expect(entry, `a no_reading among ${JSON.stringify(r.evidence)}`).toBeDefined();
    expect(entry).toMatch(/1\.5 ?s|1500 ?ms/);
  }, 180_000);

  it(`${ID} a planted host that waits for its reader fails the same judge, naming the process left alive`, async () => {
    const stub = stubReader();
    const { host, marks } = timed(world.host);
    const r = await withStubReader(stub.path, async () => {
      const running = runCommandCheck(check(host, fourProcessProject(), FOUR, planted('waits-for-reader')));
      const pids = await membersBefore(marks, DEADLINE_MS - 1_000);
      const left = await aliveAt(marks, DEADLINE_MS + BOUND_MS, pids);
      const found = stopProblems(marks, DEADLINE_MS, pids, left);
      stopByPid([...stub.pids(), ...left]);
      expect(found.length, 'the judge must fail the planted host').toBeGreaterThan(0);
      expect(found[0]).toMatch(new RegExp(`process (${pids.join('|')}) `));
      return running;
    });
    expect(r.run).toMatch(/^run:/);
  }, 180_000);
});
