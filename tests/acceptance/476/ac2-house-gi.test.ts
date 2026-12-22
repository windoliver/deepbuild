import { describe, expect, it } from 'vitest';
import { HOUSE, houseDoc, lampAt } from './fixtures.ts';
import {
  AC, AGENT, TIMEOUT, arr, expectLight, failsNaming, fmt, frameAt, irradianceAt, isObject, look, none, obj, pct, requireMetal, runWithRays, set,
  shown, useDir, useGpu, view3d, type JsonObject, type Planted,
} from './helpers.ts';
import { oneBounceIrradiance, pixelOf } from './reference.ts';

const gpu = useGpu();
const dir = useDir();
const MOVED = 2;

function tracedOf(frame: JsonObject, what: string): boolean[] {
  return arr(frame['probes'], `${what}: probes`).filter((r) => isObject(r) && r['type'] === 'irradiance').map((r, i) => {
    const t = obj(r, `${what}: irradiance probe ${i}`)['traced'];
    expect(typeof t, `${what}: irradiance probe ${i} reports traced, a boolean: ${shown(t)}`).toBe('boolean');
    return t as boolean;
  });
}

function houseFailures(planted?: Planted): string[] {
  const out = dir();
  const [reply] = runWithRays(gpu(), out, [
    view3d(out, 'house', houseDoc(), HOUSE.cam.size, {
      look: look({ live: 16 }), class: 'live', fps: 4, from: 0, frames: 4, capture: [MOVED], targets: ['final'], probes: true,
      probe_points: HOUSE.points.map(([x, y]) => pixelOf(HOUSE.cam, [x, y, 0])),
      patches: [{ frame: MOVED, writer: AGENT, ops: [set('lamp', 'at/pos', HOUSE.study)] }],
    }),
  ], planted);
  expectLight(reply!, 'rays', 'the house');
  const failures: string[] = [];
  for (const n of [1, 3]) {
    const traced = tracedOf(frameAt(reply!, n, 'the house'), `frame ${n}`);
    if (traced.length === 0 || traced.some((t) => t)) failures.push(`frame ${n}: the still house reports its irradiance probes traced ${JSON.stringify(traced)}, none traced wanted`);
  }
  const moved = frameAt(reply!, MOVED, 'the house');
  const traced = tracedOf(moved, `frame ${MOVED}`);
  if (traced.length === 0 || !traced.every((t) => t)) failures.push(`frame ${MOVED}: the lamp moved into the study but the irradiance probes report traced ${JSON.stringify(traced)}`);
  irradianceAt(moved, `frame ${MOVED}`).forEach(({ position, lux }, i) => {
    const want = oneBounceIrradiance([position[0], position[1], 1e-6], HOUSE.surfaces, lampAt(HOUSE.study), 64);
    const [x, y] = HOUSE.points[i]!;
    if (!(Math.abs(lux - want) <= 0.1 * want)) failures.push(`frame ${MOVED}: the study floor at (${x}, ${y}) gathers ${fmt(lux)} lx of indirect irradiance, the CPU one-bounce reference with the lamp in the study ${fmt(want)} lx (${pct(lux, want)})`);
  });
  return failures;
}

describe(`${AC[2]} bounce light follows a lamp carried from the hall into the study`, () => {
  it(`${AC[2]} in the frame the lamp moves into the study the study floor's indirect irradiance is within 10% of the CPU one-bounce reference at 10 points a probe spacing from the walls, the probes trace in that frame, and the still frames before and after trace none`, () => {
    requireMetal();
    none(houseFailures(), 'the house as the lamp moves');
  }, TIMEOUT);

  it(`${AC[2]} the planted probe key that leaves out the lights keeps the hall lamp's bounce light after the move and fails, naming frame 2`, () => {
    requireMetal();
    failsNaming(houseFailures('probe_trace_key_omits_lights'), [`frame ${MOVED}`], 'probe_trace_key_omits_lights');
  }, TIMEOUT);
});
