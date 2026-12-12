import { describe, expect, it } from 'vitest';
import { DOC, RESULT_BYTES, TIMEOUT, binOf, none, physics, prebuildPhysics, useBuilds, useTemp } from '../213/helpers.ts';
import { bytesOf, firstDifferingByte, hitCount, querySyncCall, resultsFrom, resultsIn, runLogic, syncAndCastParams } from '../3979/helpers.ts';
import { CRITERION, ITEMS, QUERIES, levelRays, levelScene, levelWorld, syncAndCastAll, syncAndCastAllWrites } from './helpers.ts';

const ID = CRITERION;
useBuilds(['show']);
prebuildPhysics();
const temp = useTemp();

const ASK = 5;
const STATE = 2 * ASK;
const STEPS = ASK + 3;

const rayOfByte = (at: number): string => (at < 0 ? 'none' : `ray ${Math.floor(at / RESULT_BYTES)}, byte ${at % RESULT_BYTES}`);

describe(`${ID} physics.query_sync@1's answers to the two items' 500 rays on the 2,000-shape level keep physics.cast@1's hits byte for byte`, () => {
  it(`${ID} two concurrent items on 2 threads asking the level's 500 horizontal rays synchronously in step ${ASK} hold the bytes physics.cast@1 answers the same rays of step ${ASK} with, and deep-physics' query_sync of the level as world step ${STATE} left it`, () => {
    const bin = binOf('show');
    const evidence = temp();
    const requests = levelRays();
    const program = syncAndCastAll(requests, ASK);
    const params = syncAndCastParams(QUERIES, QUERIES, { writes: syncAndCastAllWrites(QUERIES), budget: { fuel: 4_000_000 } });
    const scene = levelScene(evidence, Object.fromEntries(ITEMS.map((id) => [id, { program, params }])));
    const what = 'the two level askers';
    const { reply, steps } = runLogic(bin, evidence, DOC(51), scene, STEPS, what, { threads: 2, itemOrder: 'concurrent' });
    expect(reply['traps'] ?? [], `${what}: neither item traps`).toEqual([]);

    const [answered] = physics([querySyncCall(levelWorld(), STATE, requests)]);
    const direct = resultsFrom(answered, QUERIES, `deep-physics' query_sync of the level at world step ${STATE}`);

    const fails: string[] = [];
    for (const id of ITEMS) {
      const before = bytesOf(steps[ASK - 1]!, `${id}.sync`, what);
      const sync = bytesOf(steps[ASK]!, `${id}.sync`, what);
      const cast = bytesOf(steps[ASK + 1]!, `${id}.cast`, what);
      if (before.some((x) => x !== 0)) fails.push(`${id}: step ${ASK - 1} already holds synchronous results, before any query was asked`);
      const results = resultsIn(cast);
      results.forEach((r, i) => { if (hitCount(r) < 1) fails.push(`${id}: physics.cast@1's ray ${i} holds no hit inside four walls`); });
      const many = results.filter((r) => hitCount(r) > 1).length;
      if (many === 0) fails.push(`${id}: no ray of physics.cast@1's answers holds more than one hit, so its hits past the nearest are never compared`);
      const atCast = firstDifferingByte(sync, cast);
      if (atCast >= 0) fails.push(`${id}: step ${ASK}'s synchronous results differ from physics.cast@1's answers to the same rays of step ${ASK} first at ${rayOfByte(atCast)}`);
      const atDirect = firstDifferingByte(sync, direct);
      if (atDirect >= 0) fails.push(`${id}: step ${ASK}'s synchronous results differ from deep-physics' query_sync of the level at world step ${STATE} first at ${rayOfByte(atDirect)}`);
    }
    none(fails, 'the two items\' synchronous results against physics.cast@1\'s');
  }, TIMEOUT);
});
