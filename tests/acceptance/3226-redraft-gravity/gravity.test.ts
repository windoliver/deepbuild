import { describe, expect, it } from 'vitest';
import { FLOATING, PLANTED_MINUS_Y, ROOM_ITEMS, TIMEOUT, UNBALANCED, audited, issueKeys, issuesByItemFailures, none, roomYUp, roomZUp, sceneCheck, some, useBuild, useFolders } from './helpers.ts';

const ID = '#3226.b3c9f6ea';
const bin = useBuild();
const folder = useFolders();

describe(`${ID} gravity along −Z and along −Y`, () => {
  it(`${ID} a scene modeled with gravity along −Z and its twin along −Y give the same issues item for item, and the planted audit that reads −Y fails naming the first item`, () => {
    const yUp = audited(bin(), folder(), { doc: roomYUp(), check: sceneCheck([0, -1, 0]) }, 'the room along −Y');
    expect([...issueKeys(yUp)].sort(), 'the room along −Y raises the floating cup and the unbalanced vase').toEqual([`${FLOATING} [cup]`, `${UNBALANCED} [table, vase]`]);
    const zUp = audited(bin(), folder(), { doc: roomZUp(), check: sceneCheck([0, 0, -1]) }, 'the room along −Z');
    none(issuesByItemFailures(yUp, zUp, ROOM_ITEMS, 'gravity along −Z'), 'the −Z twin raises the same issues, item for item');
    const planted = audited(bin(), folder(), { doc: roomZUp(), check: sceneCheck([0, 0, -1]), planted: PLANTED_MINUS_Y }, 'the room along −Z under the planted audit');
    const failures = issuesByItemFailures(yUp, planted, ROOM_ITEMS, `${PLANTED_MINUS_Y} on gravity along −Z`);
    some(failures, 'the planted audit that reads −Y fails this test');
    expect(failures[0]!.startsWith('rug:'), `the planted audit's first failure names the first item, rug: ${failures[0]}`).toBe(true);
  }, TIMEOUT);
});
