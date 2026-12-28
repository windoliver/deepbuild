import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DARK_SKY, PLAIN_LOOK, arr, isObject, none, obj, orthoCamera, requireMetal, sessionDoc, sha256, shown, useDir, useGpu, view3dCall, writeJson,
  type JsonObject, type JsonValue,
} from '../428/helpers.ts';
import { imageBytes, list } from '../428/reference.ts';
import { AC3, ASSET, TEXTURE_TRANSFORM_MULTI, fetchByHash, probeCall, probeEntry, runGpu, sceneItem, type Fetched } from './helpers.ts';

const bin = useGpu();
const dir = useDir();

const CORE_MAPS: [field: string, key: string, info: (m: JsonObject) => JsonValue | undefined][] = [
  ['base_color', 'baseColorTexture', (m) => (m['pbrMetallicRoughness'] as JsonObject | undefined)?.['baseColorTexture']],
  ['metallic_roughness', 'metallicRoughnessTexture', (m) => (m['pbrMetallicRoughness'] as JsonObject | undefined)?.['metallicRoughnessTexture']],
  ['emission', 'emissiveTexture', (m) => m['emissiveTexture']],
  ['occlusion', 'occlusionTexture', (m) => m['occlusionTexture']],
  ['normal_map', 'normalTexture', (m) => m['normalTexture']],
];
const WRAPS: Record<number, string> = { 10497: 'repeat', 33071: 'clamp', 33648: 'mirror' };
const CLOSE = 1e-6;

interface Expected { sha256: string; uv: string; offset: number[]; scale: number[]; rotation: number; wrap: [string, string] }

function expectedMap(f: Fetched, info: JsonObject): Expected {
  const g = f.gltf;
  const texture = list(g, 'textures')[info['index'] as number]!;
  const tt = ((info['extensions'] as JsonObject | undefined)?.['KHR_texture_transform'] as JsonObject | undefined) ?? {};
  const sampler = typeof texture['sampler'] === 'number' ? list(g, 'samplers')[texture['sampler']]! : {};
  const wrap = (k: string): string => WRAPS[(sampler[k] as number | undefined) ?? 10497]!;
  return {
    sha256: sha256(imageBytes(g, texture['source'] as number)),
    uv: `uv${(tt['texCoord'] as number | undefined) ?? (info['texCoord'] as number | undefined) ?? 0}`,
    offset: (tt['offset'] as number[] | undefined) ?? [0, 0],
    scale: (tt['scale'] as number[] | undefined) ?? [1, 1],
    rotation: (((tt['rotation'] as number | undefined) ?? 0) * 180) / Math.PI,
    wrap: [wrap('wrapS'), wrap('wrapT')],
  };
}

function referencedTextures(m: JsonObject): { input: string; info: JsonObject; field: string | null }[] {
  const out: { input: string; info: JsonObject; field: string | null }[] = [];
  for (const [field, key, at] of CORE_MAPS) { const info = at(m); if (isObject(info)) out.push({ input: key, info, field }); }
  for (const [name, body] of Object.entries((m['extensions'] as JsonObject | undefined) ?? {})) {
    for (const [key, v] of Object.entries(isObject(body) ? body : {})) if (isObject(v) && typeof v['index'] === 'number') out.push({ input: `${name}/${key}`, info: v, field: null });
  }
  return out;
}

const near = (a: JsonValue | undefined, b: number, tolerance: number): boolean => typeof a === 'number' && Math.abs(a - b) <= tolerance;
const pairNear = (a: JsonValue | undefined, b: number[]): boolean => Array.isArray(a) && a.length === 2 && near(a[0], b[0]!, CLOSE) && near(a[1], b[1]!, CLOSE);

function mapProblems(label: string, actual: JsonValue | undefined, e: Expected): string[] {
  if (!isObject(actual)) return [`${label}: the import holds no map where the file declares one (${shown(actual)})`];
  const t = isObject(actual['transform']) ? actual['transform'] : {};
  const wrap = typeof actual['wrap'] === 'string' ? [actual['wrap'], actual['wrap']] : actual['wrap'];
  const problems: string[] = [];
  if (actual['sha256'] !== e.sha256) problems.push(`${label}: texture ${shown(actual['sha256'])} where the file's image hashes to ${e.sha256}`);
  if (actual['uv'] !== e.uv) problems.push(`${label}: texCoord set ${shown(actual['uv'])} where the file declares ${e.uv}`);
  if (!pairNear(t['offset'], e.offset) || !pairNear(t['scale'], e.scale) || !near(t['rotation'], e.rotation, 1e-4)) {
    problems.push(`${label}: UV transform ${shown(actual['transform'])} where the file declares offset ${shown(e.offset)}, scale ${shown(e.scale)}, rotation ${e.rotation.toFixed(4)}°`);
  }
  if (shown(wrap) !== shown(e.wrap)) problems.push(`${label}: wrap ${shown(actual['wrap'])} where the file's sampler declares ${shown(e.wrap)}`);
  return problems;
}

function storedFiles(store: string): Map<string, string> {
  const found = new Map<string, string>();
  const walk = (d: string): void => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else found.set(relative(store, p).split(sep).join(''), p);
    }
  };
  walk(store);
  return found;
}

function transformFailures(f: Fetched, probe: JsonObject, report: JsonObject, store: string): string[] {
  const failures: string[] = [];
  const g = f.gltf;
  const materials = new Map(arr(report['materials'], 'imports[0].materials').map((v, i) => { const m = obj(v, `imports[0].materials[${i}]`); return [m['index'] as number, m]; }));
  const textures = new Map(arr(report['textures'], 'imports[0].textures').map((v, i) => { const t = obj(v, `imports[0].textures[${i}]`); return [t['sha256'] as string, t]; }));
  const listed = (k: 'kept' | 'dropped') => arr(probe[k], `the probe's ${k}`).map((v, i) => obj(v, `the probe's ${k}[${i}]`));
  const kept = listed('kept');
  const dropped = listed('dropped');
  const stored = storedFiles(store);
  for (const [i, m] of list(g, 'materials').entries()) {
    const name = `${TEXTURE_TRANSFORM_MULTI.name} material ${i} (${String(m['name'])})`;
    const imported = materials.get(i);
    if (!imported) { failures.push(`${name}: the import report holds no material ${i}`); continue; }
    const params = isObject(imported['params']) ? imported['params'] : {};
    const maps = isObject(params['maps']) ? params['maps'] : {};
    const outputs = Object.values(isObject(imported['operator']) && isObject(imported['operator']['outputs']) ? imported['operator']['outputs'] : {}).filter(isObject);
    const declared = referencedTextures(m);
    const declaredCore = new Set(declared.filter((d) => d.field).map((d) => d.field!));
    for (const field of [...Object.keys(maps), ...(params['normal_map'] !== undefined ? ['normal_map'] : [])]) {
      if (!declaredCore.has(field)) failures.push(`${name}: the import holds a ${field} map the file doesn't declare`);
    }
    for (const d of declared) {
      const e = expectedMap(f, d.info);
      if (d.field) failures.push(...mapProblems(`${name} ${d.field}`, d.field === 'normal_map' ? params['normal_map'] : maps[d.field], e));
      const inKept = kept.filter((k) => k['material'] === i && k['input'] === d.input).length;
      const inDropped = dropped.filter((k) => k['material'] === i && k['input'] === d.input).length;
      if (inKept + inDropped !== 1) failures.push(`${name} ${d.input}: listed ${inKept} times in the probe's kept and ${inDropped} times in its dropped, where each texture the file uses is accounted for once`);
      if (!d.field && inKept === 1 && !outputs.some((o) => o['input'] === d.input && o['sha256'] === e.sha256)) failures.push(`${name} ${d.input}: kept, but the material draws no output from it`);
      if (!d.field && inDropped === 1 && outputs.some((o) => o['input'] === d.input)) failures.push(`${name} ${d.input}: listed as dropped, but the material draws it`);
      if (inDropped === 1 && d.field) failures.push(`${name} ${d.input}: its ${d.field} map is listed as dropped`);
      const entry = textures.get(e.sha256);
      if (!entry) failures.push(`${name} ${d.input}: its texture ${e.sha256} isn't in the import's textures`);
      else if (shown(entry['license']) !== shown(TEXTURE_TRANSFORM_MULTI.license)) failures.push(`${name} ${d.input}: its texture ${e.sha256} carries license ${shown(entry['license'])}, not the asset's ${shown(TEXTURE_TRANSFORM_MULTI.license)}`);
      const file = stored.get(e.sha256);
      if (!file) failures.push(`${name} ${d.input}: no file in the store is named by its texture's hash ${e.sha256}`);
      else if (sha256(readFileSync(file)) !== e.sha256) failures.push(`${name} ${d.input}: the store's file named ${e.sha256} doesn't hash to its name`);
    }
  }
  return failures;
}

describe(`${AC3} TextureTransformMultiTest`, () => {
  it(`${AC3} the licensed TextureTransformMultiTest keeps each texture map with its UV transform, texCoord set and wrap, accounts for every texture it doesn't draw in dropped, and stores each texture by hash with its license`, async () => {
    requireMetal();
    const out = dir();
    const f = await fetchByHash(TEXTURE_TRANSFORM_MULTI, out);
    const store = join(out, 'store');
    const size: [number, number] = [64, 64];
    const doc = sessionDoc('ac3-texture-transforms', size, { cam: orthoCamera({ target: [0, 0, 0], viewWidth: 12, size }), sky: DARK_SKY, [ASSET]: sceneItem(f) });
    const view = {
      ...view3dCall({
        doc: writeJson(out, 'ac3-texture-transforms', doc), look: PLAIN_LOOK, size, targets: ['final'], imports: true,
        assets: { [f.pin.sha256]: f.path }, licenses: { [f.pin.sha256]: f.pin.license },
      }),
      store,
    };
    const [probe, reply] = runGpu(bin(), out, [probeCall(f), view]);
    const imports = arr(reply!['imports'], 'the view\'s imports').map((v, i) => obj(v, `imports[${i}]`));
    const report = imports.find((x) => x['item'] === ASSET);
    expect(report, `the view reports ${ASSET}'s import`).toBeDefined();
    none(transformFailures(f, probeEntry(probe!, f), report!, store), 'TextureTransformMultiTest keeps its texture maps and UV transforms, each texture stored by hash with its license');
  }, 1_800_000);
});
