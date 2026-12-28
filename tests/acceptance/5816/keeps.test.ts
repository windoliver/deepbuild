import { describe, expect, it } from 'vitest';
import {
  answered, arr, exposureFixture, inconclusive, lightLevelFixture, none, obj, readPng, requireMetal, runGpu, sha256,
  useDir, type Fixture, type JsonObject, type Planted,
} from '../458/relations/helpers.ts';
import {
  AC, BASE_FRAMES, LIGHT_LEVEL, TIMEOUT, adapterName, fullLaneCall, keptProblems, laneRows, parityFullLane, shownFrameCalls,
  useDeepGpu,
} from './helpers.ts';

const gpu = useDeepGpu();
const dir = useDir();

function shownProblems(out: string, frames: readonly { name: string; reply: JsonObject }[], base: Record<string, string>): string[] {
  const problems: string[] = [];
  for (const { name, reply } of frames) {
    const frame = obj(arr(answered(reply, `view3d ${name}`)['frames'], `view3d ${name}: frames`)[0], `view3d ${name}: frames[0]`);
    const pixels = sha256(readPng(out, frame['final'], `view3d ${name}: final`).rgba);
    if (pixels !== base[name]) problems.push(`${name}: the shown frame's pixels hash to ${pixels}, the base's to ${base[name]}`);
  }
  return problems;
}

function drawShown(bin: string, out: string, fixtures: readonly Fixture[], planted?: Planted): { adapter: string; frames: { name: string; reply: JsonObject }[] } {
  const { names, calls } = shownFrameCalls(out, fixtures);
  const [adapter, ...replies] = runGpu(bin, out, [{ call: 'adapter' }, ...calls], planted ? { planted } : {});
  return { adapter: adapterName(adapter!), frames: names.map((name, i) => ({ name, reply: replies[i]! })) };
}

describe('#5816 criterion 2: the other relations keep their results and a shown frame keeps its pixel hash', () => {
  it(`${AC[2]}: exposure-doubles, surface-back where the lane holds it, and every other relation of the full lane but light-level keep their results, twins failing`, () => {
    requireMetal();
    gpu();
    const rows = parityFullLane(dir());
    expect(rows.map((r) => r.fixture), 'the full lane holds exposure-doubles').toContain('parity/relation/exposure-doubles.scene');
    none(keptProblems(rows.filter((r) => r.fixture !== LIGHT_LEVEL)), 'every relation of the full lane but light-level keeps its result');
  }, TIMEOUT);

  it(`${AC[2]}: the frames the app shows of the light-level and exposure-doubles fixtures keep their pixel hash`, () => {
    requireMetal();
    const out = dir();
    const { adapter, frames } = drawShown(gpu(), out, [lightLevelFixture(), exposureFixture()]);
    const base = BASE_FRAMES[adapter];
    if (!base) inconclusive(`no base reading of the shown frames on the adapter ${adapter}; the base's were read on ${Object.keys(BASE_FRAMES).join(', ')}`);
    none(shownProblems(out, frames, base), 'every shown frame keeps the base\'s pixel hash');
  }, TIMEOUT);

  it(`${AC[2]}: a planted exposure after the tone map changes exposure-doubles' result and a planted clamp of the summed light changes a shown frame's pixels, each check naming it`, () => {
    requireMetal();
    const out = dir();
    const [lane] = runGpu(gpu(), out, [fullLaneCall(out)], { planted: 'exposure_after_tone_map' });
    const kept = keptProblems(laneRows(lane!, 'full_lane under --planted exposure_after_tone_map'));
    expect(kept.some((p) => p.includes('exposure-doubles')), `--planted exposure_after_tone_map: the check names exposure-doubles: ${kept.join('; ')}`).toBe(true);
    const { adapter, frames } = drawShown(gpu(), out, [lightLevelFixture()], 'light_sum_clamped');
    const base = BASE_FRAMES[adapter];
    if (!base) inconclusive(`no base reading of the shown frames on the adapter ${adapter}`);
    const moved = shownProblems(out, frames, base);
    expect(moved.some((p) => p.startsWith('light-level/base')), `--planted light_sum_clamped: the check names the light-level base side's frame: ${moved.join('; ')}`).toBe(true);
  }, TIMEOUT);
});
