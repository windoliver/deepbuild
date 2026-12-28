import { describe, it } from 'vitest';
import { DARK_SKY, PLAIN_LOOK, failsNaming, isObject, none, orthoCamera, sceneAsset, sessionDoc, shown, useDir, useGpu, view3dCall, writeJson } from '../../428/helpers.ts';
import { list } from '../../428/reference.ts';
import { AC, importHolds, importOf, khronos, lobeTextureProblems, paramsOf, probe, probeProblems, runGpu, type Khronos, type Planted } from './helpers.ts';

const bin = useGpu();
const dir = useDir();

interface Checked { problems: string[]; holds: string[] }
async function clearcoatProblems(out: string, f: Khronos, planted?: Planted): Promise<Checked> {
  const g = f.gltf;
  const { entries } = probe(bin(), out, { [f.sha]: f.path }, planted);
  const entry = entries[0]!;
  const holds = await importHolds(f.bytes, entry, { dropped: 0 });
  const problems = [...probeProblems(entry, 'ClearCoatTest'), ...holds.map((h) => `asset.import: ${h}`)];
  const view = { target: [0, 0, 0] as [number, number, number], viewWidth: 8, size: [64, 64] as [number, number] };
  const doc = sessionDoc('clearcoat', view.size, { cam: orthoCamera(view), sky: DARK_SKY, asset: sceneAsset(f.sha) });
  const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'clearcoat', doc), look: PLAIN_LOOK, size: view.size, imports: true, assets: f.assets, licenses: f.licenses })], planted);
  const im = importOf(reply!, 'asset', 'ClearCoatTest');
  if (typeof im === 'string') return { problems: [...problems, im], holds };
  for (const [i, m] of list(g, 'materials').entries()) {
    const cc = isObject(m['extensions']) ? m['extensions']['KHR_materials_clearcoat'] : undefined;
    if (!isObject(cc)) continue;
    const p = paramsOf(im.materials.get(i));
    const at = `ClearCoatTest material ${i} (${String(m['name'])})`;
    const want = { coat: typeof cc['clearcoatFactor'] === 'number' ? cc['clearcoatFactor'] : 0, coat_roughness: typeof cc['clearcoatRoughnessFactor'] === 'number' ? cc['clearcoatRoughnessFactor'] : 0 };
    for (const [field, value] of Object.entries(want)) {
      const got = p[field];
      if (typeof got !== 'number' || Math.abs(got - value) > 1e-6) problems.push(`${at}: ${field} is ${shown(got)}, the file's clearcoat gives ${value}`);
    }
  }
  problems.push(...lobeTextureProblems(g, entry, im, 'ClearCoatTest'));
  return { problems, holds };
}

describe(`${AC[10]} ClearCoatTest imports its clearcoat on its fields with nothing dropped`, () => {
  it(`${AC[10]} ClearCoatTest, fetched by hash, imports clearcoat factor, roughness and its maps on their fields with nothing in dropped`, async () => {
    const out = dir();
    none((await clearcoatProblems(out, await khronos('ClearCoatTest', out))).problems, 'ClearCoatTest\'s import');
  }, 3_600_000);

  it(`${AC[10]} planted skips_clearcoat_normal lists nothing and fails the asset.import check, naming the material`, async () => {
    const out = dir();
    const { holds } = await clearcoatProblems(out, await khronos('ClearCoatTest', out), 'skips_clearcoat_normal');
    failsNaming(holds, ['CoatNorm_Coated', 'clearcoatNormalTexture'], 'the asset.import check under skips_clearcoat_normal');
  }, 3_600_000);
});
