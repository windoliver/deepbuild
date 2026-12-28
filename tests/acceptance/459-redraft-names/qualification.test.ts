import { describe, expect, it } from 'vitest';
import { failsNaming, none } from '../458/suite/helpers.ts';
import {
  AC, LIGHT_FIXTURES, SPOT, TIMEOUT, WHITE_ROOM, arr, buildDeepShow, commitId, entryOf, forTool, obj, oracleWorld, releaseReport,
  rowOf, runLane, shippedFixture, shippedSuite, show, toolSide, type Behavior, type JsonObject, type OracleWorld,
} from './helpers.ts';

const TOOL = 'outside-1';
const FAILS_THE_SPOT: Behavior = { spot: 'sphere_flux_as_cone_flux' };

function lightsAndWhiteRoom(behavior: Behavior): OracleWorld {
  const shipped = shippedSuite();
  const fixtures = [...LIGHT_FIXTURES, WHITE_ROOM].map((name) => forTool(shippedFixture(shipped, name), TOOL));
  buildDeepShow();
  return oracleWorld(shipped, fixtures, { [TOOL]: { kind: 'outside', behavior } });
}

const comparisonsOf = (record: JsonObject): JsonObject[] =>
  arr(toolSide(rowOf(record, WHITE_ROOM), TOOL)['comparisons'], `${WHITE_ROOM}'s ${TOOL} comparisons`).map((c) => obj(c, 'a comparison'));

function openWhileUnqualified(record: JsonObject): string[] {
  const row = rowOf(record, WHITE_ROOM);
  const reason = String(row['reason'] ?? '');
  const failures: string[] = [];
  if (row['verdict'] === 'PASS') failures.push(`${WHITE_ROOM} reads PASS against a tool that failed ${SPOT}`);
  if (row['verdict'] !== 'INCONCLUSIVE' || row['reading'] !== true) failures.push(`${WHITE_ROOM} isn't an INCONCLUSIVE reading: ${show(row, 1500)}`);
  if (!reason.startsWith('reading') || !reason.includes(SPOT)) failures.push(`${WHITE_ROOM}'s reason doesn't begin reading and name ${SPOT}: ${reason}`);
  for (const c of comparisonsOf(record)) if (c['verdict'] === 'PASS') failures.push(`${WHITE_ROOM}'s comparison ${String(c['name'])} reads PASS`);
  return failures;
}

describe(`${AC[16]} a runner's comparisons count only once it has reproduced the three light fixtures`, () => {
  it(`${AC[16]} a stub that fails the spot fixture and matches ours on the white room has that comparison reported as a reading naming the spot fixture, the report keeps it open, and the same stub with all three light fixtures reproduced compares as before`, () => {
    const failing = lightsAndWhiteRoom(FAILS_THE_SPOT);
    const unqualified = runLane(failing, 'oracle', { commit: commitId(1) });
    expect(rowOf(unqualified, SPOT)['verdict'], show(rowOf(unqualified, SPOT), 2000)).toBe('FAIL');
    none(openWhileUnqualified(unqualified), 'the white room against a tool that failed the spot fixture');
    const before = comparisonsOf(unqualified);
    expect(before.length, `${WHITE_ROOM} has comparisons`).toBeGreaterThan(0);
    for (const c of before) expect(c['score'], `ours matches the stub on ${String(c['name'])}`).toBe(0);
    const entry = entryOf(releaseReport(failing, { commit: commitId(1) }), WHITE_ROOM);
    expect(entry['verdict'], `the release report keeps ${WHITE_ROOM} open: ${show(entry, 1500)}`).not.toBe('PASS');

    const reproduced = lightsAndWhiteRoom({});
    const qualified = runLane(reproduced, 'oracle', { commit: commitId(1) });
    for (const name of LIGHT_FIXTURES) expect(rowOf(qualified, name)['verdict'], show(rowOf(qualified, name), 2000)).toBe('PASS');
    const row = rowOf(qualified, WHITE_ROOM);
    expect({ verdict: row['verdict'], reading: row['reading'] === true }, show(row, 2000)).toEqual({ verdict: 'PASS', reading: false });
    const after = comparisonsOf(qualified);
    expect(after.map((c) => [c['name'], c['pass'], c['item'] ?? null, c['score']])).toEqual(before.map((c) => [c['name'], c['pass'], c['item'] ?? null, c['score']]));
    for (const c of after) expect(c['verdict'], show(c)).toBe('PASS');
  }, TIMEOUT);

  it(`${AC[16]} a planted lane that scores the white room without the light fixtures passes it, and this test's check fails it, naming the white room`, () => {
    const world = lightsAndWhiteRoom(FAILS_THE_SPOT);
    const planted = runLane(world, 'oracle', { commit: commitId(2), planted: 'scores_without_light_fixtures' });
    failsNaming(openWhileUnqualified(planted), WHITE_ROOM, 'the white room under scores_without_light_fixtures');
  }, TIMEOUT);
});
