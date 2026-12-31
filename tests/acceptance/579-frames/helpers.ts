import { arr, isObject, num, obj, run, scenario, show, str, type JsonObject, type JsonValue } from '../138/helpers.ts';
import { expect } from 'vitest';
import type { Played, Reply } from '../579-sequence/helpers.ts';

export { useEvidence } from '../138/helpers.ts';
export { TIMEOUT, useShows } from '../579/helpers.ts';
export { restart } from '../579-sequence/helpers.ts';

export const CRITERIA = { emptyCell: '#579.a24d2703', topology: '#579.70aaba26' } as const;
export const CLEAN = ['test-seq'];
export const MISSING_AS_EMPTY = ['test-seq', 'test-seq-missing-as-empty'];
export const EMPTY_AS_MISSING = ['test-seq', 'test-seq-empty-as-missing'];
export const MIXES_ON_COUNTS = ['test-seq', 'test-seq-mixes-on-counts'];

export const SIMULATE = 'test.seq.simulate';
export const MESHES = 'test.seq.meshes';
export const FRAMES = 60;
export const EMPTY_FRAME = 20;
export const PART = 'mesh';
export const SEED = 579_008;
export const SEEK_ORDERS = 100;
export const EMPTY = 'empty';

export type Vec3 = [number, number, number];
export interface Mesh { positions: Vec3[]; indices: number[] }
export interface Table { entry: string; key: string; frames: number; interpolate: string; cells: Record<string, string>[]; topology: string[]; paths: { frame: number; part: string }[] }

const SHA256 = /^[0-9a-f]{64}$/;

function tableOf(reply: JsonObject): Table {
  expect(reply['outcome'], `the job committed its sequence: ${show(reply, 2000)}`).toBe('committed');
  const t = obj(reply['table'], 'seq_job.table');
  return {
    entry: str(reply['entry'], 'seq_job.entry'), key: str(reply['key'], 'seq_job.key'),
    frames: num(t['frames'], 'table.frames'), interpolate: str(t['interpolate'], 'table.interpolate'),
    cells: arr(t['cells'], 'table.cells').map((c, i) => Object.fromEntries(Object.entries(obj(c, `table.cells[${i}]`)).map(([k, h]) => [k, str(h, `table.cells[${i}].${k}`)]))),
    topology: arr(t['topology'], 'table.topology').map((h, i) => str(h, `table.topology[${i}]`)),
    paths: arr(reply['paths'], 'seq_job.paths').map((p, i) => {
      const o = obj(p, `seq_job.paths[${i}]`);
      return { frame: num(o['frame'], `paths[${i}].frame`), part: str(o['part'], `paths[${i}].part`) };
    }),
  };
}

export function writeSimulated(bin: string, evidence: string, store: string, missingCells: number[] = []): Table {
  const call: JsonObject = {
    call: 'seq_job', job: SIMULATE, store, frames: FRAMES, frame_rate: [24, 1], parts: [PART], seed: SEED, empty_frames: [EMPTY_FRAME],
    ...(missingCells.length > 0 ? { missing_cells: missingCells } : {}),
  };
  const [reply] = run(bin, scenario(evidence, [call]));
  return tableOf(reply!);
}

export function writeMeshes(bin: string, evidence: string, store: string, meshes: Mesh[]): Table {
  const call: JsonObject = {
    call: 'seq_job', job: MESHES, store, frames: meshes.length, frame_rate: [1, 1], parts: [PART], interpolate: 'linear',
    meshes: meshes.map((m) => ({ positions: m.positions, indices: m.indices })),
  };
  const [reply] = run(bin, scenario(evidence, [call]));
  return tableOf(reply!);
}

export const straightRead = (store: string, key: string): JsonObject => ({ call: 'seq_read', store, key, runner: 'on' });
export const seekRead = (store: string, key: string, at: number[]): JsonObject => ({ call: 'seq_read', store, key, runner: 'on', at });

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function seekOrders(count: number, frames: number, seed: number): number[][] {
  return Array.from({ length: count }, (_, i) => {
    const next = seeded(seed + i);
    const order = Array.from({ length: frames }, (_, f) => f);
    for (let k = frames - 1; k > 0; k--) {
      const j = Math.floor(next() * (k + 1));
      [order[k], order[j]] = [order[j]!, order[k]!];
    }
    return order;
  });
}

export function emptyTableFailures(t: Table): string[] {
  const out: string[] = [];
  if (t.frames !== FRAMES || t.cells.length !== FRAMES) out.push(`the frame table holds ${t.frames} frames and ${t.cells.length} rows of cells, not ${FRAMES}`);
  t.cells.forEach((row, f) => {
    const cell = row[PART];
    if (f === EMPTY_FRAME ? cell !== EMPTY : !SHA256.test(cell ?? '')) out.push(`frame ${f}'s ${PART} cell is ${show(cell)}, not ${f === EMPTY_FRAME ? EMPTY : 'a sha256'}`);
  });
  if (t.paths.some((p) => p.frame === EMPTY_FRAME)) out.push(`the job wrote a part file for frame ${EMPTY_FRAME}, whose cell is ${EMPTY}`);
  return out;
}

export function missingTableFailures(t: Table): string[] {
  const cell = t.cells[EMPTY_FRAME]?.[PART];
  return cell === undefined ? [] : [`the twin's frame ${EMPTY_FRAME} ${PART} cell is ${show(cell)}, not missing`];
}

const geometryAt = (frames: Played[], f: number): string | undefined => frames.find((p) => p.frame === f)?.parts[PART];

export function geometryFailures(where: string, frames: Played[], t: Table): string[] {
  const out: string[] = [];
  if (show(frames.map((p) => p.frame)) !== show(Array.from({ length: FRAMES }, (_, f) => f))) out.push(`${where} played frames ${show(frames.map((p) => p.frame), 400)}, not 0 to ${FRAMES - 1} in order`);
  if (geometryAt(frames, EMPTY_FRAME) !== undefined) out.push(`${where} read geometry ${geometryAt(frames, EMPTY_FRAME)} at frame ${EMPTY_FRAME}, whose cell is ${EMPTY}`);
  for (const f of [EMPTY_FRAME - 1, EMPTY_FRAME + 1]) {
    if (geometryAt(frames, f) !== t.cells[f]?.[PART]) out.push(`${where} read ${show(geometryAt(frames, f))} at frame ${f}, not its own geometry ${t.cells[f]?.[PART]}`);
  }
  return out;
}

export function seekFailures(n: number, order: number[], frames: Played[], straight: Played[]): string[] {
  const out: string[] = [];
  if (show(frames.map((p) => p.frame)) !== show(order)) out.push(`seek order ${n} played frames ${show(frames.map((p) => p.frame), 400)}, not the order asked`);
  for (const f of order) {
    if (show(frames.find((p) => p.frame === f)?.parts) !== show(straight.find((p) => p.frame === f)?.parts)) {
      out.push(`seek order ${n} read ${show(frames.find((p) => p.frame === f)?.parts)} at frame ${f}, where played straight it reads ${show(straight.find((p) => p.frame === f)?.parts)}`);
    }
  }
  return out;
}

export function cleanRemovalFailures(replies: Reply[]): string[] {
  return replies.flatMap((r) => [
    ...(r.verdict === 'PASS' ? [] : [`${r.call} on the clean sequence reads ${r.verdict}, not PASS`]),
    ...r.removed.map((x) => `the read removed the clean sequence ${x.entry}, naming ${x.part} at frame ${x.frame}`),
    ...r.rebuilt.map((e) => `the read rebuilt the clean sequence ${e}`),
  ]);
}

export function twinRemovalFailures(replies: Reply[], entry: string): string[] {
  const removed = replies.flatMap((r) => r.removed);
  const want = [{ entry, part: PART, frame: EMPTY_FRAME }];
  return [
    ...(show(removed) === show(want) ? [] : [`the twin with frame ${EMPTY_FRAME}'s cell missing was not removed naming frame ${EMPTY_FRAME}: the removals named ${show(removed)}, not ${show(want)}`]),
    ...(replies.some((r) => r.rebuilt.includes(entry)) ? [] : [`the twin ${entry} was not rebuilt after frame ${EMPTY_FRAME}'s missing cell`]),
  ];
}

export const SIDE = 1;
const H = SIDE / 2;
export const FIRST: Mesh = { positions: [[-H, -H, 0], [H, -H, 0], [H, H, 0], [-H, H, 0]], indices: [0, 1, 2, 0, 2, 3] };
export const SECOND: Mesh = {
  positions: FIRST.positions.map((_, i) => FIRST.positions[(i + 1) % 4]!),
  indices: FIRST.indices.map((j) => (j + 3) % 4),
};

export interface Shown { verdict: string; mesh: Mesh | null }

export function showHalfway(bin: string, evidence: string, store: string, key: string): Shown {
  const [reply] = run(bin, scenario(evidence, [{ call: 'seq_show', store, key, runner: 'on', t: [1, 2] }]));
  const m: JsonValue | undefined = reply!['mesh'];
  return {
    verdict: str(reply!['verdict'], 'seq_show.verdict'),
    mesh: isObject(m) ? {
      positions: arr(m['positions'], 'seq_show.mesh.positions').map((p, i) => arr(p, `positions[${i}]`).map((x, k) => num(x, `positions[${i}][${k}]`)) as Vec3),
      indices: arr(m['indices'], 'seq_show.mesh.indices').map((x, i) => num(x, `indices[${i}]`)),
    } : null,
  };
}

export function topologyTableFailures(t: Table): string[] {
  const out: string[] = [];
  if (t.frames !== 2) out.push(`the frame table holds ${t.frames} frames, not 2`);
  if (t.interpolate !== 'linear') out.push(`the frame table's interpolate is ${t.interpolate}, not linear`);
  if (t.topology.length !== 2 || !t.topology.every((h) => SHA256.test(h))) out.push(`the frame table's topology is ${show(t.topology)}, not two sha256s`);
  if (t.topology[0] === t.topology[1]) out.push(`frames 0 and 1 have one topology hash ${t.topology[0]} though their index buffers differ`);
  return out;
}

export function halfwayFailures(shown: Shown): string[] {
  if (shown.verdict !== 'PASS') return [`halfway between frames 0 and 1 the read is ${shown.verdict}, not PASS`];
  const m = shown.mesh;
  if (!m || m.positions.length !== 4) return [`halfway between frames 0 and 1 the reader shows ${show(m)}, not frame 0's square`];
  const same = m.positions.every((p, i) => p.every((x, k) => Math.abs(x - FIRST.positions[i]![k]!) < 1e-9)) && show(m.indices) === show(FIRST.indices);
  if (same) return [];
  const [a, b] = [m.positions[0]!, m.positions[1]!];
  const side = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const turned = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  return [`halfway between frames 0 and 1 the reader shows a square of side ${side.toFixed(3)} m turned ${turned.toFixed(0)}°, not frame 0's square of side ${SIDE} m unchanged`];
}
