import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { frameAt, framesOf, none, readIds, readLinear, requireMetal, sha256, useDir, useGpu, type JsonObject } from '../428/helpers.ts';
import { list, readGltf } from '../428/reference.ts';
import { AC16, ASSET, PIXELS, droppedFailures, fetchSample, runGpu, singleLobeTextures, view3dOf, type Fetched } from '../435/materials-redraft-ac16/helpers.ts';
import { FLOOR } from '../435/materials-redraft-ac16/reference.ts';
import { SAMPLES } from '../435/materials-redraft-ac16/samples.ts';
import { glbWithHalvedMaps, sampledPixels } from './reference.ts';

const bin = useGpu();
const dir = useDir();

async function fetchSamples(out: string): Promise<Fetched[]> {
  const samples: Fetched[] = [];
  for (const s of SAMPLES) samples.push(await fetchSample(s, out));
  return samples;
}

function withMapsUnderTheCap(f: Fetched, out: string): Fetched {
  if (f.setup.name !== 'AnisotropyBarnLamp') return f;
  const bytes = glbWithHalvedMaps(f.gltf);
  const setup = { ...f.setup, sha256: sha256(bytes), size: bytes.length };
  const path = join(out, setup.sha256);
  writeFileSync(path, bytes);
  return { setup, path, gltf: readGltf(bytes) };
}

function shuffled<T>(items: T[], seed: number): T[] {
  const out = [...items];
  let state = seed >>> 0;
  for (let i = out.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const AROUND: [number, number][] = [[0, 0], [-2, -2], [0, -2], [2, -2], [-2, 0], [2, 0], [-2, 2], [0, 2], [2, 2]];

function renderFailures(f: Fetched, reply: JsonObject, out: string): string[] {
  const { name, view } = f.setup;
  const frame = frameAt(framesOf(reply, name), 0, name);
  const linear = readLinear(out, frame.linear, view.size, `${name}: linear`);
  const ids = readIds(out, frame, `${name}: ids`);
  const candidates: [number, number][] = [];
  for (let y = 2; y < view.size[1] - 2; y++) for (let x = 2; x < view.size[0] - 2; x++) {
    const id = ids.at(x, y);
    if ((id === ASSET || id?.startsWith(`${ASSET}#`)) && AROUND.every(([dx, dy]) => ids.at(x + dx, y + dy) === id)) candidates.push([x, y]);
  }
  const judged = sampledPixels(f.gltf, f.setup, shuffled(candidates, 435), PIXELS);
  const failures = judged.length < PIXELS ? [`${name}: only ${judged.length} of ${PIXELS} sampled pixels could be held to the CPU reference; is each judged material drawn where the file puts it?`] : [];
  for (const p of judged) {
    const drawn = linear.at(p.x, p.y); const want = p.value!;
    if ([0, 1, 2].every((c) => Math.abs(drawn[c]! - want[c]!) <= 0.01 * Math.max(want[c]!, FLOOR))) continue;
    failures.push(`${name} material ${p.material} (${String(list(f.gltf, 'materials')[p.material]!['name'])}) at (${p.x}, ${p.y}), sampling ${p.textures.join(', ')}: drawn ${drawn.map((v) => v.toFixed(5)).join(', ')}, the CPU reference ${want.map((v) => v.toFixed(5)).join(', ')}`);
  }
  console.log(`${AC16}: ${name}: ${judged.length} pixels held to the CPU reference; ${failures.length} failures`);
  return failures;
}

function checkSamples(out: string, samples: Fetched[], planted?: string): string[] {
  const drawn = samples.map((s) => withMapsUnderTheCap(s, out));
  const probe = { call: 'probe', files: Object.fromEntries(samples.map((s) => [s.setup.sha256, s.path])) };
  const [imports, ...views] = runGpu(bin(), out, [probe, ...drawn.map((s) => view3dOf(s, out))], planted);
  return [...droppedFailures(samples, imports!), ...drawn.flatMap((s, i) => renderFailures(s, views[i]!, out))];
}

describe(`${AC16} lobe textures in six Khronos samples`, () => {
  it(`${AC16} IridescenceLamp, AnisotropyBarnLamp, SpecularTest, AttenuationTest, TransmissionTest and SheenChair, fetched by hash on first use, import with an empty dropped and render within 1% of a CPU reference that samples the same textures at 20 sampled pixels each, a stretched lobe's lost light read from the round lobe the design names`, async () => {
    requireMetal();
    const out = dir();
    none(checkSamples(out, await fetchSamples(out)), 'the six samples import with nothing dropped and render within 1% of the CPU reference');
  }, 3_600_000);

  it(`${AC16} a planted importer that drops each material's first lobe texture fails, naming the material and the texture`, async () => {
    requireMetal();
    const out = dir();
    const samples = await fetchSamples(out);
    const failures = checkSamples(out, samples, 'drops_lobe_texture');
    const named = singleLobeTextures(samples);
    expect(named.length, 'the six samples hold materials with exactly one lobe texture').toBeGreaterThan(0);
    for (const { material, texture } of named) {
      expect(failures.some((f) => f.includes(material) && f.includes(texture)), `--planted drops_lobe_texture: a failure names ${material} and ${texture}; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
    }
  }, 3_600_000);
});
