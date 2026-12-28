import { createHash } from 'node:crypto';
import { readLwo, readMdd, readVtk } from './formats.ts';
import { GlbWriter, readGlb, rows, sub, type Json, type Vec3 } from './glb.ts';

export interface Converted { mesh: Buffer; receipt: Buffer }
export type Convert = (params: Json, inputs: Json) => Converted;

const kept = (kind: string, path: string, why: string): Json => ({ path, kind, state: 'kept', why });
const receipt = (body: Json): Buffer => Buffer.from(`${JSON.stringify(body)}\n`);
const flipZ = (v: Vec3): Vec3 => [v[0], v[1], -v[2]];
const fromB64 = (v: unknown): Buffer => Buffer.from(typeof v === 'string' ? v : '', 'base64');
const fan = (ring: number[]): number[] => ring.slice(1, -1).flatMap((_, k) => [ring[0]!, ring[k + 1]!, ring[k + 2]!]);

function lwo(keepClockwise: boolean): Convert {
  return (_params, inputs) => {
    const source = readLwo(fromB64(inputs.file));
    const g = new GlbWriter();
    g.json.materials = source.surfaces.map((s) => ({ name: s.name, pbrMetallicRoughness: { baseColorFactor: [...s.color, 1], metallicFactor: 0, roughnessFactor: 1 } }));
    const contents: Json[] = [];
    for (const layer of source.layers) {
      const name = layer.name || `layer ${layer.number}`;
      const position = g.floats(layer.points.flatMap(flipZ), 'VEC3', 34962);
      const primitives = source.surfaces.flatMap((s, material) => {
        const order = layer.polygons.filter((p) => p.surface === s.name).flatMap((p) => fan(keepClockwise ? p.points : [...p.points].reverse()));
        return order.length ? [{ attributes: { POSITION: position }, indices: g.indices(order), material, mode: 4 }] : [];
      });
      g.node(name, { primitives });
      contents.push(kept('object', name, `the layer ${layer.number}, its ${layer.polygons.length} polygons fanned to triangles`));
    }
    for (const s of source.surfaces) contents.push(kept('material', s.name, 'the surface, its base colour'));
    return { mesh: g.bytes(), receipt: receipt({ contents }) };
  };
}

function mdd(reverse: boolean): Convert {
  return (params, inputs) => {
    const onto = (Array.isArray(inputs.onto) ? inputs.onto : []).map(fromB64).find((b: Buffer) => createHash('sha256').update(b).digest('hex') === params.onto);
    if (!onto) throw Error(`no onto input has the sha256 ${params.onto} that params.onto names`);
    const cache = readMdd(fromB64(inputs.file));
    const source = readGlb(onto);
    const nodeAt = (source.json.nodes as Json[]).findIndex((n) => n.mesh !== undefined);
    const node = source.json.nodes[nodeAt] as Json | undefined;
    const prims = (node ? source.json.meshes[node.mesh].primitives : []) as Json[];
    if (prims.length !== 1) throw Error(`the onto mesh holds ${prims.length} primitives, and this convert moves one`);
    const base = rows(source, prims[0]!.attributes.POSITION) as Vec3[];
    const count = cache.frames.length;
    if (cache.frames[0]!.length !== base.length) throw Error(`the file moves ${cache.frames[0]!.length} points and the onto mesh holds ${base.length} vertices`);
    const g = new GlbWriter();
    const targets = cache.frames.map((_, f) => ({ POSITION: g.floats(cache.frames[reverse ? count - 1 - f : f]!.flatMap((p, i) => sub(flipZ(p), base[i]!)), 'VEC3', 34962) }));
    const indices = prims[0]!.indices === undefined ? {} : { indices: g.indices(rows(source, prims[0]!.indices).map((r) => r[0]!)) };
    const name = String(node!.name ?? 'mesh');
    g.node(name, { primitives: [{ attributes: { POSITION: g.floats(base.flat(), 'VEC3', 34962) }, ...indices, mode: 4, targets }], weights: new Array(count).fill(0) });
    const input = g.floats(cache.times, 'SCALAR');
    const output = g.floats(cache.times.flatMap((_, key) => cache.times.map((_, w) => (w === key ? 1 : 0))), 'SCALAR');
    g.json.animations = [{ name: 'mdd', samplers: [{ input, output, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: 0, path: 'weights' } }] }];
    return { mesh: g.bytes(), receipt: receipt({ contents: [kept('object', name, 'the onto mesh'), kept('clip', 'mdd', `${count} frames, one morph target each`)] }) };
  };
}

function vtk(unalternated: boolean): Convert {
  return (_params, inputs) => {
    const source = readVtk(fromB64(inputs.file));
    const order = source.cells.flatMap((c) => {
      if (c.section === 'POLYGONS') return fan(c.points);
      if (c.section !== 'TRIANGLE_STRIPS') return [];
      return c.points.slice(2).flatMap((_, k) => (k % 2 && !unalternated ? [c.points[k + 1]!, c.points[k]!, c.points[k + 2]!] : [c.points[k]!, c.points[k + 1]!, c.points[k + 2]!]));
    });
    const g = new GlbWriter();
    const attributes: Json = { POSITION: g.floats(source.points.flat(), 'VEC3', 34962) };
    if (source.normals) attributes.NORMAL = g.floats(source.normals.flatMap((n) => { const l = Math.hypot(...n) || 1; return n.map((v) => v / l); }), 'VEC3', 34962);
    if (source.uvs) attributes.TEXCOORD_0 = g.floats(source.uvs.flatMap(([u, v]) => [u, 1 - v]), 'VEC2', 34962);
    const name = source.title || 'polydata';
    g.node(name, { primitives: [{ attributes, indices: g.indices(order), mode: 4 }] });
    return { mesh: g.bytes(), receipt: receipt({ contents: [kept('object', name, 'the polydata, its polygons and strips as triangles')], dropped: source.dropped }) };
  };
}

export const HONEST = { lwo: lwo(false), mdd: mdd(false), vtk: vtk(false) };
export const PLANTED = { lwo: lwo(true), mdd: mdd(true), vtk: vtk(true) };
