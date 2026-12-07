import { describe, expect, test } from 'vitest';
import { AC, BALL, INERTIA_SCALE, TIMEOUT, ask, bake, ballOnSlopeWorld, baseRecord, check, convert, inertiaWarnings, prebuild, show, unchangedFailures } from './helpers.ts';

prebuild(['shipped']);

const LINK = 'puck';
const PLAIN = 'plain_puck';

describe(`${AC[5]} urdf-import reports the warning for a converted file, and a world with no written inertia is unchanged`, () => {
  test(`${AC[5]} urdf-import on a file whose 5 g link writes ixx, iyy and izz of 0.001 over a cylinder of radius 20 mm returns ${INERTIA_SCALE} in its report's issues, naming the link's body`, () => {
    const c = convert('puck.urdf');
    if (typeof c === 'string') throw Error(c);
    const warnings = inertiaWarnings(c.report);
    expect(warnings.length, `the report's issues hold ${INERTIA_SCALE}: ${show(c.report).slice(0, 900)}`).toBeGreaterThan(0);
    const unnamed = warnings.filter((w) => !(w['body'] === LINK || (Array.isArray(w['ids']) && w['ids'].includes(LINK)) || String(w['path'] ?? '').split('/').includes(LINK)));
    expect(unnamed, `each ${INERTIA_SCALE} in the report names body ${LINK}`).toEqual([]);
  }, TIMEOUT);

  test(`${AC[5]} a world with no written inertia gives the same check issues and bake bytes as on the merge base, and its import reports no ${INERTIA_SCALE}`, () => {
    const record = baseRecord();
    if (typeof record === 'string') throw Error(record);
    const plain = convert('plain-puck.urdf');
    if (typeof plain === 'string') throw Error(plain);
    expect(inertiaWarnings(plain.report), `the import of ${PLAIN} reports no ${INERTIA_SCALE}`).toEqual([]);
    const ball = ballOnSlopeWorld();
    const run = ask([check(ball), bake(ball), check(plain.world), bake(plain.world)]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const [ballChecked, ballBaked, plainChecked, plainBaked] = [run.replies[0]!, run.replies[1]!, run.replies[2]!, run.replies[3]!];
    const failures = [...unchangedFailures(BALL, ballChecked, ballBaked, record), ...unchangedFailures(PLAIN, plainChecked, plainBaked, record)];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
