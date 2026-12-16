import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { DARK_SKY, arr, isObject, none, obj, readIds, readLinear, requireMetal, sha256, shown, useDir, useGpu, type Ids, type JsonObject, type JsonValue, type Linear } from '../428/helpers.ts';
import { decodePng, deg, imageBytes, list, orthoPoint, sampleTexture, trace, traceable, type Gltf, type Ortho } from '../428/reference.ts';
import { AC3, ASSET, RUN_TIMEOUT, TEXTURE_TRANSFORM_MULTI, drawSample, fetchByHash, importIds, nodeNamed, type Fetched } from './helpers.ts';

const bin = useGpu();
const dir = useDir();

const VIEW: Ortho = { target: [0.35, -0.25, 0], viewWidth: 0.9, size: [720, 1840] };
const TOLERANCE = 0.01;
const WRAPS: Record<number, string> = { 10497: 'repeat', 33071: 'clamp', 33648: 'mirror' };

interface TextureInfo { index: number; texCoord?: number; extensions?: { KHR_texture_transform?: { offset?: [number, number]; scale?: [number, number]; rotation?: number; texCoord?: number } } }
type Material = JsonObject & { pbrMetallicRoughness?: Record<string, TextureInfo>; extensions?: Record<string, Record<string, unknown>> };

const CORE_MAPS: { input: string; ref: (m: Material) => TextureInfo | undefined; field: (p: JsonObject) => JsonValue | undefined; name: string }[] = [
  { input: 'baseColorTexture', ref: (m) => m.pbrMetallicRoughness?.['baseColorTexture'], field: (p) => (p['maps'] as JsonObject | undefined)?.['base_color'], name: 'maps.base_color' },
  { input: 'metallicRoughnessTexture', ref: (m) => m.pbrMetallicRoughness?.['metallicRoughnessTexture'], field: (p) => (p['maps'] as JsonObject | undefined)?.['metallic_roughness'], name: 'maps.metallic_roughness' },
  { input: 'emissiveTexture', ref: (m) => m['emissiveTexture'] as TextureInfo | undefined, field: (p) => (p['maps'] as JsonObject | undefined)?.['emission'], name: 'maps.emission' },
  { input: 'occlusionTexture', ref: (m) => m['occlusionTexture'] as TextureInfo | undefined, field: (p) => (p['maps'] as JsonObject | undefined)?.['occlusion'], name: 'maps.occlusion' },
  { input: 'normalTexture', ref: (m) => m['normalTexture'] as TextureInfo | undefined, field: (p) => p['normal_map'], name: 'normal_map' },
];
const DRAWN_CELLS: { row: string; ref: (m: Material) => TextureInfo | undefined }[] = [
  { row: 'Emission', ref: (m) => m['emissiveTexture'] as TextureInfo | undefined },
  { row: 'Unlit', ref: (m) => m.pbrMetallicRoughness?.['baseColorTexture'] },
];

const uvSet = (r: TextureInfo): number => r.extensions?.KHR_texture_transform?.texCoord ?? r.texCoord ?? 0;
function transformed(r: TextureInfo, [u, v]: [number, number]): [number, number] {
  const t = r.extensions?.KHR_texture_transform ?? {};
  const [ox, oy] = t.offset ?? [0, 0]; const [sx, sy] = t.scale ?? [1, 1]; const a = t.rotation ?? 0;
  return [ox + Math.cos(a) * sx * u + Math.sin(a) * sy * v, oy - Math.sin(a) * sx * u + Math.cos(a) * sy * v];
}
const sourceOf = (g: Gltf, r: TextureInfo): number => list(g, 'textures')[r.index]!['source'] as number;
function wrapOf(g: Gltf, r: TextureInfo): JsonValue {
  const s = list(g, 'textures')[r.index]!['sampler'];
  const sampler = typeof s === 'number' ? list(g, 'samplers')[s]! : {};
  const [ws, wt] = [WRAPS[(sampler['wrapS'] as number | undefined) ?? 10497]!, WRAPS[(sampler['wrapT'] as number | undefined) ?? 10497]!];
  return ws === wt ? ws : [ws, wt];
}
const close = (a: JsonValue | undefined, b: number): boolean => typeof a === 'number' && Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
const pairClose = (a: JsonValue | undefined, b: [number, number]): boolean => Array.isArray(a) && a.length === 2 && close(a[0], b[0]) && close(a[1], b[1]);

function importEntry(reply: JsonObject): JsonObject {
  const e = arr(reply['imports'], 'the view: imports').map((x, i) => obj(x, `imports[${i}]`)).find((x) => x['item'] === ASSET);
  return obj(e, `the view's imports entry for ${ASSET}`);
}
const listed = (v: JsonValue | undefined, what: string): { material: JsonValue; input: JsonValue }[] => arr(v, what).map((d, i) => obj(d, `${what}[${i}]`) as { material: JsonValue; input: JsonValue });

function reportFailures(f: Fetched, probe: JsonObject, entry: JsonObject, store: string): string[] {
  const g = f.gltf; const failures: string[] = [];
  const p = obj(arr(probe['probes'], 'the probe: probes')[0], 'the probe entry');
  if (p['code'] !== undefined) return [`${f.pin.name} was refused at import: ${shown(p)}`];
  const kept = listed(p['kept'], 'the probe: kept'); const dropped = listed(p['dropped'], 'the probe: dropped');
  const has = (rows: { material: JsonValue; input: JsonValue }[], i: number, input: string): boolean => rows.some((r) => r.material === i && r.input === input);
  const params = new Map(arr(entry['materials'], 'the import: materials').map((m, k) => { const o = obj(m, `materials[${k}]`); return [o['index'] as number, obj(o['params'], `materials[${k}].params`)]; }));
  list(g, 'materials').forEach((raw, i) => {
    const m = raw as Material; const at = `material ${i} (${String(m['name'])})`;
    for (const core of CORE_MAPS) {
      const r = core.ref(m);
      if (!r) continue;
      if (!has(kept, i, core.input) || has(dropped, i, core.input)) failures.push(`${at}: ${core.input} isn't kept (kept: ${has(kept, i, core.input)}, dropped: ${has(dropped, i, core.input)})`);
      const got = core.field(params.get(i) ?? {});
      if (!isObject(got)) { failures.push(`${at}: ${core.name} is missing from the import, got ${shown(got)}`); continue; }
      const t = r.extensions?.KHR_texture_transform ?? {};
      const want = {
        sha256: sha256(imageBytes(g, sourceOf(g, r))), uv: uvSet(r) === 1 ? 'uv1' : 'uv0', wrap: wrapOf(g, r),
        offset: t.offset ?? [0, 0], scale: t.scale ?? [1, 1], rotation: deg(t.rotation ?? 0),
      };
      const tr = isObject(got['transform']) ? got['transform'] : {};
      if (got['sha256'] !== want.sha256) failures.push(`${at}: ${core.name}.sha256 is ${shown(got['sha256'])}, the image's bytes hash to ${want.sha256}`);
      if (got['uv'] !== want.uv) failures.push(`${at}: ${core.name}.uv is ${shown(got['uv'])}, the file's texCoord gives ${want.uv}`);
      if (JSON.stringify(got['wrap']) !== JSON.stringify(want.wrap)) failures.push(`${at}: ${core.name}.wrap is ${shown(got['wrap'])}, the file's sampler gives ${shown(want.wrap)}`);
      if (!pairClose(tr['offset'], want.offset) || !pairClose(tr['scale'], want.scale) || !close(tr['rotation'], want.rotation)) {
        failures.push(`${at}: ${core.name}.transform is ${shown(tr)}, the file's KHR_texture_transform gives offset ${shown(want.offset)}, scale ${shown(want.scale)}, rotation ${want.rotation}°`);
      }
    }
    for (const [ext, body] of Object.entries(m.extensions ?? {})) {
      for (const [key, v] of Object.entries(body)) {
        if (!(typeof v === 'object' && v !== null && typeof (v as { index?: unknown }).index === 'number')) continue;
        const input = `${ext}/${key}`;
        if (!has(kept, i, input) && !has(dropped, i, input)) failures.push(`${at}: ${input} is neither kept nor listed in dropped`);
      }
    }
  });
  const stored = arr(entry['textures'], 'the import: textures').map((t, k) => obj(t, `textures[${k}]`));
  list(g, 'images').forEach((_, i) => {
    const s = sha256(imageBytes(g, i));
    const row = stored.find((t) => t['sha256'] === s);
    if (!row) failures.push(`image ${i}: no texture of the import is stored by its hash ${s}`);
    else if (JSON.stringify(row['license']) !== JSON.stringify(f.pin.license)) failures.push(`image ${i}: stored with license ${shown(row['license'])}, not the asset's ${shown(f.pin.license)}`);
    const file = join(store, s.slice(0, 2), s.slice(2));
    if (!existsSync(file) || sha256(readFileSync(file)) !== s) failures.push(`image ${i}: the store holds no file named by its hash at ${s.slice(0, 2)}/${s.slice(2)}`);
  });
  return failures;
}

function drawnFailures(f: Fetched, linear: Linear, ids: Ids): string[] {
  const g = f.gltf; const tr = traceable(g); const idOf = importIds(g); const failures: string[] = [];
  for (const { row, ref } of DRAWN_CELLS) for (const cell of ['UV0', 'UV1', 'Sample']) {
    const name = `${row}${cell}`;
    const ni = nodeNamed(g, name);
    const mi = (list(g, 'meshes')[list(g, 'nodes')[ni]!['mesh'] as number]!['primitives'] as { material: number }[])[0]!.material;
    const r = ref(list(g, 'materials')[mi] as Material)!;
    const texture = { image: decodePng(imageBytes(g, sourceOf(g, r))), srgb: true };
    const id = `${ASSET}#${idOf.get(ni)}`;
    let judged = 0; let off = 0; let worst = 0; let where = '';
    for (let y = 2; y < VIEW.size[1] - 2; y++) for (let x = 2; x < VIEW.size[0] - 2; x++) {
      if (ids.at(x, y) !== id || ![[-2, -2], [2, -2], [-2, 2], [2, 2], [0, -2], [0, 2], [-2, 0], [2, 0]].every(([dx, dy]) => ids.at(x + dx!, y + dy!) === id)) continue;
      const h = trace(tr, orthoPoint(VIEW, x + 0.5, y + 0.5, 1000), [0, 0, -1], (hh) => hh.front);
      if (!h || h.tri.node !== ni) continue;
      const [u, v] = transformed(r, h.uv[uvSet(r)]!);
      const want = sampleTexture(texture, u, v);
      const got = linear.at(x, y);
      const by = Math.max(...[0, 1, 2].map((c) => Math.abs(got[c]! - want[c]!)));
      judged++;
      if (by > TOLERANCE) off++;
      if (by > worst) { worst = by; where = `(${x}, ${y}): drawn ${got.map((c) => c.toFixed(4)).join(', ')}, the texel at the transformed uv (${u.toFixed(4)}, ${v.toFixed(4)}) ${want.map((c) => c.toFixed(4)).join(', ')}`; }
    }
    if (judged < 1000) failures.push(`${name}: only ${judged} pixels lie 2 px inside it; is it drawn where the file puts it?`);
    if (off > 0) failures.push(`${name} (material ${mi}, uv${uvSet(r)}): ${off} of ${judged} pixels are off its texture at the file's KHR_texture_transform by more than ${TOLERANCE}, worst at ${where}`);
  }
  return failures;
}

describe(`${AC3} TextureTransformMultiTest`, () => {
  it(`${AC3} the licensed TextureTransformMultiTest keeps each texture map with its texCoord set, UV transform and wrap and draws it so, lists each texture it doesn't draw in dropped, and stores each image by hash with its license`, async () => {
    requireMetal();
    const out = dir();
    const store = join(out, 'store');
    const f = await fetchByHash(TEXTURE_TRANSFORM_MULTI, out);
    const { probe, drawn } = drawSample(bin(), out, f, VIEW, { sky: DARK_SKY }, ['linear', 'ids'], undefined, { store });
    const linear = readLinear(out, drawn.frame.linear, VIEW.size, 'TextureTransformMultiTest: linear');
    const ids = readIds(out, drawn.frame, 'TextureTransformMultiTest: ids');
    none([...reportFailures(f, probe, importEntry(drawn.reply), store), ...drawnFailures(f, linear, ids)], 'TextureTransformMultiTest imported and drawn with no light');
  }, RUN_TIMEOUT);
});
