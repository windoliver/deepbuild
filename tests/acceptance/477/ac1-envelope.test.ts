import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SCENE } from '../1903/helpers.ts';
import {
  REPO, TIMEOUT, arr, blocked, expectLight, failsNaming, frameAt, isObject, look, none, obj, passesOf, requireMetal, useDir, useGpu, view3d,
  type JsonObject, type JsonValue,
} from '../476/helpers.ts';
import { SUSTAINED_SECONDS, playEnvelope } from './envelope.ts';
import { everyPassDoc } from './fixtures.ts';
import { AC, PASS, runRays, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const BESIDE = ['scene3d.froxels', 'scene3d.volumes', 'scene3d.subsurface_spread', 'scene3d.geometry'];
const READINGS = join(REPO, 'docs', 'evidence', '477', 'envelope.json');

function uncounted(planted?: Planted): string[] {
  const { envelope } = playEnvelope(gpu(), dir(), 0.25, 4, planted);
  const timed = envelope.fixtures.find((f) => f.fixture === SCENE)?.frame_time?.passes.map((p) => p.name) ?? [];
  const wanted = [...Object.values(PASS), ...BESIDE];
  return wanted.filter((name) => !timed.some((t) => t === name || t.startsWith(`${name}.`))).map((name) => `the envelope's frame time counts no pass ${name}; it counts ${timed.join(', ')}`);
}

describe(`${AC[1]} the combined envelope with ray-traced light on beside every other pass`, () => {
  it(`${AC[1]} the every-pass scene's frame time counts the traced shadows, reflections, probes and the top level's rebuild beside the fog grid, the volume and the skin, and every moving frame rebuilds it`, () => {
    requireMetal();
    none(uncounted(), 'the envelope\'s passes');
    const out = dir(); const size: [number, number] = [640, 400];
    const [reply] = runRays(gpu(), out, [view3d(out, 'moving', everyPassDoc(size, SUSTAINED_SECONDS), size, { look: look({ history: true }), class: 'live', fps: 10, from: 0, frames: 6, capture: [5], targets: ['final'], timings: true })]);
    expectLight(reply!, 'rays', 'the every-pass scene');
    none([0, 1, 2, 3, 4, 5].filter((n) => !passesOf(frameAt(reply!, n, 'the every-pass scene'), `frame ${n}`).includes(PASS.rebuild)).map((n) => `frame ${n} moved but its passes hold no ${PASS.rebuild}`), 'the moving frames');
  }, TIMEOUT);

  it(`${AC[1]} the planted envelope that leaves the top level's rebuild out of the frame time fails, naming scene3d.rays_build`, () => {
    requireMetal();
    failsNaming(uncounted('ray_rebuild_untimed'), [PASS.rebuild], 'ray_rebuild_untimed');
  }, TIMEOUT);

  it(`${AC[1]} docs/evidence/477/envelope.json records the reference Mac's run and the M1's and the M3's as readings beside it`, () => {
    if (!existsSync(READINGS)) blocked('docs/evidence/477/envelope.json records no run of the envelope with rays on');
    const rows = arr(obj(JSON.parse(readFileSync(READINGS, 'utf8')) as JsonValue, 'the readings')['machines'], 'the readings: machines').filter(isObject);
    const measured = (row: JsonObject): boolean => row['status'] === 'measured' && ['frame_p95_ms', 'gpu_memory_bytes'].every((k) => typeof row[k] === 'number' && row[k] > 0);
    expect(rows.some((r) => r['role'] === 'reference' && measured(r)), 'a reference Mac\'s run is recorded with its frame_p95_ms and gpu_memory_bytes').toBe(true);
    expect(rows.filter((r) => r['role'] !== 'reference' && r['verdict'] !== undefined), 'no reading beside the reference Mac\'s carries a verdict').toEqual([]);
    const open = ['Apple M1', 'Apple M3'].filter((chip) => !rows.some((r) => r['chip'] === chip && measured(r)));
    if (open.length) blocked(`the envelope with rays on was not run on the ${open.join(' or the ')}`);
  });
});
