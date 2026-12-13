import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';
import { expect } from 'vitest';

export type JsonObject = { [key: string]: unknown };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const PLUGIN = join(REPO, 'packages', 'jobs', 'asset-tools');
export const KIND = 'erode';
export const TIMEOUT = 3_600_000;
export const TRIPLE = `${process.arch}-${process.platform}`;
export const THREADS_ENV = 'DEEP_ERODE_THREADS';
export const PLANT_ENV = 'DEEP_969_PLANT';
export const AC = {
  1: '#969.07a6f2ec', 2: '#969.95bbedab', 3: '#969.1ef7902e', 4: '#969.ac99709d', 5: '#969.550bd1e7', 6: '#969.c62e81c5', 7: '#969.4a3cb579',
} as const;
export const OUTPUTS = ['height', 'flow', 'deposit', 'receipt', 'height.f64', 'drainage'] as const;
export type Plant = 'thermal_removes_excess' | 'drainage_without_flood' | 'fluvial_explicit_step' | 'droplets_as_threads_finish';

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

interface Verdict { outcome?: string; failures?: { message?: string }[] }
type CheckFn = (spec: unknown) => Promise<Verdict>;
export interface ErodeTool { tool: string; dir: string; entry: string; qualification: JsonObject; outputs: string[]; checks: string[]; run: Record<string, CheckFn> }

let registered: Promise<ErodeTool | string> | undefined;
async function registerOnce(): Promise<ErodeTool | string> {
  const jobs: { kind: string; d: JsonObject }[] = [];
  const tools: { kind: string; d: JsonObject }[] = [];
  const checks: Record<string, CheckFn> = {};
  const deep = new Proxy({}, {
    get: (_t, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJob') return async (kind: unknown, d: unknown) => { jobs.push({ kind: String(kind), d: JSON.parse(JSON.stringify(d ?? {})) as JsonObject }); };
      if (name === 'registerJobTool') return async (kind: unknown, d: unknown) => { tools.push({ kind: String(kind), d: JSON.parse(JSON.stringify(d ?? {})) as JsonObject }); };
      if (name === 'registerCheck') return async (n: unknown, fn: unknown) => { if (typeof fn === 'function') checks[String(n)] = fn as CheckFn; };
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
  const d = mine[0]!.d;
  const run = d['run'] as JsonObject | undefined;
  if (typeof run?.['dir'] !== 'string' || typeof run['entry'] !== 'string') return `the ${KIND} tool doesn't run as its own files (run {dir, entry}): ${show(run)}`;
  const names = Array.isArray(job.d['output_checks']) ? (job.d['output_checks'] as unknown[]).map(String) : [];
  const missing = names.filter((n) => !checks[n]);
  if (missing.length) return `${KIND} names output checks no registerCheck registers: ${missing.join(', ')}`;
  return {
    tool: String(d['tool']), dir: run['dir'], entry: run['entry'], qualification: (d['qualification'] ?? {}) as JsonObject,
    outputs: Object.keys((job.d['outputs'] ?? {}) as JsonObject), checks: names, run: Object.fromEntries(names.map((n) => [n, checks[n]!])),
  };
}
export async function erodeTool(): Promise<ErodeTool> {
  const t = await (registered ??= registerOnce());
  expect(typeof t === 'string' ? t : '', `the asset-tools plug-in registers the kind ${KIND} and one tool for it, run by Node from its own folder`).toBe('');
  return t as ErodeTool;
}

export interface Ran { outputs: Record<string, Buffer>; refused: string | null; ms: number }
export interface RunOptions { plant?: Plant; threads?: number }
export async function runTool(params: JsonObject, from: Buffer, o: RunOptions = {}): Promise<Ran> {
  const t = await erodeTool();
  const env: NodeJS.ProcessEnv = { ...process.env, DEEP_TARGET_TRIPLE: TRIPLE };
  delete env[PLANT_ENV];
  delete env[THREADS_ENV];
  if (o.plant) env[PLANT_ENV] = o.plant;
  if (o.threads) env[THREADS_ENV] = String(o.threads);
  const input = JSON.stringify({ params, inputs: { from: from.toString('base64') } });
  const t0 = performance.now();
  const r = spawnSync(process.execPath, [join(PLUGIN, t.dir, t.entry)], { cwd: join(PLUGIN, t.dir), input, encoding: 'utf8', maxBuffer: 1 << 30, env, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const ms = performance.now() - t0;
  const what = `the ${KIND} tool ${t.tool}${o.plant ? ` planted ${o.plant}` : ''}${o.threads ? ` on ${o.threads} threads` : ''}`;
  expect(r.status, `${what} exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const answer = JSON.parse((r.stdout ?? '').trim().split('\n').pop() || '{}') as JsonObject;
  if (typeof answer['refused'] === 'string') return { outputs: {}, refused: answer['refused'], ms };
  const outputs = (answer['outputs'] ?? {}) as Record<string, string>;
  return { outputs: Object.fromEntries(Object.entries(outputs).map(([n, b]) => [n, Buffer.from(b, 'base64')])), refused: null, ms };
}

export interface Stage { stage: string; steps: number; max_change: number; stop: string; sha256: string }
export interface Receipt { size: [number, number]; spacing: number; range: [number, number]; area: [number, number]; stages: Stage[] }
export interface Drainage { receiver: number[]; area: number[] }
export interface Eroded { ran: Ran; receipt: Receipt; heights: Float64Array; drainage: Drainage; nx: number; ny: number }

export function readEroded(ran: Ran, what: string): Eroded {
  expect(ran.refused, `${what} isn't refused`).toBeNull();
  expect(OUTPUTS.filter((n) => !ran.outputs[n]), `${what} writes ${OUTPUTS.join(', ')}; it wrote ${Object.keys(ran.outputs).join(', ')}`).toEqual([]);
  const receipt = JSON.parse(ran.outputs['receipt']!.toString('utf8')) as Receipt;
  const f64 = ran.outputs['height.f64']!;
  const heights = new Float64Array(f64.length / 8);
  for (let i = 0; i < heights.length; i++) heights[i] = f64.readDoubleLE(i * 8);
  const [nx, ny] = receipt.size;
  expect(nx * ny, `${what}: height.f64 holds size[0] × size[1] f64 heights (${show(receipt.size)})`).toBe(heights.length);
  const drainage = JSON.parse(ran.outputs['drainage']!.toString('utf8')) as Drainage;
  return { ran, receipt, heights, drainage, nx, ny };
}
export async function erode(params: JsonObject, from: Buffer, o: RunOptions = {}): Promise<Eroded> {
  return readEroded(await runTool(params, from, o), `the ${KIND} job ${show(params, 300)}`);
}

export async function checkFailures(params: JsonObject, from: Buffer, ran: Ran): Promise<string[]> {
  const t = await erodeTool();
  if (ran.refused !== null) return [`refused: ${ran.refused}`];
  const outputs = Object.fromEntries(Object.entries(ran.outputs).map(([n, b]) => [n, b.toString('base64')]));
  const found: string[] = [];
  for (const name of t.checks) {
    const v = await t.run[name]!({ kind: name, runner: t.tool, inputs: [], depth: 'job', oracle: 'code', contract: null, outputs, job: { params, inputs: { from: from.toString('base64') } } });
    if (v?.outcome !== 'passed') found.push(`${name}: ${(v?.failures ?? []).map((f) => String(f.message)).join('; ') || show(v)}`);
  }
  return found;
}

export const plateItem = (height: string, size: [number, number], spacing: number): JsonObject =>
  ({ id: 'ground', name: 'ground', order: 'a0000', kind: 'plate@1', params: { terrain: { height, size, spacing, tile: 64, lod_levels: 1 } } });
export const json = (v: unknown): Buffer => Buffer.from(JSON.stringify(v));
export const idx = (nx: number, col: number, row: number): number => row * nx + col;

export interface Gray16 { width: number; height: number; values: Uint16Array }
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Buffer): number => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type: string, data: Buffer): Buffer => {
  const head = Buffer.alloc(4); head.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const tail = Buffer.alloc(4); tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
};
export function encodeGray16(g: Gray16): Buffer {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(g.width, 0); ihdr.writeUInt32BE(g.height, 4); ihdr[8] = 16; ihdr[9] = 0;
  const raw = Buffer.alloc(g.height * (1 + g.width * 2));
  for (let y = 0; y < g.height; y++) for (let x = 0; x < g.width; x++) raw.writeUInt16BE(g.values[y * g.width + x]!, y * (1 + g.width * 2) + 1 + x * 2);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
export function decodeGray16(png: Buffer, what: string): Gray16 {
  expect(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), `${what} is a PNG`).toBe(true);
  let at = 8; let ihdr: Buffer | null = null; const idat: Buffer[] = [];
  while (at < png.length) {
    const len = png.readUInt32BE(at); const type = png.toString('latin1', at + 4, at + 8); const data = png.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') ihdr = data; if (type === 'IDAT') idat.push(data);
    at += 12 + len;
  }
  expect(ihdr && [ihdr[8], ihdr[9], ihdr[12]], `${what} is a 16-bit greyscale PNG, not interlaced`).toEqual([16, 0, 0]);
  const width = ihdr!.readUInt32BE(0), height = ihdr!.readUInt32BE(4);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 2; const bpp = 2;
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]!; const src = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[y * stride + x - bpp]! : 0; const b = y > 0 ? out[(y - 1) * stride + x]! : 0; const c = x >= bpp && y > 0 ? out[(y - 1) * stride + x - bpp]! : 0;
      const p = a + b - c; const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      out[y * stride + x] = (raw[src + x]! + pred) & 0xff;
    }
  }
  const values = new Uint16Array(width * height);
  for (let i = 0; i < values.length; i++) values[i] = out.readUInt16BE(i * 2);
  return { width, height, values };
}

export function neighbours(nx: number, ny: number, i: number): { j: number; d: number }[] {
  const c = i % nx, r = Math.floor(i / nx); const out: { j: number; d: number }[] = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dc && !dr) continue;
    const cc = c + dc, rr = r + dr;
    if (cc >= 0 && cc < nx && rr >= 0 && rr < ny) out.push({ j: rr * nx + cc, d: Math.hypot(dc, dr) });
  }
  return out;
}

export function firstStageThatDiffers(a: Receipt, b: Receipt): string | null {
  for (let k = 0; k < Math.max(a.stages.length, b.stages.length); k++) if (a.stages[k]?.sha256 !== b.stages[k]?.sha256) return a.stages[k]?.stage ?? b.stages[k]?.stage ?? `stage ${k}`;
  return null;
}
export const outputHashes = (ran: Ran): Record<string, string> => Object.fromEntries(Object.entries(ran.outputs).sort(([x], [y]) => x.localeCompare(y)).map(([n, b]) => [n, sha256(b)]));

export const RIDGES = '60 - 0.35 * (abs(position.x) + abs(position.z)) + 0.1 * abs(position.x - position.z) + 2 * abs(position.x / 16 - floor(position.x / 16) - 0.5)';
export const ALL_STAGES = (count: number, steps: { fluvial: number; thermal: number }): JsonObject => ({
  fluvial: { k: 1e-4, m: 0.5, uplift: 0.0005, dt: 1000, steps: steps.fluvial },
  thermal: { talus: 35, rate: 0.5, steps: steps.thermal },
  droplets: { count, seed: 969, capacity: 4, erode: 0.3, deposit: 0.3, evaporate: 0.01, radius: 3 },
});
