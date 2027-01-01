import { it } from 'vitest';
import { AC, bakeSdf, cellOf, fmt, glbOf, none, sampleField, sha256, tilde, writeReading, type Field, type V3 } from './helpers.ts';

const POINTS = 4096;
const SEGMENTS = 128;
const RINGS = 64;

function unitSphere(): Buffer {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r <= RINGS; r++) {
    const theta = (Math.PI * r) / RINGS;
    for (let s = 0; s < SEGMENTS; s++) {
      const phi = (2 * Math.PI * s) / SEGMENTS;
      positions.push(Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi));
    }
  }
  for (let r = 0; r < RINGS; r++) for (let s = 0; s < SEGMENTS; s++) {
    const a = r * SEGMENTS + s; const b = r * SEGMENTS + ((s + 1) % SEGMENTS); const c = a + SEGMENTS; const d = b + SEGMENTS;
    indices.push(a, b, c, b, d, c);
  }
  return glbOf(positions, indices);
}
function twoMetreBox(): Buffer {
  const positions = [-1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1];
  const indices = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 6, 2, 3, 7, 6, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];
  return glbOf(positions, indices);
}
const sphereSdf = (p: V3): number => Math.hypot(...p) - 1;
function boxSdf(p: V3): number {
  const q = p.map((v) => Math.abs(v) - 1) as V3;
  return Math.hypot(...q.map((v) => Math.max(v, 0))) + Math.min(Math.max(...q), 0);
}

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function mismatches(name: string, glb: Buffer, field: Field, analytic: (p: V3) => number): string[] {
  const problems: string[] = [];
  if (field.report['mesh'] !== sha256(glb)) problems.push(`${name}: the field is keyed by ${String(field.report['mesh'])}, not the mesh's hash ${sha256(glb)}`);
  if (field.n.some((n) => n > 64 || n < 2)) problems.push(`${name}: the field's resolution ${field.n.join(' × ')} is outside 2 to 64 a side`);
  if ([0, 1, 2].some((k) => field.lo[k]! > -1.05 || field.hi[k]! < 1.05)) problems.push(`${name}: the field's bounds ${JSON.stringify(field.lo)} to ${JSON.stringify(field.hi)} do not hold the shape with a margin`);
  if (problems.length > 0) return problems;
  const cell = cellOf(field);
  const limit = Math.sqrt(3) * cell;
  const next = seeded(4015);
  const off: string[] = [];
  let inside = 0; let outside = 0;
  for (let i = 0; i < POINTS; i++) {
    const p = [0, 1, 2].map((k) => {
      const a = field.lo[k]! + cell / 2; const b = field.hi[k]! - cell / 2;
      return a + next() * (b - a);
    }) as V3;
    const want = analytic(p); const got = sampleField(field, p);
    if (want < 0) inside++; else outside++;
    if (!(Math.abs(got - want) <= limit)) off.push(`(${p.map(fmt).join(', ')}): ${fmt(got)} m, not ${fmt(want)} m`);
  }
  if (inside === 0 || outside === 0) problems.push(`${name}: the sampled points are ${inside} inside and ${outside} outside, so the sign goes unchecked`);
  if (off.length > 0) problems.push(`${name}: ${off.length} of ${POINTS} points differ from the analytic distance by more than sqrt(3) × ${fmt(cell)} m = ${fmt(limit)} m, e.g. ${off.slice(0, 5).join('; ')}`);
  return problems;
}

it(`${AC[1]} mesh.sdf@1 bakes a unit sphere and a 2 m box to signed distances within one voxel diagonal of the analytic ones at 4,096 points, and records this machine's output hashes`, () => {
  const sphere = unitSphere(); const box = twoMetreBox();
  const s = bakeSdf(sphere, 32); const b = bakeSdf(box, 32);
  const again = bakeSdf(sphere, 32);
  const problems = [...mismatches('the unit sphere', sphere, s, sphereSdf), ...mismatches('the 2 m box', box, b, boxSdf)];
  if (again.sha !== s.sha) problems.push(`the unit sphere baked twice on one machine hashes ${s.sha} and ${again.sha}`);
  none(problems, 'the baked fields');
  console.log(`wrote ${tilde(writeReading({ sphere: s.sha, box: b.sha }))}`);
}, 1_800_000);
