import { expect, it } from 'vitest';
import {
  AC, GUARDS, TIMEOUT, crossWorld, deepOracle, deepShow, fixtureName, flipImages, obj, perceptualOf, rendererPlan, rowOf, runOn, sha256, studio,
  type FixtureSpec, type JsonObject, type Look,
} from './helpers.ts';

const ROOM = fixtureName('cross-room');
const ROOM_EVALUATED = fixtureName('cross-room-evaluated');
const HERE_EVALUATED = '{"instances":[[0,0,0],[1,0,0]],"poses":[[0,0.5,0]]}\n';
const THERE_EVALUATED = '{"instances":[[0,0,0],[1,0,1]],"poses":[[0,0.5,0]]}\n';
const SUBJECT_IN_SHADOW: Look = { shadow: 1, evaluated: HERE_EVALUATED };
const SECOND_MACHINE: Look = { ...SUBJECT_IN_SHADOW, gain: 1.02 };

const crossRoom = (slug: string, wall: number): FixtureSpec => ({ slug, lanes: ['cross'], doc: studio(slug, wall), perceptual: { pooling: 'subject', subject: 'subject' }, comparisons: [], twins: [] });

function crossRun(there: Record<string, Look>, specs: FixtureSpec[]): JsonObject {
  deepOracle();
  deepShow();
  flipImages();
  const w = crossWorld(specs, {
    ours: rendererPlan('ours', '0', Object.fromEntries(specs.map((s) => [fixtureName(s.slug), SUBJECT_IN_SHADOW]))),
    there: rendererPlan('ours', '0 on the second machine', there),
  });
  return runOn(w, 'cross');
}

it(`${AC[6]} in the cross lane a second machine's pixels report FLIP and its guards as readings and the fixture reads INCONCLUSIVE, never PASS, while its evaluated data compares exactly and one byte apart fails it`, () => {
  const record = crossRun(
    { [ROOM]: SECOND_MACHINE, [ROOM_EVALUATED]: { ...SECOND_MACHINE, evaluated: THERE_EVALUATED } },
    [crossRoom('cross-room', 0.18), crossRoom('cross-room-evaluated', 0.2)],
  );

  const row = rowOf(record, ROOM);
  expect({ verdict: row['verdict'], reading: row['reading'] }, `${ROOM}'s row: ${String(row['reason'])}`).toEqual({ verdict: 'INCONCLUSIVE', reading: true });
  expect(String(row['reason'])).toMatch(/^reading: pixel numbers from a second machine/);
  const oracle = obj(row['oracle'], `${ROOM}'s oracle`);
  const perceptual = perceptualOf(oracle, ROOM);
  expect(perceptual['reading'], 'the pixel numbers are a reading').toBe(true);
  for (const number of ['flip', 'gmsd', 'delta_e']) expect(typeof perceptual[number], `${number} is reported`).toBe('number');
  expect(perceptual['flip'] as number, 'FLIP sits under the loose ceiling').toBeLessThanOrEqual(0.95);
  const guards = (Array.isArray(perceptual['guards']) ? perceptual['guards'] : []).map((g) => String(obj(g, 'a guard')['name']));
  expect(guards, 'every guard is reported').toEqual(expect.arrayContaining(GUARDS));
  expect(oracle['evaluated'], 'equal evaluated bytes compare equal').toEqual({ verdict: 'PASS', here: sha256(HERE_EVALUATED), there: sha256(HERE_EVALUATED) });

  const differs = rowOf(record, ROOM_EVALUATED);
  expect(differs['verdict'], `${ROOM_EVALUATED}'s row: ${String(differs['reason'])}`).toBe('FAIL');
  expect(String(differs['reason'])).toMatch(/^evaluated_differs/);
  expect(obj(differs['oracle'], `${ROOM_EVALUATED}'s oracle`)['evaluated'], 'one byte apart fails').toEqual({ verdict: 'FAIL', here: sha256(HERE_EVALUATED), there: sha256(THERE_EVALUATED) });
}, TIMEOUT);

it(`${AC[6]} planted second-machine run with the shadow pass removed: its subject drawn lit where ours lies in shadow goes past the 0.95 ceiling and the fixture FAILs, naming it`, () => {
  const record = crossRun({ [ROOM]: { ...SECOND_MACHINE, drops_shadow: true } }, [crossRoom('cross-room', 0.18)]);
  const row = rowOf(record, ROOM);
  expect(row['verdict'], `${ROOM}'s row: ${String(row['reason'])}`).toBe('FAIL');
  expect(String(row['reason'])).toMatch(new RegExp(`^past_ceiling: ${ROOM.replace(/[.]/g, '\\.')}`));
  expect(row['reading'], 'a frame past the ceiling is no reading').not.toBe(true);
  const perceptual = perceptualOf(obj(row['oracle'], `${ROOM}'s oracle`), ROOM);
  expect(perceptual['ceiling'], 'a studio fixture\'s ceiling').toBe(0.95);
  expect(perceptual['flip'] as number, 'pooled FLIP over the subject').toBeGreaterThan(0.95);
}, TIMEOUT);
