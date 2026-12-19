import { describe, expect, it } from 'vitest';
import { GAP_COURSE, PLANT, ROOMY_MB, TIMEOUT, courseInput, keep, lockedSide, logicBin, openStage, playsHere, playtest, prebuild, resultsByRun, runsThatDiffer, show, type Machine } from './stage.ts';
import { driveBin, type Obj } from '../184/helpers.ts';

prebuild(() => { logicBin(); driveBin('debug'); });

const ONE: Machine = { cores: 3, freeMb: ROOMY_MB };
const FOUR: Machine = { cores: 6, freeMb: ROOMY_MB };
const TWENTY: Machine = { cores: 22, freeMb: ROOMY_MB };
const FOUR_PERFORMANCE_CORES: Machine = { cores: 4, freeMb: ROOMY_MB };

let fixture: Promise<{ at: string; input: Obj }> | undefined;
const platformer = (): Promise<{ at: string; input: Obj }> => (fixture ??= (async () => {
  const at = keep({ course: GAP_COURSE });
  return { at, input: courseInput(at, await lockedSide(GAP_COURSE)) };
})());

const known = new Map<string, Promise<Map<string, string>>>();
function playedAt(m: Machine, atOnce: number): Promise<Map<string, string>> {
  const key = JSON.stringify(m);
  if (!known.has(key)) known.set(key, (async () => {
    const { at, input } = await platformer();
    const s = await openStage(m);
    await playsHere(s, at);
    const r = await playtest(s, input);
    expect(r.at_once, `the result names the count granted, ${atOnce}: ${show(r, 800)}`).toBe(atOnce);
    expect(s.most(), `${atOnce} runs played at once, never more`).toBe(atOnce);
    const runs = resultsByRun(r, s, at);
    expect(runs.size, 'twenty runs').toBe(20);
    return runs;
  })());
  return known.get(key)!;
}

describe('#5877 criterion 1: results do not depend on how many runs play at once', () => {
  it('twenty runs of the fixture platformer give the same tracks, outcomes, values and replay hashes at one, four and twenty at once', async () => {
    const one = await playedAt(ONE, 1);
    expect(runsThatDiffer(one, await playedAt(FOUR, 4))).toEqual([]);
    expect(runsThatDiffer(one, await playedAt(TWENTY, 20))).toEqual([]);
  }, TIMEOUT);

  it('a planted run that seeds from its replica index gives another track at twenty at once and fails, naming the run', async () => {
    const one = await playedAt(ONE, 1);
    const { at, input } = await platformer();
    const s = await openStage({ ...TWENTY, plant: PLANT.replicaIndexSeed });
    await playsHere(s, at);
    const differ = runsThatDiffer(one, resultsByRun(await playtest(s, input), s, at));
    expect(differ.length, 'the planted runs differ from one at once').toBeGreaterThan(0);
    expect(differ.every((d) => /^run \S.* \d+: /.test(d) && [...one.keys()].some((test) => d.startsWith(`run ${test}: `))), differ.join('\n')).toBe(true);
  }, TIMEOUT);
});

describe('#5877 criterion 5: four performance cores', () => {
  it('on a machine with four performance cores the lease grants two, and every result equals the twenty-at-once results by hash', async () => {
    const twenty = await playedAt(TWENTY, 20);
    expect(runsThatDiffer(twenty, await playedAt(FOUR_PERFORMANCE_CORES, 2))).toEqual([]);
  }, TIMEOUT);
});
