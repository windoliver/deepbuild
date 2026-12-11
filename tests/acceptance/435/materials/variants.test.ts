import { describe, it } from 'vitest';
import {
  DARK_SKY, PLAIN_LOOK, failsNaming, isObject, none, num, obj, orthoCamera, requireMetal, sessionDoc, shown, sun, useDir, useGpu, view3dCall, writeJson,
  type JsonObject,
} from '../../428/helpers.ts';
import { list, traceable, type Ortho, type V3 } from '../../428/reference.ts';
import { AC, importIds, importOf, khronos, probe, probeProblems, runGpu, type Khronos, type Planted } from './helpers.ts';

const bin = useGpu();
const dir = useDir();

function framing(f: Khronos): Ortho {
  const lo: V3 = [Infinity, Infinity, Infinity]; const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const t of traceable(f.gltf).tris) for (const p of t.p) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, p[k]!); hi[k] = Math.max(hi[k]!, p[k]!); }
  return { target: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], viewWidth: 1.2 * Math.max(hi[0] - lo[0], hi[1] - lo[1]), size: [320, 320] };
}

async function variantProblems(out: string, f: Khronos, planted?: Planted): Promise<string[]> {
  const g = f.gltf;
  const names = ((obj(obj(g.json['extensions'], 'extensions')['KHR_materials_variants'], 'KHR_materials_variants')['variants']) as JsonObject[]).map((v) => String(v['name']));
  const { entries } = probe(bin(), out, { [f.sha]: f.path }, planted);
  const problems = probeProblems(entries[0]!, 'MaterialsVariantsShoe');
  const probed = isObject(entries[0]!['probe']) && isObject(entries[0]!['probe']['mesh']) ? entries[0]!['probe']['mesh']['variants'] : undefined;
  if (JSON.stringify(probed) !== JSON.stringify(names)) problems.push(`MaterialsVariantsShoe's probe lists variants ${shown(probed ?? null)}, not the file's ${JSON.stringify(names)} in file order`);
  const ids = importIds(g);
  const view = framing(f);
  const calls = names.map((variant) => view3dCall({
    doc: writeJson(out, `shoe-${variant}`, sessionDoc(`shoe-${variant}`, view.size, {
      cam: orthoCamera(view), sky: DARK_SKY, sun: sun(Math.PI, [0, 0, 0]),
      asset: { kind: 'mesh.asset@1', params: { sha256: f.sha, node: { scene: 0 }, variant }, at: { pos: [0, 0, 0] } },
    })),
    look: PLAIN_LOOK, size: view.size, imports: true, assets: f.assets, licenses: f.licenses,
  }));
  const replies = runGpu(bin(), out, calls, planted);
  for (const [vi, variant] of names.entries()) {
    const reply = replies[vi]!;
    if (reply['code'] === 'over_budget') console.log(`${AC[11]}: variant ${variant} is refused over_budget at ${shown(reply['decoded_bytes'] ?? null)} B; its import is read from the refusal`);
    const im = importOf(reply, 'asset', 'MaterialsVariantsShoe');
    if (typeof im === 'string') { problems.push(`variant ${variant}: ${im}`); continue; }
    const drawn = Array.isArray(im.entry['primitives']) ? im.entry['primitives'].map((p, i) => obj(p, `primitives[${i}]`)) : [];
    for (const [ni, n] of list(g, 'nodes').entries()) {
      if (typeof n['mesh'] !== 'number') continue;
      for (const [k, prim] of (list(g, 'meshes')[n['mesh']]!['primitives'] as JsonObject[]).entries()) {
        const ext = isObject(prim['extensions']) ? prim['extensions']['KHR_materials_variants'] : undefined;
        const mapping = isObject(ext) ? (ext['mappings'] as JsonObject[]).find((m) => (m['variants'] as number[]).includes(vi)) : undefined;
        const want = mapping ? num(mapping['material'], 'mapping.material') : (prim['material'] as number);
        const got = drawn.find((d) => d['node'] === ids.get(ni) && d['primitive'] === k);
        if (!got) problems.push(`variant ${variant}: imports.primitives has no entry for node ${ids.get(ni)} primitive ${k}: ${shown(im.entry['primitives'] ?? null)}`);
        else if (got['material'] !== want) problems.push(`variant ${variant}: node ${ids.get(ni)} primitive ${k} draws material ${shown(got['material'])}, its mapping names ${want}`);
      }
    }
  }
  return problems;
}

describe(`${AC[11]} MaterialsVariantsShoe imports its variants and draws each with its mapped materials`, () => {
  it(`${AC[11]} MaterialsVariantsShoe, fetched by hash, imports its three variant names in file order and each variant draws every primitive with the material its mapping names`, async () => {
    requireMetal();
    const out = dir();
    none(await variantProblems(out, await khronos('MaterialsVariantsShoe', out)), 'MaterialsVariantsShoe\'s variants');
  }, 3_600_000);

  it(`${AC[11]} planted variants_ignored draws the default material for all three and fails, naming the variant`, async () => {
    requireMetal();
    const out = dir();
    failsNaming(await variantProblems(out, await khronos('MaterialsVariantsShoe', out), 'variants_ignored'), ['variant beach'], 'MaterialsVariantsShoe under variants_ignored');
  }, 3_600_000);
});
