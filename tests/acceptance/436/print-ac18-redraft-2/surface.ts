import { createHash } from 'node:crypto';
import { accessorValues, transformPoint, worldMatrix, type GMaterial, type Gltf, type M4 } from '../../434/export/helpers.ts';
import { decodePng, type Pixels } from '../../1986/images.ts';

interface Corner { position: number[]; normal: number[]; uv0: number[]; color: number[] }
export type Triangle = [Corner, Corner, Corner];
type Attribute = keyof Corner;
type Hashes = Record<Attribute, string>;

const EXACT_WITHIN: Record<Attribute, number> = { position: 1e-5, normal: 1e-3, uv0: 1e-5, color: 1 / 255 };

type TexturedMaterial = GMaterial & { pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: { index: number } } };
type WithImages = { textures?: { source?: number }[]; images?: { bufferView?: number }[] };

const toSrgb = (c: number): number => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const chunksOf = (values: number[], n: number): number[][] => Array.from({ length: values.length / n }, (_, i) => values.slice(i * n, (i + 1) * n));

function baseColorMap(g: Gltf, material: number | undefined): Buffer | undefined {
  const files = g.json as WithImages;
  const texture = (g.json.materials?.[material ?? -1] as TexturedMaterial | undefined)?.pbrMetallicRoughness?.baseColorTexture;
  const view = texture && g.json.bufferViews![files.images![files.textures![texture.index]!.source!]!.bufferView!]!;
  return view && g.bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
}

function texelAt(map: Pixels, uv: number[]): number[] {
  const [x, y] = [[uv[0]!, map.width], [uv[1]!, map.height]].map(([c, size]) => Math.min(size! - 1, Math.floor((c! - Math.floor(c!)) * size!)));
  const at = (y! * map.width + x!) * 4;
  return [0, 1, 2].map((c) => toLinear(map.rgba[at + c]! / (map.depth === 16 ? 65535 : 255)));
}

function turnedNormal(m: M4, n: number[]): number[] {
  const [a, b, c] = [m.slice(0, 3), m.slice(4, 7), m.slice(8, 11)] as [number[], number[], number[]];
  const cross = (p: number[], q: number[]): number[] => [p[1]! * q[2]! - p[2]! * q[1]!, p[2]! * q[0]! - p[0]! * q[2]!, p[0]! * q[1]! - p[1]! * q[0]!];
  const columns = [cross(b, c), cross(c, a), cross(a, b)];
  const v = [0, 1, 2].map((r) => columns.reduce((sum, column, k) => sum + column[r]! * n[k]!, 0));
  const length = Math.hypot(...v);
  return v.map((x) => x / length);
}

export function trianglesOf(g: Gltf): Triangle[] {
  return (g.json.nodes ?? []).flatMap((node, n) => (node.mesh === undefined ? [] : g.json.meshes![node.mesh]!.primitives.flatMap((p) => {
    const world = worldMatrix(g, n);
    const rows = (name: string, width: number): number[][] | undefined => (p.attributes[name] === undefined ? undefined : chunksOf(accessorValues(g, p.attributes[name]!), width));
    const positions = rows('POSITION', 3)!;
    const normals = rows('NORMAL', 3);
    const uvs = rows('TEXCOORD_0', 2);
    const colorAccessor = g.json.accessors![p.attributes['COLOR_0'] ?? -1];
    const colors = colorAccessor && rows('COLOR_0', colorAccessor.type === 'VEC4' ? 4 : 3);
    const factor = g.json.materials?.[p.material ?? -1]?.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
    const file = baseColorMap(g, p.material);
    const map = file && decodePng(file);
    const indices = p.indices === undefined ? positions.map((_, i) => i) : accessorValues(g, p.indices);
    return chunksOf(indices, 3).map((ids) => {
      const middle = uvs && [0, 1].map((k) => ids.reduce((sum, i) => sum + uvs[i]![k]! / 3, 0));
      const texel = map && middle ? texelAt(map, middle) : [1, 1, 1];
      return ids.map((i): Corner => ({
        position: transformPoint(world, positions[i]!),
        normal: normals ? turnedNormal(world, normals[i]!) : [],
        uv0: uvs?.[i] ?? [],
        color: [0, 1, 2].map((k) => toSrgb(factor[k]! * texel[k]! * (colors?.[i]![k] ?? 1))),
      })) as Triangle;
    });
  })));
}

function levelsOf(triangles: Triangle[], attribute: Attribute): number[] {
  const levels: number[] = [];
  for (const v of triangles.flat().flatMap((c) => c[attribute]).sort((a, b) => a - b)) if (levels.length === 0 || v - levels.at(-1)! > EXACT_WITHIN[attribute]) levels.push(v);
  return levels;
}

export function hashesAgainst(source: Triangle[]): (read: Triangle[]) => Hashes {
  const attributes = Object.keys(EXACT_WITHIN) as Attribute[];
  const levels = Object.fromEntries(attributes.map((a) => [a, levelsOf(source, a)])) as Record<Attribute, number[]>;
  const settled = (attribute: Attribute, v: number): number => levels[attribute].find((level) => Math.abs(level - v) <= EXACT_WITHIN[attribute]) ?? v;
  const settledCorner = (c: Corner): Corner => Object.fromEntries(attributes.map((a) => [a, c[a].map((v) => settled(a, v))])) as unknown as Corner;
  const place = (t: Triangle): string => t.map((c) => c.position.join(' ')).join(', ');
  const ordered = (triangles: Triangle[]): Triangle[] => triangles.map((t) => {
    const corners = t.map(settledCorner);
    return [0, 1, 2].map((k) => [corners[k]!, corners[(k + 1) % 3]!, corners[(k + 2) % 3]!] as Triangle).sort((a, b) => (place(a) < place(b) ? -1 : 1))[0]!;
  }).sort((a, b) => (JSON.stringify([place(a), a]) < JSON.stringify([place(b), b]) ? -1 : 1));
  const mapped = new Set(ordered(source).filter((t) => t[0].uv0.length > 0).map(place));
  return (read) => {
    const triangles = ordered(read);
    return Object.fromEntries(attributes.map((a) => {
      const held = a === 'uv0' ? triangles.filter((t) => mapped.has(place(t))) : triangles;
      return [a, createHash('sha256').update(JSON.stringify(held.map((t) => t.map((c) => c[a])))).digest('hex')];
    })) as Hashes;
  };
}
