import { it } from 'vitest';
import {
  AC, OUR_AGX, TIMEOUT, TOOL, WHITE_ROOM, buildDeepShow, failsNaming, isObject, lightFixtures, none, oracleWorld, oursPlan, room, runOracle,
  setPlan, sha, toolPlan, type JsonObject,
} from './helpers.ts';

const THEIR_AGX = sha('their agx under the same name');

function agxByNameRun(planted?: string): JsonObject {
  const w = oracleWorld(
    [...lightFixtures(), room([{ name: 'display', pass: 'display', max: 0.05 }, { name: 'final', pass: 'final', max: 0.05 }], 1)],
    { [TOOL]: toolPlan('1.0', '1.0', { fixtures: { [WHITE_ROOM]: { view_transform: { name: 'agx', digest: THEIR_AGX }, add: { display: -0.5 }, scale: { scene_linear: 100 } } } }) },
  );
  setPlan(w, 'ours', oursPlan({ [WHITE_ROOM]: { scale: { scene_linear: 100 } } }));
  buildDeepShow();
  return runOracle(w, planted);
}

function displayComparedOrFinalNot(record: JsonObject): string[] {
  const rows = Array.isArray(record['rows']) ? record['rows'] : [];
  const row = rows.find((r) => isObject(r) && r['fixture'] === WHITE_ROOM) as JsonObject | undefined;
  const tool = ((row?.['oracle'] as JsonObject | undefined)?.['tools'] as JsonObject | undefined)?.[TOOL] as JsonObject | undefined;
  const comparisons = Array.isArray(tool?.['comparisons']) ? tool['comparisons'] : [];
  const named = (name: string) => comparisons.find((c) => isObject(c) && c['name'] === name) as JsonObject | undefined;
  const display = named('display');
  const final = named('final');
  const failures: string[] = [];
  const reason = String(display?.['reason'] ?? '');
  if (display?.['verdict'] !== 'BLOCKED' || !reason.startsWith('view_transform') || !reason.includes(OUR_AGX) || !reason.includes(THEIR_AGX)) {
    failures.push(`${WHITE_ROOM}: the display comparison reads ${JSON.stringify(display ?? null)}, not BLOCKED view_transform naming both digests`);
  }
  if (final?.['verdict'] !== 'PASS' || final?.['score'] !== 0) {
    failures.push(`${WHITE_ROOM}: the final comparison through our tone map reads ${JSON.stringify(final ?? null)}, not PASS at score 0`);
  }
  return failures;
}

it(`${AC[17]} a stub whose view transform is named agx with another digest has its display comparison BLOCKED naming both digests, while its scene-linear frame through our tone map compares`, () => {
  none(displayComparedOrFinalNot(agxByNameRun()), 'view transforms known by digest');
}, TIMEOUT);

it(`${AC[17]} planted transforms_by_name: a lane that matches transforms by name compares the display frames and fails, naming the fixture`, () => {
  failsNaming(displayComparedOrFinalNot(agxByNameRun('transforms_by_name')), WHITE_ROOM, 'the planted lane');
}, TIMEOUT);
