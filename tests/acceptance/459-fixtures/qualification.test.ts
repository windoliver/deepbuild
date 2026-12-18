import { describe, expect, it } from 'vitest';
import { failsNaming, none } from '../458/suite/helpers.ts';
import { AC, FAITHFUL, TIMEOUT, allLightFixtures, arr, buildDeepShow, commitNumber, isObject, obj, readingFindings, releaseReport, rowOf, runLane, show, shippedFixture, toolOf, world, writeOracleSuite, type Stub, type World } from './helpers.ts';

const TOOL = 'outside-1';
const WHITE_ROOM = 'parity/oracle/white-room';
const FAILS_SPOT: Stub = { ...FAITHFUL(TOOL), spot: 'cone', spot_translation: 'unconverted' };
const REPRODUCES_ALL: Stub = { ...FAITHFUL(TOOL), spot: 'cone', spot_translation: 'converted' };

function qualificationWorld(stub: Stub): World {
  const w = world();
  writeOracleSuite(w, [...allLightFixtures(w, [TOOL]), shippedFixture(WHITE_ROOM)], [{ name: TOOL, kind: 'outside', stub }]);
  buildDeepShow();
  return w;
}

describe(`${AC[16]} a runner's comparisons count only once it has reproduced the three light fixtures`, () => {
  it(`${AC[16]} a stub that fails the spot fixture and matches ours on the white room has that comparison reported as a reading naming the spot fixture, and a planted lane that skips the light fixtures fails this check`, () => {
    const w = qualificationWorld(FAILS_SPOT);
    const record = runLane(w, 'oracle', commitNumber(40));
    expect(rowOf(record, 'parity/oracle/light-spot')['verdict'], 'the stub fails the spot fixture').toBe('FAIL');
    const comparisons = arr(toolOf(rowOf(record, WHITE_ROOM), TOOL)['comparisons'], 'the white room\'s comparisons');
    expect(comparisons.length, 'the white room compares against the stub').toBeGreaterThan(0);
    for (const c of comparisons) expect(isObject(c) && c['score'], `the stub matches ours on ${show(c)}`).toBe(0);
    none(readingFindings(record, WHITE_ROOM, 'light-spot'), 'the white room against a runner that failed the spot fixture');
    const entry = obj(arr(releaseReport(w, commitNumber(40))['fixtures'], 'the report\'s fixtures').find((f) => isObject(f) && f['fixture'] === WHITE_ROOM), 'the report\'s white room');
    expect(entry['verdict'], `the release report leaves the white room open (${show(entry)})`).not.toBe('PASS');

    const planted = runLane(qualificationWorld(FAILS_SPOT), 'oracle', commitNumber(41), 'scores_without_light_fixtures');
    failsNaming(readingFindings(planted, WHITE_ROOM, 'light-spot'), WHITE_ROOM, 'a lane that scores the white room without the light fixtures');
  }, TIMEOUT);

  it(`${AC[16]} the same stub with all three light fixtures reproduced compares the white room as before`, () => {
    const record = runLane(qualificationWorld(REPRODUCES_ALL), 'oracle', commitNumber(42));
    for (const light of ['light-point-sun', 'light-spot', 'light-rect']) expect(rowOf(record, `parity/oracle/${light}`)['verdict'], `the stub reproduces ${light}`).toBe('PASS');
    const row = rowOf(record, WHITE_ROOM);
    expect([row['verdict'], row['reading'] ?? false], `the white room compares (${show(row, 1500)})`).toEqual(['PASS', false]);
  }, TIMEOUT);
});
