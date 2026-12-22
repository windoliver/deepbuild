import { createHash } from 'node:crypto';
import { decodePng, type Pixels } from '../../1986/images.ts';
import { accessorValues, readGlb, worldMatrix, type Gltf, type M4 } from '../../434/export/helpers.ts';

export const ATTRIBUTES = ['position', 'normal', 'uv0', 'color'] as const;
export type Attribute = (typeof ATTRIBUTES)[number];
export const STEP = { position: 1e-4, normal: 1e-2, uv0: 1e-5 };

export interface AttributeHash { hash: string; triangles: string[] }
export type AttributeHashes = Record<Attribute, AttributeHash>;

interface Corner { position: string; normal: string; uv0: string; color: string }
interface TextureRef { index: number; texCoord?: number }
interface MaterialJson { pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: TextureRef } }
interface ImageJson { bufferView?: number; uri?: string; mimeType?: string }
interface GltfMore { materials?: MaterialJson[]; textures?: { source?: number }[]; images?: ImageJson[]; scenes?: { nodes?: number[] }[]; scene?: number }

const onStep = (v: number, step: number): number => Math.round(v / step) + 0;
const srgbToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linearToSrgb = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const unit = (v: number): number => Math.min(1, Math.max(0, v));
const eightBitSrgb = (rgba: number[]): number[] => [...rgba.slice(0, 3).map((c) => Math.round(linearToSrgb(unit(c)) * 255)), Math.round(unit(rgba[3]!) * 255)];

function rows(values: number[], width: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < values.length; i += width) out.push(values.slice(i, i + width));
  return out;
}
function attributeRows(g: Gltf, accessor: number | undefined): number[][] | undefined {
  if (accessor === undefined) return undefined;
  const a = g.json.accessors![accessor]!;
  return rows(accessorValues(g, accessor), { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type] ?? 1);
}
const transformPoint = (m: M4, p: number[]): number[] => [0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!);
function transformNormal(m: M4, n: number[]): number[] {
  const a = (r: number, c: number): number => m[c * 4 + r]!;
  const minor = (r: number, c: number): number => {
    const [r0, r1] = [0, 1, 2].filter((k) => k !== r);
    const [c0, c1] = [0, 1, 2].filter((k) => k !== c);
    return a(r0!, c0!) * a(r1!, c1!) - a(r0!, c1!) * a(r1!, c0!);
  };
  const cofactor = (r: number, c: number): number => ((r + c) % 2 ? -1 : 1) * minor(r, c);
  const det = a(0, 0) * cofactor(0, 0) + a(0, 1) * cofactor(0, 1) + a(0, 2) * cofactor(0, 2);
  const turned = [0, 1, 2].map((r) => Math.sign(det) * (cofactor(r, 0) * n[0]! + cofactor(r, 1) * n[1]! + cofactor(r, 2) * n[2]!));
  const length = Math.hypot(turned[0]!, turned[1]!, turned[2]!);
  return turned.map((v) => v / length);
}

function imageBytes(g: Gltf, image: ImageJson, what: string): Buffer {
  if (image.bufferView !== undefined) {
    const view = g.json.bufferViews![image.bufferView]!;
    return g.bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  }
  const data = /^data:[^;,]*;base64,(.*)$/.exec(image.uri ?? '');
  if (!data) throw Error(`${what}: its base color map ${image.uri ?? '(no uri)'} isn't held inside the .glb`);
  return Buffer.from(data[1]!, 'base64');
}
function sampleNearest(map: Pixels, uv: number[]): number[] {
  const wrap = (t: number): number => t - Math.floor(t);
  const x = Math.min(map.width - 1, Math.floor(wrap(uv[0]!) * map.width));
  const y = Math.min(map.height - 1, Math.floor(wrap(uv[1]!) * map.height));
  const max = map.depth === 16 ? 65535 : 255;
  const at = (y * map.width + x) * 4;
  return [0, 1, 2].map((c) => srgbToLinear(map.rgba[at + c]! / max)).concat(map.rgba[at + 3]! / max);
}

function sceneNodes(g: Gltf): number[] {
  const more = g.json as GltfMore;
  const children = new Set((g.json.nodes ?? []).flatMap((n) => n.children ?? []));
  const roots = more.scenes?.[more.scene ?? 0]?.nodes ?? (g.json.nodes ?? []).map((_, i) => i).filter((i) => !children.has(i));
  const out: number[] = [];
  const visit = (i: number): void => { out.push(i); for (const c of g.json.nodes![i]!.children ?? []) visit(c); };
  roots.forEach(visit);
  return out;
}

function trianglesOf(g: Gltf, what: string): Corner[][] {
  const more = g.json as GltfMore;
  const maps = new Map<number, Pixels>();
  const mapOf = (texture: number): Pixels => {
    const image = more.textures?.[texture]?.source;
    if (image === undefined || !more.images?.[image]) throw Error(`${what}: texture ${texture} names no image`);
    if (!maps.has(image)) maps.set(image, decodePng(imageBytes(g, more.images[image]!, what)));
    return maps.get(image)!;
  };
  const triangles: Corner[][] = [];
  for (const nodeIndex of sceneNodes(g)) {
    const node = g.json.nodes![nodeIndex]!;
    if (node.mesh === undefined) continue;
    const world = worldMatrix(g, nodeIndex);
    for (const p of g.json.meshes![node.mesh]!.primitives) {
      if ((p.mode ?? 4) !== 4) continue;
      const positions = attributeRows(g, p.attributes['POSITION'])!;
      const normals = attributeRows(g, p.attributes['NORMAL']);
      const uv = (set: number): number[][] | undefined => attributeRows(g, p.attributes[`TEXCOORD_${set}`]);
      const colors = attributeRows(g, p.attributes['COLOR_0']);
      const material = p.material === undefined ? undefined : more.materials?.[p.material];
      const factor = material?.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
      const texture = material?.pbrMetallicRoughness?.baseColorTexture;
      const textureUv = texture ? uv(texture.texCoord ?? 0) : undefined;
      const uv0 = uv(0);
      const corner = (i: number): Corner => {
        const at = transformPoint(world, positions[i]!);
        const position = at.map((v) => onStep(v, STEP.position)).join(',');
        const n = normals ? transformNormal(world, normals[i]!).map((v) => onStep(v, STEP.normal)).join(',') : 'none';
        const t = (uv0?.[i] ?? [0, 0]).map((v) => onStep(v, STEP.uv0)).join(',');
        const texel = texture ? sampleNearest(mapOf(texture.index), textureUv?.[i] ?? [0, 0]) : [1, 1, 1, 1];
        const rgba = factor.map((v, k) => v * texel[k]! * (colors?.[i]![k] ?? 1));
        return { position, normal: `${position}|${n}`, uv0: `${position}|${t}`, color: `${position}|${eightBitSrgb(rgba).join(',')}` };
      };
      const indices = p.indices === undefined ? positions.map((_, i) => i) : accessorValues(g, p.indices);
      for (let k = 0; k + 2 < indices.length; k += 3) triangles.push([corner(indices[k]!), corner(indices[k + 1]!), corner(indices[k + 2]!)]);
    }
  }
  return triangles;
}

const firstTurn = (keys: string[]): string => [0, 1, 2].map((r) => [0, 1, 2].map((k) => keys[(r + k) % 3]).join(' ')).sort()[0]!;
const byBytes = (a: string, b: string): number => Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));

export function attributeHashes(bytes: Buffer, what: string): AttributeHashes {
  const triangles = trianglesOf(readGlb(bytes, what), what);
  const hashOf = (attribute: Attribute): AttributeHash => {
    const lines = triangles.map((t) => firstTurn(t.map((c) => c[attribute]))).sort(byBytes);
    return { hash: createHash('sha256').update(lines.join('\n')).digest('hex'), triangles: lines };
  };
  return { position: hashOf('position'), normal: hashOf('normal'), uv0: hashOf('uv0'), color: hashOf('color') };
}

export function firstUnmatched(have: string[], want: string[]): string | undefined {
  const left = new Map<string, number>();
  for (const t of have) left.set(t, (left.get(t) ?? 0) + 1);
  for (const t of want) {
    const n = left.get(t) ?? 0;
    if (n === 0) return t;
    left.set(t, n - 1);
  }
  return undefined;
}
