import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect } from 'vitest';

export type JsonObject = { [key: string]: unknown };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const PLUGIN = join(REPO, 'packages', 'jobs', 'asset-tools');
export const KIND = 'hydro';
export const TIMEOUT = 3_600_000;
export const TRIPLE = `${process.arch}-${process.platform}`;
export const AC = {
  1: '#1385.9a27a069', 2: '#1385.9e6745ca', 3: '#1385.36c5256b', 4: '#1385.7fec22af', 5: '#1385.c06c8366', 6: '#1385.ad8e7a15', 7: '#1385.0826e246',
} as const;
export const OUTPUTS = ['surface', 'bed', 'bed.f64', 'rivers', 'lakes', 'receipt'] as const;

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
export const json = (v: unknown): Buffer => Buffer.from(JSON.stringify(v));

export interface HydroTool { tool: string; dir: string; entry: string; outputs: string[] }

let registered: Promise<HydroTool | string> | undefined;
async function registerOnce(): Promise<HydroTool | string> {
  const jobs: { kind: string; d: JsonObject }[] = [];
  const tools: { kind: string; d: JsonObject }[] = [];
  const deep = new Proxy({}, {
    get: (_t, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJob') return async (kind: unknown, d: unknown) => { jobs.push({ kind: String(kind), d: JSON.parse(JSON.stringify(d ?? {})) as JsonObject }); };
      if (name === 'registerJobTool') return async (kind: unknown, d: unknown) => { tools.push({ kind: String(kind), d: JSON.parse(JSON.stringify(d ?? {})) as JsonObject }); };
      return async () => undefined;
    },
  });
  try {
    const plugin = (await import(pathToFileURL(join(PLUGIN, 'index.ts')).href)) as { default?: (d: unknown) => Promise<void> };
    await plugin.default?.(deep);
  } catch (e) {
    return `packages/jobs/asset-tools/index.ts couldn't register its kinds: ${e instanceof Error ? e.message : String(e)}`;
  }
  const job = jobs.find((j) => j.kind === KIND);
  if (!job) return `packages/jobs/asset-tools registers no job kind ${KIND}; it registers ${jobs.map((j) => j.kind).join(', ')}`;
  const mine = tools.filter((t) => t.kind === KIND);
  if (mine.length !== 1) return `packages/jobs/asset-tools registers ${mine.length} tools for ${KIND}, not one`;
  const run = mine[0]!.d['run'] as JsonObject | undefined;
  if (typeof run?.['dir'] !== 'string' || typeof run['entry'] !== 'string') return `the ${KIND} tool doesn't run as its own files (run {dir, entry}): ${show(run)}`;
  return { tool: String(mine[0]!.d['tool']), dir: run['dir'], entry: run['entry'], outputs: Object.keys((job.d['outputs'] ?? {}) as JsonObject) };
}
export async function hydroTool(): Promise<HydroTool> {
  const t = await (registered ??= registerOnce());
  expect(typeof t === 'string' ? t : '', `the asset-tools plug-in registers the kind ${KIND} and one tool for it, run by Node from its own folder`).toBe('');
  return t as HydroTool;
}

export interface Ran { outputs: Record<string, Buffer>; refused: string | null }
export async function runTool(params: JsonObject, heights: Buffer): Promise<Ran> {
  const t = await hydroTool();
  const env: NodeJS.ProcessEnv = { ...process.env, DEEP_TARGET_TRIPLE: TRIPLE };
  const input = JSON.stringify({ params, inputs: { heights: heights.toString('base64') } });
  const r = spawnSync(process.execPath, [join(PLUGIN, t.dir, t.entry)], { cwd: join(PLUGIN, t.dir), input, encoding: 'utf8', maxBuffer: 1 << 30, env, timeout: 1_800_000, killSignal: 'SIGKILL' });
  expect(r.status, `the ${KIND} tool ${t.tool} exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const answer = JSON.parse((r.stdout ?? '').trim().split('\n').pop() || '{}') as JsonObject;
  if (typeof answer['refused'] === 'string') return { outputs: {}, refused: answer['refused'] };
  const outputs = (answer['outputs'] ?? {}) as Record<string, string>;
  return { outputs: Object.fromEntries(Object.entries(outputs).map(([n, b]) => [n, Buffer.from(b, 'base64')])), refused: null };
}

export interface Point { x: number; z: number; ground: number; surface: number; area: number; width: number }
export interface Curve { id: string; to: string | null; points: Point[] }
export interface Lake { id: string; level: number; spill: [number, number]; outlet: string | null }
export interface Receipt { size: [number, number]; spacing: number; range: [number, number] }
export interface Hydro { ran: Ran; receipt: Receipt; bed: Float64Array; curves: Curve[]; lakes: Lake[]; surface: Mesh }

export async function hydro(params: JsonObject, heights: Buffer): Promise<Hydro> {
  const ran = await runTool(params, heights);
  const what = `the ${KIND} job ${show(params, 300)}`;
  expect(ran.refused, `${what} isn't refused`).toBeNull();
  expect(OUTPUTS.filter((n) => !ran.outputs[n]), `${what} writes ${OUTPUTS.join(', ')}; it wrote ${Object.keys(ran.outputs).join(', ')}`).toEqual([]);
  const receipt = JSON.parse(ran.outputs['receipt']!.toString('utf8')) as Receipt;
  const f64 = ran.outputs['bed.f64']!;
  const bed = new Float64Array(f64.length / 8);
  for (let i = 0; i < bed.length; i++) bed[i] = f64.readDoubleLE(i * 8);
  expect(receipt.size[0] * receipt.size[1], `${what}: bed.f64 holds size[0] × size[1] heights (${show(receipt.size)})`).toBe(bed.length);
  const curves = (JSON.parse(ran.outputs['rivers']!.toString('utf8')) as { curves: Curve[] }).curves;
  const lakes = (JSON.parse(ran.outputs['lakes']!.toString('utf8')) as { lakes: Lake[] }).lakes;
  return { ran, receipt, bed, curves, lakes, surface: readGlb(ran.outputs['surface']!, `${what}: surface`) };
}

export function groundAt(h: Hydro, x: number, z: number): number {
  const [nx, ny] = h.receipt.size; const s = h.receipt.spacing;
  const u = (x + ((nx - 1) * s) / 2) / s; const v = (z + ((ny - 1) * s) / 2) / s;
  const c = Math.max(0, Math.min(nx - 2, Math.floor(u))); const r = Math.max(0, Math.min(ny - 2, Math.floor(v)));
  const fu = u - c; const fv = v - r;
  const at = (cc: number, rr: number): number => h.bed[rr * nx + cc]!;
  if (fu + fv <= 1) return at(c, r) + fu * (at(c + 1, r) - at(c, r)) + fv * (at(c, r + 1) - at(c, r));
  return at(c + 1, r + 1) + (1 - fu) * (at(c, r + 1) - at(c + 1, r + 1)) + (1 - fv) * (at(c + 1, r) - at(c + 1, r + 1));
}

export interface Mesh { positions: Float32Array; indices: Uint32Array }
export function readGlb(glb: Buffer, what: string): Mesh {
  expect(glb.toString('latin1', 0, 4), `${what} is a binary glTF`).toBe('glTF');
  const jsonLength = glb.readUInt32LE(12);
  const gltf = JSON.parse(glb.toString('utf8', 20, 20 + jsonLength)) as { meshes: { primitives: { attributes: { POSITION: number }; indices?: number }[] }[]; accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number }[]; bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[] };
  const binAt = 20 + jsonLength + 8;
  const positions: number[] = []; const indices: number[] = [];
  for (const mesh of gltf.meshes) for (const p of mesh.primitives) {
    const base = positions.length / 3;
    const pa = gltf.accessors[p.attributes.POSITION]!; const pv = gltf.bufferViews[pa.bufferView]!;
    const stride = pv.byteStride ?? 12; const off = binAt + (pv.byteOffset ?? 0) + (pa.byteOffset ?? 0);
    for (let i = 0; i < pa.count; i++) for (let k = 0; k < 3; k++) positions.push(glb.readFloatLE(off + i * stride + k * 4));
    if (p.indices === undefined) { for (let i = 0; i < pa.count; i++) indices.push(base + i); continue; }
    const ia = gltf.accessors[p.indices]!; const iv = gltf.bufferViews[ia.bufferView]!; const io = binAt + (iv.byteOffset ?? 0) + (ia.byteOffset ?? 0);
    for (let i = 0; i < ia.count; i++) indices.push(base + (ia.componentType === 5125 ? glb.readUInt32LE(io + i * 4) : ia.componentType === 5123 ? glb.readUInt16LE(io + i * 2) : glb.readUInt8(io + i)));
  }
  expect(positions.length, `${what} holds vertices`).toBeGreaterThan(0);
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

export const plateItem = (height: string, size: [number, number], spacing: number): JsonObject =>
  ({ id: 'ground', name: 'ground', order: 'a0000', kind: 'plate@1', params: { terrain: { height, size, spacing, tile: 64, lod_levels: 1 } } });

export const FORK = '0.02 * position.x + 0.1 * min(abs(position.z - max(position.x, 0)), abs(position.z + max(position.x, 0))) + 5';
export const UNEVEN_FORK = '0.02 * position.x + 0.1 * min(abs(position.z), abs(position.z - max(position.x, 0))) + 5';
export const FORK_SIZE: [number, number] = [240, 120];
export const TWO_BASINS = '0.02 * position.x + 10 - max(0, 3 - 0.1 * sqrt((position.x - 80) * (position.x - 80) + position.z * position.z)) - max(0, 3 - 0.1 * sqrt((position.x + 40) * (position.x + 40) + position.z * position.z))';
export const BASINS_SIZE: [number, number] = [300, 100];
export const REACH = '0.05 * position.x + 0.05 * abs(position.z) + 0.5 * max(abs(position.z) - 6, 0) + 10';
export const REACH_SIZE: [number, number] = [100, 40];

export const params = (threshold: number, freeboard = 2): JsonObject => ({ threshold, width: { a: 2, b: 0.5 }, freeboard });
export const fork = (): Buffer => json(plateItem(FORK, FORK_SIZE, 2));
export const unevenFork = (): Buffer => json(plateItem(UNEVEN_FORK, FORK_SIZE, 2));
export const twoBasins = (): Buffer => json(plateItem(TWO_BASINS, BASINS_SIZE, 2));
export const reach = (): Buffer => json(plateItem(REACH, REACH_SIZE, 1));
