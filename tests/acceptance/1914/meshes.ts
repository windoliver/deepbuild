import type { OutPrimitive, Unwrapped } from './glb.ts';

type V3 = number[];
const sub = (a: V3, b: V3): V3 => a.map((v, i) => v - b[i]!);
const dot = (a: V3, b: V3): number => a.reduce((s, v, i) => s + v * b[i]!, 0);
const cross = (a: V3, b: V3): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const scale = (a: V3, s: number): V3 => a.map((v) => v * s);
const unit = (a: V3): V3 => scale(a, 1 / Math.hypot(...a));

export const rootNames = (u: Unwrapped): string[] => ((u.gltf.json.scenes?.[u.gltf.json.scene ?? 0]?.nodes ?? []) as number[]).map((n) => String(u.gltf.json.nodes?.[n]?.name));
export const trianglesOf = (prims: OutPrimitive[]): number => prims.reduce((s, p) => s + p.indices.length / 3, 0);

const vertexKey = (p: OutPrimitive, names: string[], v: number): string => names.map((n) => p.attributes[n]!.element(v).toString('hex')).join('|');
export function strangeVertices(level: OutPrimitive[], input: OutPrimitive[], name: string): string[] {
  const found: string[] = [];
  if (level.length !== input.length) return [`${name} has ${level.length} primitives where the input has ${input.length}`];
  level.forEach((p, k) => {
    const names = Object.keys(input[k]!.attributes).sort();
    const lacks = names.filter((n) => !p.attributes[n]);
    if (lacks.length) { found.push(`${name} primitive ${k} lacks ${lacks.join(', ')}`); return; }
    const known = new Set(Array.from({ length: input[k]!.attributes.POSITION!.count }, (_, v) => vertexKey(input[k]!, names, v)));
    const used = new Set(p.indices);
    for (const v of used) if (!known.has(vertexKey(p, names, v)) && found.length < 20) found.push(`${name} primitive ${k} vertex ${v} isn't an input vertex byte for byte`);
  });
  return found;
}

export interface TangentReading { corners: number; judged: number; findings: string[]; handedness: Set<number> }
export function readTangents(mesh: Unwrapped): TangentReading {
  const r: TangentReading = { corners: 0, judged: 0, findings: [], handedness: new Set() };
  const note = (s: string) => { if (r.findings.length < 20) r.findings.push(s); };
  mesh.prims.forEach((prims, item) => prims.forEach((p, k) => {
    const where = `item ${mesh.items[item]!.id} primitive ${k}`;
    const { POSITION: pos, NORMAL: nor, TANGENT: tan, TEXCOORD_1: uv } = p.attributes;
    if (!tan || tan.type !== 'VEC4' || tan.componentType !== 5126) { note(`${where} has no FLOAT VEC4 TANGENT`); return; }
    if (!nor) { note(`${where} has no NORMAL`); return; }
    if (!uv || !pos) { note(`${where} has no TEXCOORD_1 or POSITION`); return; }
    const expected = new Map<number, V3[]>();
    const frames: { v: number; t: V3; bv: V3; n: V3 }[] = [];
    for (let f = 0; f + 2 < p.indices.length; f += 3) {
      const c = p.indices.slice(f, f + 3);
      const [p0, p1, p2] = c.map((v) => pos.numbers(v));
      const [u0, u1, u2] = c.map((v) => uv.numbers(v));
      const e1 = sub(p1!, p0!); const e2 = sub(p2!, p0!);
      const du1 = u1![0]! - u0![0]!; const dv1 = u1![1]! - u0![1]!; const du2 = u2![0]! - u0![0]!; const dv2 = u2![1]! - u0![1]!;
      const det = du1 * dv2 - du2 * dv1;
      const n = unit(cross(e1, e2));
      const dpdu = scale(sub(scale(e1, dv2), scale(e2, dv1)), 1 / det);
      const dpdv = scale(sub(scale(e2, du1), scale(e1, du2)), 1 / det);
      const t = unit(sub(dpdu, scale(n, dot(dpdu, n))));
      for (const v of c) { expected.set(v, [...(expected.get(v) ?? []), t]); frames.push({ v, t, bv: dpdv, n }); }
    }
    for (const { v, t, bv, n } of frames) {
      r.corners++;
      const [x, y, z, w] = tan.numbers(v) as [number, number, number, number];
      const got = [x, y, z];
      const at = `${where} vertex ${v}`;
      if (Math.abs(Math.hypot(...got) - 1) > 1e-3) note(`${at}: the tangent's length is ${Math.hypot(...got)}`);
      if (Math.abs(dot(got, nor.numbers(v))) > 1e-3) note(`${at}: the tangent isn't orthogonal to its normal`);
      if (Math.abs(dot(nor.numbers(v), n) - 1) > 1e-4) note(`${at}: the normal isn't its flat face's`);
      if (w !== 1 && w !== -1) { note(`${at}: w is ${w}`); continue; }
      r.handedness.add(w * Math.sign(dot(cross(nor.numbers(v), got), bv)));
      const all = expected.get(v)!;
      if (all.some((e) => Math.acos(Math.min(1, dot(e, all[0]!))) > 1e-6)) continue;
      r.judged++;
      const angle = (Math.acos(Math.min(1, Math.max(-1, dot(unit(got), t)))) * 180) / Math.PI;
      if (angle > 0.1) note(`${at}: the tangent is ${angle.toFixed(3)}° off its face's ∂position/∂u`);
    }
  }));
  return r;
}
