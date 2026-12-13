import { describe, it } from 'vitest';
import {
  DARK_SKY, PLAIN_LOOK, failsNaming, frameAt, framesOf, inside, none, orthoCamera, readIds, readLinear, requireMetal, sceneAsset, sessionDoc, sun,
  useDir, useGpu, view3dCall, writeJson, type JsonObject,
} from '../../428/helpers.ts';
import { list, type Ortho } from '../../428/reference.ts';
import { AC, importHolds, importIds, importOf, khronos, paramsOf, probe, probeProblems, refusal, runGpu, type Khronos, type Planted } from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const VIEW: Ortho = { target: [0, 0, 0], viewWidth: 5, size: [500, 260] };
const LIGHTS: [string, JsonObject][] = [['a 100,000 lx sun from the upper left', sun(100_000, [-35, -40, 0])], ['no light', DARK_SKY]];

async function unlitProblems(out: string, f: Khronos, planted?: Planted): Promise<string[]> {
  const g = f.gltf;
  const { entries } = probe(bin(), out, { [f.sha]: f.path }, planted);
  const problems = [...probeProblems(entries[0]!, 'UnlitTest'), ...(await importHolds(f.bytes, entries[0]!, { dropped: 0 })).map((h) => `asset.import: ${h}`)];
  const calls = LIGHTS.map(([, light], i) => view3dCall({
    doc: writeJson(out, `unlit-${i}`, sessionDoc(`unlit-${i}`, VIEW.size, { cam: orthoCamera(VIEW), sky: DARK_SKY, ...(light === DARK_SKY ? {} : { light }), asset: sceneAsset(f.sha) })),
    look: PLAIN_LOOK, size: VIEW.size, targets: ['linear', 'ids'], imports: true, assets: f.assets, licenses: f.licenses,
  }));
  const replies = runGpu(bin(), out, calls, planted);
  const ids = importIds(g);
  for (const [i, reply] of replies.entries()) {
    const lightName = LIGHTS[i]![0];
    const refused = refusal(reply);
    if (refused) { problems.push(`UnlitTest under ${lightName} is refused: ${refused}`); continue; }
    const im = importOf(reply, 'asset', 'UnlitTest');
    if (typeof im === 'string') { problems.push(im); continue; }
    for (const [mi, m] of list(g, 'materials').entries()) {
      if (paramsOf(im.materials.get(mi))['unlit'] !== true) problems.push(`UnlitTest material ${mi} (${String(m['name'])}): unlit is ${JSON.stringify(paramsOf(im.materials.get(mi))['unlit'])}, not true`);
    }
    const frame = frameAt(framesOf(reply, `UnlitTest under ${lightName}`), 0, 'UnlitTest');
    const linear = readLinear(out, frame.linear, VIEW.size, 'UnlitTest: linear');
    const picks = readIds(out, frame, 'UnlitTest: ids');
    for (const [ni, n] of list(g, 'nodes').entries()) {
      const mat = list(g, 'materials')[(list(g, 'meshes')[n['mesh'] as number]!['primitives'] as { material: number }[])[0]!.material]!;
      const base = ((mat['pbrMetallicRoughness'] as JsonObject)['baseColorFactor'] as number[]).slice(0, 3);
      const pixels = inside(picks, `asset#${ids.get(ni)}`, 3);
      let off = 0; let worst = '';
      for (const [x, y] of pixels) {
        const c = linear.at(x, y);
        if (c.some((v, k) => Math.abs(v - base[k]!) > 0.005 * base[k]! + 1e-4)) { off++; worst = `(${x}, ${y}) reads ${c.map((v) => v.toFixed(4)).join(', ')}`; }
      }
      console.log(`${AC[3]}: ${String(n['name'])} under ${lightName}: ${pixels.length} px, ${off} off its base color ${base.join(', ')}`);
      if (pixels.length < 2000) problems.push(`UnlitTest's ${String(n['name'])} under ${lightName}: only ${pixels.length} px drawn`);
      if (off > 0) problems.push(`UnlitTest's ${String(n['name'])} under ${lightName}: ${off} of ${pixels.length} px off its base color ${base.join(', ')}, e.g. ${worst}`);
    }
  }
  return problems;
}

describe(`${AC[3]} UnlitTest, which requires KHR_materials_unlit, imports unlit and draws at its base color under any light`, () => {
  it(`${AC[3]} UnlitTest, fetched by hash, imports unlit true on both materials and draws each at its base color under a bright sun and under no light`, async () => {
    requireMetal();
    const out = dir();
    none(await unlitProblems(out, await khronos('UnlitTest', out)), 'UnlitTest');
  }, 3_600_000);

  it(`${AC[3]} planted unlit_unread refuses UnlitTest with extension_required and fails, naming KHR_materials_unlit`, async () => {
    requireMetal();
    const out = dir();
    const problems = await unlitProblems(out, await khronos('UnlitTest', out), 'unlit_unread');
    failsNaming(problems.filter((p) => p.includes('extension_required')), ['KHR_materials_unlit'], 'UnlitTest under unlit_unread');
  }, 3_600_000);
});
