import { describe, expect, it } from 'vitest';
import {
  DARK_SKY, PLAIN_LOOK, frameAt, framesOf, isObject, none, orthoCamera, px, readIds, readPng, requireMetal, sessionDoc, sun, useDir, useGpu,
  view3dCall, writeJson, type Ids, type JsonObject,
} from '../428/helpers.ts';
import { apply, det, imageBytes, list, orthoProject, worlds, type Image, type Ortho } from '../428/reference.ts';
import { AC4, ASSET, TEXTURE_ENCODING, disk, fetchByHash, importIds, probeCall, probeEntry, runGpu, sceneItem, type Fetched } from './helpers.ts';

const bin = useGpu();
const dir = useDir();

const VIEW: Ortho = { target: [1.75, -1, 0], viewWidth: 13, size: [520, 384] };
const SHARE = 0.9;
const ROWS = ['base color', 'emission', 'metallic-roughness'] as const;
const COLUMNS = ['factors only', '1×1 texture', 'gamma', 'ICC profile'] as const;
type Row = (typeof ROWS)[number];
type Column = (typeof COLUMNS)[number];
interface Sphere { node: number; row: Row; column: Column; centre: [number, number]; radius: number }

function pngChunks(bytes: Buffer): string[] {
  const out: string[] = [];
  for (let o = 8; o + 8 <= bytes.length; o += 12 + bytes.readUInt32BE(o)) out.push(bytes.toString('latin1', o + 4, o + 8));
  return out;
}

function spheres(f: Fetched): Sphere[] {
  const g = f.gltf;
  const world = worlds(g);
  const k = VIEW.size[0] / VIEW.viewWidth;
  const out: Sphere[] = [];
  for (const [node, w] of world) {
    const n = list(g, 'nodes')[node]!;
    if (typeof n['mesh'] !== 'number') continue;
    const prim = (list(g, 'meshes')[n['mesh']]!['primitives'] as JsonObject[])[0]!;
    const m = list(g, 'materials')[prim['material'] as number]!;
    if (m['alphaMode'] === 'MASK') continue;
    const pbr = (m['pbrMetallicRoughness'] as JsonObject | undefined) ?? {};
    const row: Row = pbr['metallicRoughnessTexture'] || pbr['roughnessFactor'] !== undefined ? 'metallic-roughness' : m['emissiveTexture'] || m['emissiveFactor'] ? 'emission' : 'base color';
    const info = row === 'metallic-roughness' ? pbr['metallicRoughnessTexture'] : row === 'emission' ? m['emissiveTexture'] : pbr['baseColorTexture'];
    let column: Column = 'factors only';
    if (isObject(info)) {
      const chunks = pngChunks(imageBytes(g, list(g, 'textures')[info['index'] as number]!['source'] as number));
      column = chunks.includes('gAMA') ? 'gamma' : chunks.includes('iCCP') ? 'ICC profile' : '1×1 texture';
    }
    const position = (prim['attributes'] as JsonObject)['POSITION'] as number;
    const radius = Math.max(...(list(g, 'accessors')[position]!['max'] as number[]).map(Math.abs)) * Math.cbrt(Math.abs(det(w))) * k;
    out.push({ node, row, column, centre: orthoProject(VIEW, apply(w, [0, 0, 0])), radius });
  }
  return out;
}

function encodingFailures(f: Fetched, image: Image, ids: Ids, picked: (node: number) => string): string[] {
  const all = spheres(f);
  const failures: string[] = [];
  for (const row of ROWS) {
    const set = COLUMNS.map((column) => all.find((s) => s.row === row && s.column === column));
    expect(set.every(Boolean), `TextureEncodingTest's ${row} row holds one sphere in each column: ${all.filter((s) => s.row === row).map((s) => s.column).join(', ')}`).toBe(true);
    const [first] = set as Sphere[];
    const offsets = disk(first!.centre[0], first!.centre[1], SHARE * first!.radius).map(([x, y]) => [x - first!.centre[0], y - first!.centre[1]] as const);
    const at = (s: Sphere, ox: number, oy: number): [number, number] => [Math.round(s.centre[0] + ox), Math.round(s.centre[1] + oy)];
    const inside = (s: Sphere, ox: number, oy: number): boolean => {
      const [x, y] = at(s, ox, oy);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (ids.at(x + dx, y + dy) !== picked(s.node)) return false;
      return true;
    };
    const held = offsets.filter(([ox, oy]) => (set as Sphere[]).every((s) => inside(s, ox, oy)));
    if (held.length < offsets.length / 2) {
      failures.push(`TextureEncodingTest row ${row}: only ${held.length} of ${offsets.length} pixels within ${SHARE} of the radius show all four spheres at their places`);
      continue;
    }
    for (let a = 0; a < COLUMNS.length; a++) {
      for (let b = a + 1; b < COLUMNS.length; b++) {
        let worst = { diff: 0, ox: 0, oy: 0, ca: [0, 0, 0], cb: [0, 0, 0] };
        for (const [ox, oy] of held) {
          const ca = px(image, ...at(set[a]!, ox, oy));
          const cb = px(image, ...at(set[b]!, ox, oy));
          const diff = Math.max(...[0, 1, 2].map((c) => Math.abs(ca[c]! - cb[c]!)));
          if (diff > worst.diff) worst = { diff, ox, oy, ca, cb };
        }
        if (worst.diff > 1) {
          failures.push(`TextureEncodingTest row ${row}: column ${COLUMNS[a]} and column ${COLUMNS[b]} differ by ${worst.diff} 8-bit code values at (${worst.ox.toFixed(1)}, ${worst.oy.toFixed(1)}) px from their spheres' centres: (${worst.ca.join(', ')}) and (${worst.cb.join(', ')})`);
        }
      }
    }
  }
  return failures;
}

async function encodingRun(planted?: string): Promise<string[]> {
  const out = dir();
  const f = await fetchByHash(TEXTURE_ENCODING, out);
  const doc = sessionDoc('ac4-texture-encoding', VIEW.size, { cam: orthoCamera(VIEW), sky: DARK_SKY, sun: sun(Math.PI, [0, 0, 0]), [ASSET]: sceneItem(f) });
  const view = view3dCall({
    doc: writeJson(out, 'ac4-texture-encoding', doc), look: PLAIN_LOOK, size: VIEW.size, targets: ['final', 'ids'], imports: true,
    assets: { [f.pin.sha256]: f.path }, licenses: { [f.pin.sha256]: f.pin.license },
  });
  const [probe, reply] = runGpu(bin(), out, [probeCall(f), view], planted);
  const names = importIds(probeEntry(probe!, f), f);
  const frame = frameAt(framesOf(reply!, 'TextureEncodingTest'), 0, 'TextureEncodingTest');
  const failures = encodingFailures(f, readPng(out, frame.final, 'TextureEncodingTest: final'), readIds(out, frame, 'TextureEncodingTest: ids'), (node) => `${ASSET}#${names.get(node) ?? `node ${node}`}`);
  console.log(`${AC4} TextureEncodingTest${planted ? ` --planted ${planted}` : ''}: ${failures.length} failures${failures.map((x) => `\n  ${x}`).join('')}`);
  return failures;
}

const naming = (failures: string[], row: Row, column: Column): boolean => failures.some((x) => x.includes(`row ${row}:`) && x.includes(`column ${column}`));

describe(`${AC4} TextureEncodingTest`, () => {
  it(`${AC4} TextureEncodingTest fetched by hash and never committed: the four models of each row render within one 8-bit code value of each other with tone map none`, async () => {
    requireMetal();
    none(await encodingRun(), 'TextureEncodingTest renders each row alike');
  }, 1_800_000);

  it(`${AC4} a planted importer that decodes the metallic-roughness map from sRGB, or one that applies the image's gamma, fails, naming the row and the column`, async () => {
    requireMetal();
    const fromSrgb = await encodingRun('mr_from_srgb');
    expect(naming(fromSrgb, 'metallic-roughness', '1×1 texture'), `--planted mr_from_srgb: a failure names row metallic-roughness and column 1×1 texture; the failures were:\n  ${fromSrgb.join('\n  ')}`).toBe(true);
    const gamma = await encodingRun('applies_image_gamma');
    for (const row of ROWS) {
      expect(naming(gamma, row, 'gamma'), `--planted applies_image_gamma: a failure names row ${row} and column gamma; the failures were:\n  ${gamma.join('\n  ')}`).toBe(true);
    }
  }, 3_600_000);
});
