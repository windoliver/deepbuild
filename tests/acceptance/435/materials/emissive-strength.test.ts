import { describe, it } from 'vitest';
import {
  DARK_SKY, PLAIN_LOOK, frameAt, framesOf, inside, isObject, none, orthoCamera, readIds, readLinear, requireMetal, sceneAsset, sessionDoc, useDir,
  useGpu, view3dCall, writeJson, type JsonObject,
} from '../../428/helpers.ts';
import { list, type Ortho } from '../../428/reference.ts';
import { AC, importIds, khronos, runGpu } from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const VIEW: Ortho = { target: [0, 0, 0], viewWidth: 15, size: [1500, 300] };

describe(`${AC[12]} EmissiveStrengthTest's cubes emit at strength × emissive factor`, () => {
  it(`${AC[12]} EmissiveStrengthTest, fetched by hash, renders each cube's emission at its strength times its emissive factor within 1%, tone map none, on the linear target`, async () => {
    requireMetal();
    const out = dir();
    const f = await khronos('EmissiveStrengthTest', out);
    const g = f.gltf;
    const doc = sessionDoc('emissive-strength', VIEW.size, { cam: orthoCamera(VIEW), sky: DARK_SKY, asset: sceneAsset(f.sha) });
    const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'emissive-strength', doc), look: PLAIN_LOOK, size: VIEW.size, targets: ['linear', 'ids'], assets: f.assets, licenses: f.licenses })]);
    const frame = frameAt(framesOf(reply!, 'EmissiveStrengthTest'), 0, 'EmissiveStrengthTest');
    const linear = readLinear(out, frame.linear, VIEW.size, 'EmissiveStrengthTest: linear');
    const picks = readIds(out, frame, 'EmissiveStrengthTest: ids');
    const ids = importIds(g);
    const problems: string[] = [];
    for (const [ni, n] of list(g, 'nodes').entries()) {
      const mat = list(g, 'materials')[(list(g, 'meshes')[n['mesh'] as number]!['primitives'] as { material: number }[])[0]!.material]!;
      if (!Array.isArray(mat['emissiveFactor'])) continue;
      const ext = isObject(mat['extensions']) ? (mat['extensions']['KHR_materials_emissive_strength'] as JsonObject | undefined) : undefined;
      const strength = typeof ext?.['emissiveStrength'] === 'number' ? ext['emissiveStrength'] : 1;
      const want = (mat['emissiveFactor'] as number[]).map((c) => c * strength);
      const pixels = inside(picks, `asset#${ids.get(ni)}`, 4);
      let off = 0; let worst = ''; let worstOff = 0;
      for (const [x, y] of pixels) {
        const c = linear.at(x, y);
        for (let k = 0; k < 3; k++) {
          const e = Math.abs(c[k]! - want[k]!) / want[k]!;
          if (e > 0.01) { off++; if (e > worstOff) { worstOff = e; worst = `(${x}, ${y}) reads ${c.map((v) => v.toFixed(4)).join(', ')}`; } }
        }
      }
      console.log(`${AC[12]}: ${String(n['name'])} (strength ${strength}): ${pixels.length} px, want ${want.map((v) => v.toFixed(3)).join(', ')}, ${off} channel values off by more than 1%`);
      if (pixels.length < 1000) problems.push(`${String(n['name'])}: only ${pixels.length} px drawn`);
      if (off > 0) problems.push(`${String(n['name'])} (strength ${strength}): ${off} channel values off ${want.map((v) => v.toFixed(3)).join(', ')} by more than 1%, worst ${(worstOff * 100).toFixed(2)}% at ${worst}`);
    }
    none(problems, 'EmissiveStrengthTest\'s cubes');
  }, 3_600_000);
});
