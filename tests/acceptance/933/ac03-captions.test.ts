import { describe, expect, it } from 'vitest';
import { DOC, RUNS, TIMEOUT, accessInput, criterion, failsNaming, hubOnce, noneWith, runAccess, shown } from './helpers.ts';
import { ALARM_STEPS, CAPTIONS, fixture } from './fixtures.ts';

const CRITERION = 'A fixture whose brief marks `alarm` and `steps_behind` as meaningful, with a caption profile minimum of 1 s, passes access.caption over 5 seeded runs; a twin whose alarm plays its sound with no caption fails, naming the first alarm occurrence, its run and its step; and a twin whose alarm caption shows for 0.5 s fails, naming the same';
const AC = criterion(3, CRITERION);
const MEANINGFUL = ['alarm', 'steps_behind'];
const FIRST = ALARM_STEPS[0]!;
const hub = hubOnce();
const names = [/\balarm\b/, /\brun 0\b/, new RegExp(`\\bstep ${FIRST}\\b`)];

describe(`${AC} meaningful sounds show their captions`, () => {
  it(`${AC} with captions of 1.5 s against a profile minimum of 1 s, the fixture passes access.caption over 5 seeded runs`, async () => {
    expect(CAPTIONS['min_dur'], 'the caption profile minimum is 1 s').toBe(1);
    const r = await runAccess(await hub(), accessInput(fixture(DOC.caption, { sounds: true }).at, { meaningful: MEANINGFUL }));
    expect(r.testsRun, `access.game counts its ${RUNS} seeded runs: ${shown(r)}`).toBeGreaterThanOrEqual(RUNS);
    noneWith(r, 'access.caption', 'the captioned fixture');
    expect(r.outcome, `the captioned fixture passes: ${shown(r)}`).toBe('passed');
  }, TIMEOUT);

  it(`${AC} a twin whose alarm plays its sound with no caption fails access.caption, naming the alarm at run 0, step ${FIRST}`, async () => {
    const r = await runAccess(await hub(), accessInput(fixture(DOC.noCaption, { sounds: true, caption: { alarm: null, steps_behind: 1.5 } }).at, { meaningful: MEANINGFUL }));
    failsNaming(r, 'access.caption', names, 'the twin whose alarm has no caption');
  }, TIMEOUT);

  it(`${AC} a twin whose alarm caption shows for 0.5 s fails access.caption, naming the alarm at run 0, step ${FIRST}`, async () => {
    const r = await runAccess(await hub(), accessInput(fixture(DOC.shortCaption, { sounds: true, caption: { alarm: 0.5, steps_behind: 1.5 } }).at, { meaningful: MEANINGFUL }));
    failsNaming(r, 'access.caption', names, 'the twin whose alarm caption shows for 0.5 s');
  }, TIMEOUT);
});
