import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  REL, REPO, at, brighterThan, callsFor, f32Of, failsNaming, heldOf, laneFailsNaming, lanePasses, lightLevelFixture,
  linearProblems, none, requireMetal, runGpu, useDir, type Planted,
} from '../458/relations/helpers.ts';
import {
  AC, HALF_BEFORE_EXPOSURE, LIGHT_LEVEL, TIMEOUT, channelsNamed, firstPixel, fullLaneCall, laneRow, laneRows,
  namesPixel, useDeepGpu, vitestFile, withinBound,
} from './helpers.ts';

const gpu = useDeepGpu();
const dir = useDir();

describe('#5816 criterion 1: light-level passes at the precision its 1e-4 bound needs', () => {
  it(`${AC[1]}: light-level passes in the full lane, and its two exposed frames agree on every channel within 1e-4 relative`, () => {
    requireMetal();
    const out = dir();
    const f = lightLevelFixture();
    const [reply, lane] = runGpu(gpu(), out, [callsFor(out, f).relation, fullLaneCall(out)]);
    const row = laneRow(laneRows(lane!, 'full_lane'), LIGHT_LEVEL, 'full_lane');
    expect(row.result, `full_lane: ${LIGHT_LEVEL} passes: ${row.reason}`).toBe('PASS');
    const what = 'relation light-level';
    const h = heldOf(reply!, f, what);
    const base = f32Of(out, h, f, 'base', 'exposed', what);
    expect(brighterThan(base, 0.01), `${what}: the base side's exposed frame is lit over at least 5,000 pixels`).toBeGreaterThanOrEqual(5000);
    none(linearProblems('light-level', f32Of(out, h, f, 'scaled', 'exposed', what), (x, y, c) => at(base, x, y, c), REL), `${what}: every channel of the two exposed frames is within 1e-4 relative`);
    lanePasses(h, what);
  }, TIMEOUT);

  it(`${AC[1]}: tests/acceptance/458/relations/light-level.test.ts passes, both its tests`, () => {
    requireMetal();
    const run = vitestFile(join(REPO, 'tests', 'acceptance', '458', 'relations'), 'light-level.test.ts', dir());
    none(run.failed, 'every test of tests/acceptance/458/relations/light-level.test.ts passes');
    expect(run.passed.length, `both tests of tests/acceptance/458/relations/light-level.test.ts ran and passed:\n${run.tail}`).toBe(2);
  }, TIMEOUT);

  it(`${AC[1]}: a planted readback that rounds the exposed frame to half float before the exposure fails light-level, naming the pixel and both values`, () => {
    requireMetal();
    const out = dir();
    const f = lightLevelFixture();
    const what = `--planted ${HALF_BEFORE_EXPOSURE}`;
    const [reply, lane] = runGpu(gpu(), out, [callsFor(out, f).relation, fullLaneCall(out)], { planted: HALF_BEFORE_EXPOSURE as Planted });
    const h = heldOf(reply!, f, `relation light-level under ${what}`);
    laneFailsNaming(h, what);
    const base = f32Of(out, h, f, 'base', 'exposed', what);
    const scaled = f32Of(out, h, f, 'scaled', 'exposed', what);
    failsNaming(linearProblems('light-level', scaled, (x, y, c) => at(base, x, y, c), REL), ['light-level'], what);
    const pixel = firstPixel(h, what);
    expect([0, 1, 2].some((c) => !withinBound(at(scaled, ...pixel, c), at(base, ...pixel, c), REL)), `${what}: the pixel the lane names, (${pixel.join(', ')}), is past 1e-4 in the frames it returned`).toBe(true);
    expect(namesPixel(h.reason, pixel), `${what}: the reason names the pixel (${pixel.join(', ')}): ${h.reason}`).toBe(true);
    expect(channelsNamed(h.reason, pixel, scaled, base, REL).length, `${what}: the reason names both sides' values at (${pixel.join(', ')}), scaled ${[0, 1, 2].map((c) => at(scaled, ...pixel, c)).join(' / ')} and base ${[0, 1, 2].map((c) => at(base, ...pixel, c)).join(' / ')}: ${h.reason}`).toBeGreaterThan(0);
    const row = laneRow(laneRows(lane!, `full_lane under ${what}`), LIGHT_LEVEL, `full_lane under ${what}`);
    expect(row.result, `full_lane under ${what}: ${LIGHT_LEVEL} fails`).toBe('FAIL');
    expect(row.reason, `full_lane under ${what}: the reason names the relation`).toContain('light-level');
    expect(namesPixel(row.reason, pixel) && channelsNamed(row.reason, pixel, scaled, base, REL).length > 0, `full_lane under ${what}: the reason names the pixel (${pixel.join(', ')}) and both values there: ${row.reason}`).toBe(true);
  }, TIMEOUT);
});
