import { describe, it } from 'vitest';
import { COLORED } from '../448/helpers.ts';
import { TIMEOUT, expectLight, failsNaming, look, none, requireMetal, useDir, useGpu, view3d, type JsonObject } from '../476/helpers.ts';
import { CAUSTIC, causticDoc } from './fixtures.ts';
import { AC, keptMapsOf, linearAt, luxAt, luxWithin, runRays, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function causticFailures(planted?: Planted): string[] {
  const out = dir(); const call: JsonObject = { look: look(), class: 'render_back', frames: 1, capture: [0], targets: ['linear'] };
  const [on, off] = runRays(gpu(), out, [
    view3d(out, 'on', causticDoc(), COLORED.size, call), view3d(out, 'off', causticDoc(), COLORED.size, { ...call, rays: 'off' }),
  ], planted);
  expectLight(on!, 'rays', 'the caustic pane'); expectLight(off!, 'without_history', 'the caustic pane without rays');
  const failures: string[] = [];
  const kept = keptMapsOf(on!, 'the caustic pane');
  if (!kept.some((k) => k.light === 'sun' && k.item === 'pane')) failures.push(`the receipt keeps no map of the sun for the item pane: ${JSON.stringify(kept)}`);
  for (const [reply, light] of [[on!, 'with rays on'], [off!, 'with rays off']] as const) {
    const img = linearAt(out, reply, COLORED.size, `the caustic pane ${light}`);
    for (const x of CAUSTIC.centres) for (const z of CAUSTIC.centres) {
      const want = COLORED.sunLux * CAUSTIC.level(x, z);
      failures.push(...luxWithin(luxAt(img, COLORED.low, [x, 0, z], 1), [want, want, want], 0.01, `${light}: the floor under the item pane at the square centred (${x}, ${z})`));
    }
  }
  return failures;
}

describe(`${AC[4]} a caster that writes shadow_filter keeps its light's map`, () => {
  it(`${AC[4]} with rays on the sun keeps its shadow map for the caustic pane, the receipt names the pane, and the floor reads 10,000 and 2,500 lx at the squares' centres within 1%, as with rays off`, () => {
    requireMetal();
    none(causticFailures(), 'the caustic pane');
  }, TIMEOUT);

  it(`${AC[4]} the planted light tracing rays past the pane reads 10,000 lx under every square and fails, naming the pane`, () => {
    requireMetal();
    const failures = causticFailures('rays_past_shadow_filter');
    failsNaming(failures, ['no map of the sun for the item pane', 'with rays on: the floor under the item pane'], 'rays_past_shadow_filter');
    const traced = failures.filter((f) => f.startsWith('with rays on: '));
    none(traced.filter((f) => !/reads \((?:9[89]\d\d|10\d\d\d)(?:\.\d+)?, /.test(f)), 'the squares the planted light leaves under 10,000 lx');
  }, TIMEOUT);
});
