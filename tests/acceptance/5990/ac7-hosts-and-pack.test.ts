import { describe, expect, it } from 'vitest';
import { WEB_RUNNER, bakeCall, bakeOf, cps, inChrome, obj, onHost, refusedOf, show, str, webPlanCall, type Bake, type JsonObject } from '../190/helpers.ts';
import { bytesOf, interfaceRuns } from '../416/interfaces/helpers.ts';
import { AC, PLANTS, QUERY, RACE_IMPORT, RACE_LIB, SEVEN } from './fixtures.ts';
import { TIMEOUT, benchPiece, logicBin, none, prebuild, racelib } from './helpers.ts';

prebuild(() => { logicBin(); });

const STEPS = 120;
const EIGHT = [...SEVEN(0.5), { at: [-1.5, 8] as [number, number], yaw: 0, skill: 0.5, lineError: 0.5 }];
const eightPiece = (): JsonObject => { const l = racelib(); return benchPiece(RACE_IMPORT, EIGHT, QUERY, STEPS, [l.ref], l.assets, [], 10); };
const arraysEvery = (b: Bake): string[] => b.steps.map((s) => `${s.step} ${JSON.stringify(Object.fromEntries(Object.entries(s.arrays).filter(([k]) => k.startsWith('bench.')).sort()))}`);

describe(`${AC[7]} replays agree on every host, eight cars fit the fuel ceiling, and the pack ships a planted library`, () => {
  it(`${AC[7]} two runs with the same seed give the same arrays and full-state hashes at every checkpoint, natively and in headless Chrome`, async () => {
    const p = eightPiece();
    const here = onHost([bakeCall(p, STEPS), bakeCall(p, STEPS), WEB_RUNNER, webPlanCall(p, STEPS)]);
    const [a, b] = [bakeOf(here[0]!, 'the first bake'), bakeOf(here[1]!, 'the second bake')];
    expect([a.traps, b.traps], 'both bakes run without a trap').toEqual([[], []]);
    const steers = a.steps.flatMap((s) => (s.arrays['bench.steer'] as number[] | undefined) ?? []).filter((x) => x !== 0);
    const drives = a.steps.flatMap((s) => (s.arrays['bench.drive'] as number[] | undefined) ?? []).filter((x) => x > 0);
    expect([a.steps.every((s) => (s.arrays['bench.n'] as number[] | undefined)?.[0] === 8), steers.length > 0, drives.length > 0], 'step answers eight cars, and steers and drives them').toEqual([true, true, true]);
    expect(arraysEvery(b), 'the second run: the same arrays at every step').toEqual(arraysEvery(a));
    expect(cps(a, 'bench').length, 'the bake checkpoints').toBeGreaterThan(1);
    expect(cps(b, 'bench'), 'the second run: the same full-state hash at every checkpoint').toEqual(cps(a, 'bench'));
    expect(here[3]!['ok'], `web_plan gave the piece's request: ${show(here[3])}`).toBe(true);
    const chrome = await inChrome(str(here[2]!['source'], 'web_runner.source'), [here[3]!['request']!]);
    expect(chrome.userAgent, 'the page ran in headless Chrome').toMatch(/HeadlessChrome|Chrome/);
    const web = bakeOf(obj(chrome.replies[0], 'the bake in Chrome'), 'the bake in headless Chrome', true);
    expect(arraysEvery(web), 'headless Chrome: the same arrays at every step').toEqual(arraysEvery(a));
    expect(cps(web, 'bench'), 'headless Chrome: the same full-state hash at every checkpoint').toEqual(cps(a, 'bench'));
  }, TIMEOUT);

  it(`${AC[7]} eight cars stay within the fixture's fuel ceiling at every step, and race.line passes every fixture of race.lib@1`, () => {
    const l = racelib();
    const ceilings = l.fixtures.map((id) => JSON.parse(bytesOf(l.assets, id).toString('utf8')) as JsonObject).map((f) => obj(f['expect'], 'a fixture\'s expect')['fuel']).filter((x): x is number => typeof x === 'number');
    expect(ceilings.length, `a fixture of ${RACE_LIB} states its fuel ceiling`).toBeGreaterThan(0);
    const ceiling = Math.max(...ceilings);
    const p = eightPiece();
    const [checked, baked] = onHost([{ call: 'check', piece: p }, bakeCall(p, STEPS)]);
    const runs = interfaceRuns(checked!, 'bench', l.ref.name);
    expect(runs[RACE_LIB]?.map((x) => [x.ran, x.verdict]), `every fixture of ${RACE_LIB} ran on race.line and passed`).toEqual(l.fixtures.map(() => [true, 'PASS']));
    const b = bakeOf(baked!, 'the eight cars\' bake');
    none(b.steps.filter((s) => (s.items['bench']?.fuel ?? Infinity) > ceiling).slice(0, 5).map((s) => `step ${s.step}: ${s.items['bench']?.fuel} fuel`), `every step within the fixture's ceiling of ${ceiling}`);
  }, TIMEOUT);

  it(`${AC[7]} the pack ships planted libraries that each fail one of its fixtures, or it is refused, naming the interface`, () => {
    const l = racelib();
    expect(Object.keys(l.plants).sort(), `${RACE_LIB} names README: Planted libraries' six`).toEqual(Object.values(PLANTS).sort());
    const check = (planted: string[], plants: Record<string, string>, version: string): JsonObject => {
      const pack = { ...l.pack, name: 'racelib_check', version, origin: 'installed', interfaces: { ...(l.pack['interfaces'] as JsonObject), [RACE_LIB]: { ...l.entry, planted, plants } } };
      return onHost([{ call: 'pack_check', pack, assets: l.assets }])[0]!;
    };
    const held = check(l.planted, l.plants, '1.0.0');
    expect(held['ok'], `pack_check admits racelib with its planted libraries: ${show(held)}`).toBe(true);
    const r = refusedOf(check([l.ref.asset], { race_line_planted: l.ref.asset }, '1.0.1'), `pack_check with ${l.ref.name} as ${RACE_LIB}'s planted library`);
    expect(JSON.stringify(r.refusals), `the refusal names ${RACE_LIB}`).toContain(RACE_LIB);
  }, TIMEOUT);
});
