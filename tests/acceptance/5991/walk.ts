import { createHash } from 'node:crypto';
import { expect } from 'vitest';
import { BLOCK, CROSSED, CROSSING_WIDTH, HALF_ROAD, KERB, STREETS, type Street } from './fixtures.ts';
import { obj, type JsonObject, type V3 } from './helpers.ts';

export interface Walk { base64: string; tags: string[]; nodes: { polygon: V3[]; tags: string[] }[]; links: { a: number; b: number }[] }
export function walkOf(road: JsonObject): Walk {
  const walk = obj(road['walk'], 'the road\'s walk graph');
  const base64 = String(walk['bytes']);
  const bytes = Buffer.from(base64, 'base64');
  expect(createHash('sha256').update(bytes).digest('hex'), 'the walk graph is named by its bytes\' hash').toBe(walk['sha256']);
  expect([bytes.toString('latin1', 0, 4), bytes.readUInt32LE(4), bytes.readUInt32LE(8)], 'the walk graph is a nav.graph@2 in mesh form').toEqual(['NAVG', 2, 1]);
  let at = 64;
  const u32 = (): number => { at += 4; return bytes.readUInt32LE(at - 4); };
  const f32 = (): number => { at += 4; return bytes.readFloatLE(at - 4); };
  const [nodeCount, linkCount, tagCount] = [u32(), u32(), u32()];
  const tags = Array.from({ length: tagCount }, () => { at += 32; return bytes.toString('utf8', at - 32, at).replace(/\0+$/, ''); });
  const nodes = Array.from({ length: nodeCount }, () => {
    f32();
    const polygon = Array.from({ length: u32() }, (): V3 => [f32(), f32(), f32()]);
    const bits = u32();
    return { polygon, tags: tags.filter((_, k) => bits & (1 << k)) };
  });
  const links = Array.from({ length: linkCount }, () => { const l = { a: u32(), b: u32() }; at += 16; return l; });
  expect(at, 'the walk graph\'s bytes end with its links').toBe(bytes.length);
  return { base64, tags, nodes, links };
}

const centreOf = (p: V3[]): V3 => [0, 1, 2].map((k) => p.reduce((s, v) => s + v[k]!, 0) / p.length) as V3;
const said = (p: V3): string => `(${p.map((v) => v.toFixed(2)).join(', ')})`;
function besideStreet(s: Street, p: V3): { along: number; across: number } {
  const down = s.from[0] === s.to[0];
  const [u, v] = down ? [p[2], p[0]] : [p[0], p[2]];
  const [from, line] = down ? [s.from[2], s.from[0]] : [s.from[0], s.from[2]];
  return { along: u - from, across: Math.abs(v - line) };
}
const overRoad = (p: V3): boolean => STREETS.some((s) => { const b = besideStreet(s, p); return b.along > 0 && b.along < BLOCK && b.across < HALF_ROAD - 0.01; });
const onCrossing = (p: V3): boolean => STREETS.filter((s) => CROSSED.includes(s.id)).some((s) => { const b = besideStreet(s, p); return Math.abs(b.along - BLOCK / 2) <= CROSSING_WIDTH / 2 + 0.01 && b.across <= HALF_ROAD + KERB.width + 0.01; });
function shareEdge(p: V3[], q: V3[]): boolean {
  return p.some((a, i) => {
    const b = p[(i + 1) % p.length]!;
    const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
    const l = Math.hypot(dx, dz);
    if (l < 0.01) return false;
    const on = (v: V3): { k: number; off: number } => ({ k: ((v[0] - a[0]) * dx + (v[2] - a[2]) * dz) / l, off: Math.abs((v[0] - a[0]) * dz - (v[2] - a[2]) * dx) / l });
    return q.some((c, j) => {
      const [e, f] = [on(c), on(q[(j + 1) % q.length]!)];
      return e.off <= 0.01 && f.off <= 0.01 && Math.min(l, Math.max(e.k, f.k)) - Math.max(0, Math.min(e.k, f.k)) > 0.01;
    });
  });
}
export function walkFaults(w: Walk): string[] {
  const inward = (p: V3[]): V3[] => { const c = centreOf(p); return [c, ...p.map((v): V3 => [v[0] + 0.1 * (c[0] - v[0]), v[1], v[2] + 0.1 * (c[2] - v[2])])]; };
  const name = (n: number): string => `node ${n} at ${said(centreOf(w.nodes[n]!.polygon))}`;
  return [
    ...w.nodes.flatMap((n, k) => (n.tags.length === 1 && ['pavement', 'crossing'].includes(n.tags[0]!) ? [] : [`${name(k)} is tagged ${n.tags.join(' and ') || 'nothing'}`])),
    ...w.nodes.flatMap((n, k) => (n.tags[0] === 'pavement' && inward(n.polygon).some(overRoad) ? [`${name(k)} is a pavement over a carriageway`] : [])),
    ...w.nodes.flatMap((n, k) => (n.tags[0] === 'crossing' && !inward(n.polygon).every(onCrossing) ? [`${name(k)} is a crossing off every crossing the road has`] : [])),
    ...w.links.flatMap((l, k) => (shareEdge(w.nodes[l.a]!.polygon, w.nodes[l.b]!.polygon) ? [] : [`link ${k} from ${name(l.a)} to ${name(l.b)} joins two ${w.nodes[l.a]!.tags[0]}s that share no edge`])),
  ];
}

export interface Footway { at: V3; block: string }
export const FOOTWAYS: Footway[] = STREETS.flatMap((s) => [-1, 1].map((side): Footway => {
  const off = side * (HALF_ROAD + KERB.width + 1);
  const at: V3 = s.from[0] === s.to[0] ? [s.from[0] + off, KERB.height, s.from[2] + BLOCK / 4] : [s.from[0] + BLOCK / 4, KERB.height, s.from[2] + off];
  const [i, j] = [Math.floor(at[0] / BLOCK), Math.floor(at[2] / BLOCK)];
  return { at, block: [i, j].every((v) => v === 0 || v === 1) ? `block ${i},${j}` : 'outside' };
}));
