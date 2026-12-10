import { describe, expect, it } from 'vitest';
import { DOC, RUNS, SEED, SPAN_STEPS, TIMEOUT, accessInput, criterion, failsNaming, hubOnce, noneWith, runAccess, shown } from './helpers.ts';
import { FLASH_ITEM, FLASH_STEPS, HIT_STEPS, SHAKE, fixture } from './fixtures.ts';

const CRITERION = 'With reduced motion on, a fixture whose logic plays a 0.5° shake at 2 Hz and a full-view white flash on each hit gives, over 5 seeded runs, a camera pose equal within 1e-6 to the same runs without the shake and no flash counted; a twin whose flash ignores reduced motion flashes 4 times in one second and fails access.motion, naming the flash item and the step';
const AC = criterion(6, CRITERION);
const hub = hubOnce();

describe(`${AC} reduced motion stills the shake and the flash`, () => {
  it(`${AC} with reduced motion on, the 0.5° 2 Hz shake and the white flash on each hit add nothing over 5 seeded runs, and access.motion counts no flash`, async () => {
    expect(SHAKE, 'the shake is 0.5° at 2 Hz').toEqual({ by: 0.5, hz: 2 });
    const r = await runAccess(await hub(), accessInput(fixture(DOC.motion, { motion: { flashIgnoresMotion: false } }).at));
    expect(r.testsRun, `access.game counts its ${RUNS} seeded runs of seed ${SEED} over ${SPAN_STEPS} steps: ${shown(r)}`).toBeGreaterThanOrEqual(RUNS);
    noneWith(r, 'access.motion', 'the fixture whose shake and flash respect reduced motion');
    expect(r.outcome, `the fixture passes: ${shown(r)}`).toBe('passed');
  }, TIMEOUT);

  it(`${AC} a twin whose flash ignores reduced motion flashes 4 times in one second and fails access.motion, naming the flash item and the step`, async () => {
    expect(HIT_STEPS.length, 'four hits').toBe(4);
    expect(HIT_STEPS[HIT_STEPS.length - 1]! + FLASH_STEPS - HIT_STEPS[0]!, 'the four flashes fall within one second of 60 steps').toBeLessThanOrEqual(60);
    const r = await runAccess(await hub(), accessInput(fixture(DOC.flashIgnores, { motion: { flashIgnoresMotion: true } }).at));
    failsNaming(r, 'access.motion', [new RegExp(`\\b${FLASH_ITEM}\\b`), new RegExp(`\\bstep (${HIT_STEPS.map((s) => Array.from({ length: FLASH_STEPS }, (_, k) => s + k).join('|')).join('|')})\\b`)], 'the twin whose flash ignores reduced motion');
  }, TIMEOUT);
});
