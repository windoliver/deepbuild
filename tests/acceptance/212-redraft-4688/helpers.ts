import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const ID = '#212.bc3751ef';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Obj = { [key: string]: Json };
export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
export const brief = (v: unknown): string => {
  const text = JSON.stringify(v) ?? String(v);
  return text.length > 400 ? `${text.slice(0, 400)}...` : text;
};

const u32 = (value: number): number[] => {
  const out: number[] = [];
  let n = value >>> 0;
  do {
    let byte = n & 0x7f;
    n >>>= 7;
    if (n !== 0) byte |= 0x80;
    out.push(byte);
  } while (n !== 0);
  return out;
};
const s32 = (value: number): number[] => {
  const out: number[] = [];
  let n = value | 0;
  for (;;) {
    const byte = n & 0x7f;
    n >>= 7;
    const done = (n === 0 && (byte & 0x40) === 0) || (n === -1 && (byte & 0x40) !== 0);
    out.push(done ? byte : byte | 0x80);
    if (done) return out;
  }
};
const vec = (items: number[][]): number[] => [...u32(items.length), ...items.flat()];
const name = (text: string): number[] => {
  const bytes = [...Buffer.from(text, 'utf8')];
  return [...u32(bytes.length), ...bytes];
};
const section = (id: number, items: number[][]): number[] => {
  const content = vec(items);
  return [id, ...u32(content.length), ...content];
};

const I32 = 0x7f;
const I64 = 0x7e;
const get = (l: number): number[] => [0x20, ...u32(l)];
const set = (l: number): number[] => [0x21, ...u32(l)];
const c = (n: number): number[] => [0x41, ...s32(n)];
const load = (offset: number): number[] => [0x28, 2, ...u32(offset)];
const store = (offset: number): number[] => [0x36, 2, ...u32(offset)];
const add = [0x6a];
const sub = [0x6b];
const mul = [0x6c];
const divS = [0x6d];
const divU = [0x6e];
const remU = [0x70];
const and = [0x71];
const shl = [0x74];
const shrS = [0x75];
const ltU = [0x49];
const eqz = [0x45];
const wrap = [0xa7];
const fill = [0xfc, ...u32(11), 0x00];
const copy = [0xfc, ...u32(10), 0x00, 0x00];
const forRange = (i: number, from: number[], to: number[], body: number[]): number[] => [
  ...from, ...set(i),
  0x02, 0x40, 0x03, 0x40,
  ...get(i), ...to, ...ltU, ...eqz, 0x0d, ...u32(1),
  ...body,
  ...get(i), ...c(1), ...add, ...set(i),
  0x0c, ...u32(0),
  0x0b, 0x0b,
];

interface Func { name: string; type: 0 | 1; locals: number; body: number[] }
function moduleOf(pages: number, globals: [string, number][], funcs: Func[]): Uint8Array {
  const types = [[0x60, ...vec([[I64]]), ...vec([])], [0x60, ...vec([[I64], [I32]]), ...vec([])]];
  const exports = [
    [...name('memory'), 0x02, ...u32(0)],
    ...funcs.map((f, k) => [...name(f.name), 0x00, ...u32(k)]),
    ...globals.map(([g], k) => [...name(g), 0x03, ...u32(k)]),
  ];
  const code = funcs.map((f) => {
    const body = [...vec(f.locals ? [[...u32(f.locals), I32]] : []), ...f.body, 0x0b];
    return [...u32(body.length), ...body];
  });
  return Uint8Array.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, types),
    ...section(3, funcs.map((f) => u32(f.type))),
    ...section(5, [[0x01, ...u32(pages), ...u32(pages)]]),
    ...section(6, globals.map(([, at]) => [I32, 0x00, ...c(at), 0x0b])),
    ...section(7, exports),
    ...section(10, code),
  ]);
}

export interface Program { name: string; bytes: Uint8Array; sha: string; b64: string }
const programOf = (label: string, bytes: Uint8Array): Program => ({
  name: label, bytes, sha: createHash('sha256').update(bytes).digest('hex'), b64: Buffer.from(bytes).toString('base64'),
});

export const STEER = { agents: 8000, blocks: 8, neighbours: 8, stride: 8000, scratchBytes: 4096 } as const;
const PER = STEER.agents / STEER.blocks;
const BYTES = STEER.agents * 8;
const CENTER = 64;
const POS = 65536;
const VEL = 131072;
const NPOS = 196608;
const NVEL = 262144;
const SCRATCH = 327680;
const steerGlobals: [string, number][] = [['reads_at', 1024], ['writes_at', 32768], ['npos_at', NPOS], ['nvel_at', NVEL], ['scratch_at', SCRATCH]];

const steerInit: Func = {
  name: 'init', type: 0, locals: 1,
  body: [
    ...forRange(1, c(0), c(STEER.agents), [
      ...get(1), ...c(3), ...shl, ...get(1), ...c(100), ...remU, ...c(10), ...shl, ...store(POS),
      ...get(1), ...c(3), ...shl, ...get(1), ...c(100), ...divU, ...c(10), ...shl, ...store(POS + 4),
      ...get(1), ...c(3), ...shl, ...get(1), ...c(7), ...mul, ...c(31), ...remU, ...c(15), ...sub, ...c(4), ...shl, ...store(VEL),
      ...get(1), ...c(3), ...shl, ...get(1), ...c(13), ...mul, ...c(29), ...remU, ...c(14), ...sub, ...c(4), ...shl, ...store(VEL + 4),
    ]),
    ...c(NPOS), ...c(POS), ...c(BYTES), ...copy,
    ...c(NVEL), ...c(VEL), ...c(BYTES), ...copy,
  ],
};
const steerStep: Func = {
  name: 'step', type: 0, locals: 3,
  body: [
    ...c(POS), ...c(NPOS), ...c(BYTES), ...copy,
    ...c(VEL), ...c(NVEL), ...c(BYTES), ...copy,
    ...c(0), ...set(2), ...c(0), ...set(3),
    ...forRange(1, c(0), c(STEER.agents), [
      ...get(2), ...get(1), ...c(3), ...shl, ...load(POS), ...add, ...set(2),
      ...get(3), ...get(1), ...c(3), ...shl, ...load(POS + 4), ...add, ...set(3),
    ]),
    ...c(0), ...get(2), ...c(STEER.agents), ...divS, ...store(CENTER),
    ...c(0), ...get(3), ...c(STEER.agents), ...divS, ...store(CENTER + 4),
  ],
};
const steerBlock: Func = {
  name: 'block', type: 1, locals: 11,
  body: [
    ...get(1), ...c(PER), ...mul, ...c(PER), ...add, ...set(3),
    ...forRange(2, [...get(1), ...c(PER), ...mul], get(3), [
      ...get(2), ...c(3), ...shl, ...set(11),
      ...get(11), ...load(POS), ...set(4),
      ...get(11), ...load(POS + 4), ...set(5),
      ...get(11), ...load(VEL), ...set(6),
      ...get(11), ...load(VEL + 4), ...set(7),
      ...c(0), ...set(8), ...c(0), ...set(9),
      ...forRange(10, c(1), c(STEER.neighbours + 1), [
        ...get(2), ...get(10), ...c(37), ...mul, ...add, ...c(STEER.agents), ...remU, ...c(3), ...shl, ...set(12),
        ...get(8), ...get(4), ...get(12), ...load(POS), ...sub, ...c(6), ...shrS, ...add, ...set(8),
        ...get(9), ...get(5), ...get(12), ...load(POS + 4), ...sub, ...c(6), ...shrS, ...add, ...set(9),
      ]),
      ...get(6), ...get(6), ...c(3), ...shrS, ...sub, ...c(0), ...load(CENTER), ...get(4), ...sub, ...c(8), ...shrS, ...add, ...get(8), ...c(4), ...shrS, ...add, ...set(6),
      ...get(7), ...get(7), ...c(3), ...shrS, ...sub, ...c(0), ...load(CENTER + 4), ...get(5), ...sub, ...c(8), ...shrS, ...add, ...get(9), ...c(4), ...shrS, ...add, ...set(7),
      ...get(11), ...get(6), ...store(NVEL),
      ...get(11), ...get(7), ...store(NVEL + 4),
      ...get(11), ...get(4), ...get(6), ...c(2), ...shrS, ...add, ...store(NPOS),
      ...get(11), ...get(5), ...get(7), ...c(2), ...shrS, ...add, ...store(NPOS + 4),
    ]),
    ...c(0), ...get(3), ...store(SCRATCH),
  ],
};
export const steer = programOf('steer', moduleOf(6, steerGlobals, [steerInit, steerStep, steerBlock]));
export const steerPlain = programOf('steer_plain', moduleOf(6, steerGlobals.slice(0, 2), [steerInit, steerStep]));

export const MIB = 1_048_576;
const SLICE = 65536;
const FILL_A = 65536;
const FILL_B = FILL_A + 8 * SLICE;
const fillSlice = (at: number): number[] => [
  ...get(1), ...c(16), ...shl, ...c(at), ...add,
  ...get(0), ...wrap, ...get(1), ...add, ...c(255), ...and,
  ...c(SLICE), ...fill,
];
export const fill1mb = programOf('fill_1mb', moduleOf(18, [['reads_at', 1024], ['writes_at', 32768], ['a_at', FILL_A], ['b_at', FILL_B]], [
  { name: 'init', type: 0, locals: 0, body: [] },
  { name: 'step', type: 0, locals: 0, body: [...c(0), ...get(0), ...wrap, ...store(CENTER)] },
  { name: 'block', type: 1, locals: 0, body: [...fillSlice(FILL_A), ...fillSlice(FILL_B)] },
]));

const piece = (id: string, program: Program, params: Obj): Obj => ({
  seed: 212, class: 'showpiece', assets: { [program.sha]: program.b64 },
  items: { [id]: { kind: 'logic@1', params: { program: program.sha, ...params } } },
});
export const CROWD = 'crowd';
export const PLAIN = 'plain';
export const FILL = 'fill';
export const crowdPiece = piece(CROWD, steer, {
  budget: { fuel: 1_000_000 },
  parallel: { blocks: STEER.blocks, out: [{ at: 'npos_at', stride: STEER.stride }, { at: 'nvel_at', stride: STEER.stride }], scratch: [{ at: 'scratch_at', bytes: STEER.scratchBytes }], fuel: 1_000_000 },
});
export const plainPiece = piece(PLAIN, steerPlain, { budget: { fuel: 1_000_000 } });
export const fillPiece = piece(FILL, fill1mb, {
  budget: { fuel: 1_000_000 },
  parallel: { blocks: 8, out: [{ at: 'a_at', stride: SLICE }, { at: 'b_at', stride: SLICE }], fuel: 500_000 },
});

export type Verdict = 'one_instance' | 'worker_buffers';
export const bakeCall = (p: Obj, steps: number, threads: number): Obj => ({ call: 'bake', piece: p, track: [], steps, threads, arrays: [] });

export function releaseLogic(): string {
  const env: NodeJS.ProcessEnv = { ...process.env, RUSTC_WRAPPER: '' };
  const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-logic', '--bin', 'deep-logic'], {
    cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    // deadline: a release build of deep-logic that never ends turns into BLOCKED, inside the lane's 20-minute cap.
    timeout: 13 * 60_000, killSignal: 'SIGKILL',
  });
  if (built.error || built.status !== 0) throw Error(`BLOCKED: cargo build --locked --release -p deep-logic failed: ${built.error?.message ?? built.stderr.slice(-3000)}`);
  const bin = join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'release', 'deep-logic');
  try {
    accessSync(bin, constants.X_OK);
  } catch {
    throw Error(`BLOCKED: no executable deep-logic at ${bin} after the build`);
  }
  return bin;
}

export function answers(bin: string, args: string[], calls: Obj[]): Obj[] {
  const ran = spawnSync(bin, args, {
    cwd: REPO, input: `${calls.map((call) => JSON.stringify(call)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024,
    // deadline: a deep-logic that never answers its bakes is stopped and named instead of holding the lane.
    timeout: 5 * 60_000, killSignal: 'SIGKILL',
  });
  const what = `deep-logic ${args.join(' ')}`;
  if (ran.error) throw Error(`${what} didn't finish: ${ran.error.message}`);
  if (ran.status !== 0) throw Error(`${what} exited ${ran.status}: ${ran.stderr.slice(-1500)}`);
  const lines = ran.stdout.split('\n').filter((line) => line.trim() !== '');
  if (lines.length !== calls.length) throw Error(`${what} gave ${lines.length} answers to ${calls.length} calls: ${lines.join('\n').slice(-1500)}`);
  return lines.map((line) => {
    const v: unknown = JSON.parse(line);
    if (!isObj(v)) throw Error(`${what} answered ${line.slice(0, 400)}`);
    return v;
  });
}

export function rowsOf(reply: Obj, id: string): { step: number; row: Obj }[] {
  const steps = reply['steps'];
  if (!Array.isArray(steps)) return [];
  return steps.flatMap((s) => {
    if (!isObj(s)) return [];
    const step = s['step'];
    const items = s['items'];
    if (typeof step !== 'number' || !isObj(items)) return [];
    const row = items[id];
    return isObj(row) ? [{ step, row }] : [];
  });
}
export const num = (row: Obj, key: string): number | null => {
  const v = row[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
};
export const percentile = (values: readonly number[], q: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)] ?? Number.NaN;
};

export interface Machine { model: string | null; chip: string | null; memoryBytes: number | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null; macosBuild: string | null }
export interface Reference { name: string; model: string; chip: string; memoryBytes: number; cores: number }
export interface Load { start: number; end: number }
export interface Judged { status: string; reason?: string }
export interface Benchmark {
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Judged;
  fingerprint(): Machine;
  references: Reference[];
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
}
export const benchmark = async (): Promise<Benchmark> => (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Benchmark;

export function fitReference(bench: Benchmark, machine: Machine): boolean {
  const mac = bench.references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes);
  return mac && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && Boolean(machine.macosBuild);
}
