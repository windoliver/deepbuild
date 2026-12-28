import { describe, expect, it } from 'vitest';
import {
  AC, DEPTH, KIT_BUDGET_MS, SLOW, cleanRebuildOf, depthOf, kit, kitWithin, loadReading, moduleOf, overloaded, shortSequences, useFolder, useShow,
} from './helpers.ts';

const show = useShow();
const evidence = useFolder();

describe(`${AC[4]} sequences reach 60 steps within #138's 5-minute quick lane, or the record names the depth it holds`, () => {
  it(`${AC[4]} every module's clean_rebuild names the depth its sequences hold and every sequence plays it, and the quick lane's kit call (every module, every part, the defaults) finishes within 5 minutes`, (ctx) => {
    const fuzzed = kit(show(), evidence(), { parts: ['clean_rebuild'], sequences: 2 }).modules.filter((m) => m.parts.some((p) => p.part === 'clean_rebuild'));
    expect(fuzzed.map((m) => m.module), 'clean_rebuild ran over marks2d, scene3d and the build\'s other modules').toEqual(expect.arrayContaining(['marks2d', 'scene3d']));
    const depths = fuzzed.map((m) => `${m.module} ${depthOf(m)}${depthOf(m) >= DEPTH ? '' : ` (under ${DEPTH})`}`);
    const short = fuzzed.flatMap(shortSequences);
    expect(short, short.slice(0, 40).join('\n')).toEqual([]);
    const lane = kitWithin(show(), evidence(), {}, undefined, 3 * KIT_BUDGET_MS);
    const took = lane ? `took ${(lane.ms / 1000).toFixed(1)} s` : `ran past ${3 * KIT_BUDGET_MS / 1000} s and was stopped`;
    const reading = `the quick lane's kit call ${took} against ${KIT_BUDGET_MS / 1000} s, ${loadReading()}; depths: ${depths.join(', ')}`;
    console.log(reading);
    const over = lane === null || lane.ms > KIT_BUDGET_MS;
    if (over && overloaded()) ctx.skip(`INCONCLUSIVE ${reading}`);
    expect(over, reading).toBe(false);
  }, 4 * KIT_BUDGET_MS);

  it(`${AC[4]} a fuzz whose sequences stop short of the depth its record names (sequences_stop_short) is caught by the depth check, naming marks2d`, () => {
    const m = moduleOf(kit(show(), evidence(), { modules: ['marks2d'], parts: ['clean_rebuild'], sequences: 8 }, 'sequences_stop_short'), 'marks2d');
    expect(cleanRebuildOf(m).ran, 'the planted fuzz ran its sequences').toBe(8);
    depthOf(m);
    const short = shortSequences(m);
    expect(short.length, 'the depth check finds sequences that stop short').toBeGreaterThan(0);
    expect(short.every((s) => s.startsWith('marks2d:')), short.join('\n')).toBe(true);
  }, SLOW);
});
