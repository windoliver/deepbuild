import { describe, expect, it } from 'vitest';
import {
  AC, BLOCK_A, BLOCK_B, RATE, CRATE_A, CRATE_B, CUBE, DEPTH, FLOOR, MM, THREE_SECONDS, TIMEOUT, UP, WAKE, WAKE_STEP, ZONE, auditOf, brief, compoundBlock,
  controlFailures, cubeInFloor, cubeInZone, groupedPair, hingedPair, inactiveCube, movedFailures, overlapFailures, overlaps, passFailures,
  patchOf, pathOf, posOf, prebuild, show, splitBlock, world, cube, floor, type JsonObject,
} from './helpers.ts';

prebuild(['shipped']);
const ID = AC[3];

function passesWhereTwinFails(passing: JsonObject, twin: JsonObject, pair: readonly [string, string], what: string): string[] {
  const a = auditOf(passing, THREE_SECONDS);
  return [...passFailures(a, what), ...controlFailures(auditOf(twin, THREE_SECONDS), pair, what)];
}

describe(`${ID} pairs the reading doesn't count pass, and an inactive body is read when it is activated`, () => {
  it(`${ID} a compound body whose two shape uses overlap passes with no penetration failure at step 0`, () => {
    const failures = passesWhereTwinFails(compoundBlock(), splitBlock(), [BLOCK_A, BLOCK_B], 'the compound block');
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} a hinge's two bodies overlapping at the hinge with collide_connected off pass with no penetration failure at step 0`, () => {
    const failures = passesWhereTwinFails(hingedPair(false), hingedPair(true), [CRATE_A, CRATE_B], 'the hinged pair');
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} a body resting inside a sensor passes with no penetration failure at step 0`, () => {
    const failures = passesWhereTwinFails(cubeInZone(true), cubeInZone(false), [CUBE, ZONE], 'the cube inside the sensor');
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} two bodies whose collision groups don't collide pass with no penetration failure at step 0`, () => {
    const failures = passesWhereTwinFails(groupedPair(true), groupedPair(false), [CRATE_A, CRATE_B], 'the pair in groups that don\'t collide');
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} a 1 m cube resting on the floor as the solver holds it, under 1 mm deep, passes with no penetration failure at step 0`, () => {
    const dropped = world({ bodies: { [CUBE]: cube([0, 0.5, 0]), [FLOOR]: floor() } });
    const path = pathOf(dropped, CUBE, 2 * RATE);
    const rest = path[path.length - 1]!;
    const held = world({ bodies: { [CUBE]: cube([rest[0], rest[1], rest[2]]), [FLOOR]: floor() } });
    expect(0.5 - posOf(held, CUBE)[1] < MM, `the fixture: the solver holds the cube ${show((0.5 - rest[1]) * 1000)} mm deep, under 1 mm`).toBe(true);
    const failures = passesWhereTwinFails(held, cubeInFloor(), [CUBE, FLOOR], 'the cube resting as the solver holds it');
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} a cube written 0.2 m into the floor and declared inactive passes until its activate, and fails at that step, naming it`, () => {
    const w = inactiveCube();
    const failures = passFailures(auditOf(w, THREE_SECONDS), 'the inactive cube, never activated');
    const a = auditOf(w, THREE_SECONDS, [WAKE]);
    const early = overlaps(a).filter((f) => typeof f['step'] === 'number' && f['step'] < WAKE_STEP);
    if (early.length) failures.push(`the inactive cube: a penetration failure before its activate at step ${WAKE_STEP}: ${show(brief(early))}`);
    if (a.verdict !== 'FAIL') failures.push(`the activated cube: the audit's verdict is ${a.verdict}, not FAIL`);
    const f = overlaps(a).find((x) => x['step'] === WAKE_STEP || x['step'] === WAKE_STEP + 1);
    failures.push(...overlapFailures(f ?? overlaps(a)[0], [CUBE, FLOOR], DEPTH, [WAKE_STEP, WAKE_STEP + 1], 'the activated cube'));
    const ops = patchOf(f);
    if (typeof ops === 'string') failures.push(`the activated cube: ${ops}`);
    else failures.push(...movedFailures(w, ops, CUBE, [UP[0] * DEPTH, UP[1] * DEPTH, UP[2] * DEPTH], 'the activated cube\'s patch'));
    expect(failures, `${failures.join('\n')}\nall failures: ${show(brief(a.failures))}`).toEqual([]);
  }, TIMEOUT);
});
