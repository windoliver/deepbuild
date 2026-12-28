import { CLOTH, CLOTH_RATE, clothAt, type Pose, type V3 } from './fixtures.ts';

export interface ImportedMesh { name: string; points: V3[] }
export interface Sample { t: number; meshes: ImportedMesh[] }

const meshesOf = (sample: Sample, item: string): ImportedMesh[] => sample.meshes.filter((m) => m.name === item || m.name.startsWith(`${item}#`));
const apart = (a: number[], b: number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const millimetres = (m: number): string => `${(1000 * m).toFixed(3)} mm`;

function vertexOrigins(imported: V3[], source: V3[], within: number): { origins: number[]; failures: string[] } {
  const origins = imported.map((p) => source.reduce((best, q, k) => (apart(p, q) < apart(p, source[best]!) ? k : best), 0));
  const astray = imported.flatMap((p, k) => (apart(p, source[origins[k]!]!) > within ? [`imported vertex ${k} starts ${millimetres(apart(p, source[origins[k]!]!))} from the nearest source vertex`] : []));
  const missing = source.flatMap((q, k) => (origins.some((o) => apart(source[o]!, q) === 0) ? [] : [`source vertex ${k} isn't in the imported file`]));
  return { origins, failures: [...astray, ...missing] };
}

function worstOf(points: V3[], source: V3[], origins: number[]): { vertex: number; off: number } {
  if (points.length !== origins.length) return { vertex: 0, off: Infinity };
  return points.reduce((worst, p, v) => { const off = apart(p, source[origins[v]!]!); return off > worst.off ? { vertex: origins[v]!, off } : worst; }, { vertex: 0, off: 0 });
}

export function clothFailures([start, ...played]: Sample[], frames: number[], bake: V3[][], limit: number): string[] {
  const pointsAt = (s: Sample): V3[] => meshesOf(s, CLOTH).flatMap((m) => m.points);
  if (pointsAt(start!).length === 0) return [`the imported file holds no mesh of ${CLOTH}: ${start!.meshes.map((m) => m.name).join(', ') || 'no mesh at all'}`];
  const { origins, failures } = vertexOrigins(pointsAt(start!), bake[0]!, limit);
  played.forEach((sample, k) => {
    const frame = frames[k]!;
    const { vertex, off } = worstOf(pointsAt(sample), clothAt(bake, frame), origins);
    if (!(off <= limit)) failures.push(`${Number.isInteger(frame) ? 'frame' : 'between frames, at'} ${frame} (${(frame / CLOTH_RATE).toFixed(4)} s): vertex ${vertex} is ${millimetres(off)} from the source's`);
  });
  return failures;
}

export interface Placed { id: string; vertices: V3[]; poses: Pose[] }
function placedAt(vertices: V3[], { pos, rot }: Pose): V3[] {
  const [x, y, z, w] = rot as [number, number, number, number];
  return vertices.map((p) => {
    const t = [2 * (y * p[2] - z * p[1]), 2 * (z * p[0] - x * p[2]), 2 * (x * p[1] - y * p[0])] as V3;
    return [p[0] + w * t[0] + y * t[2] - z * t[1] + pos[0]!, p[1] + w * t[1] + z * t[0] - x * t[2] + pos[1]!, p[2] + w * t[2] + x * t[1] - y * t[0] + pos[2]!];
  });
}
export function debrisFailures([start, ...played]: Sample[], frames: number[], pieces: Placed[], limit: number): string[] {
  return pieces.flatMap(({ id, vertices, poses }) => {
    const held = meshesOf(start!, id);
    if (held.length !== 1) return [`${id} is imported as ${held.length} mesh objects, not one: ${start!.meshes.map((m) => m.name).join(', ') || 'no mesh at all'}`];
    const { origins, failures } = vertexOrigins(held[0]!.points, placedAt(vertices, poses[0]!), limit);
    played.forEach((sample, k) => {
      const { vertex, off } = worstOf(meshesOf(sample, id).flatMap((m) => m.points), placedAt(vertices, poses[frames[k]!]!), origins);
      if (!(off <= limit)) failures.push(`${id} at frame ${frames[k]}: vertex ${vertex} is ${millimetres(off)} from the physics bake's`);
    });
    return failures;
  });
}

export interface Reading { what: string; ms: number; limitMs: number; peakBytes: number | null; limitBytes: number | null }
export interface Conditions { machine: { status: string; reason?: string }; idle: number | null }
export interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; reason: string }
export function judged(readings: Reading[], { machine, idle }: Conditions): Judged {
  const heavy = readings.filter((r) => r.limitBytes !== null && r.peakBytes !== null && r.peakBytes >= r.limitBytes);
  if (heavy.length) return { status: 'FAIL', reason: heavy.map((r) => `${r.what} peaked at ${(r.peakBytes! / 1e6).toFixed(0)} MB, not under ${r.limitBytes! / 1e6} MB`).join('; ') };
  if (machine.status !== 'PASS') return { status: 'INCONCLUSIVE', reason: machine.reason ?? 'off the reference Macs' };
  if (idle === null || idle < 1000) return { status: 'INCONCLUSIVE', reason: `the readings left ${idle === null ? 'an unread number of' : (idle / 1000).toFixed(2)} cores idle, under one, so the machine was loaded` };
  const unread = readings.filter((r) => r.limitBytes !== null && r.peakBytes === null);
  if (unread.length) return { status: 'INCONCLUSIVE', reason: `the peak memory of ${unread.map((r) => r.what).join(' and ')} wasn't read` };
  const slow = readings.filter((r) => !(r.ms < r.limitMs));
  if (slow.length) return { status: 'FAIL', reason: slow.map((r) => `${r.what} took ${r.ms.toFixed(0)} ms, not under ${r.limitMs.toFixed(0)} ms`).join('; ') };
  return { status: 'PASS', reason: 'every reading is under its limit' };
}
