import { createHash } from 'node:crypto';
import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const MIB = 1024 * 1024;

export const FLICKS = 705_600_000;
export const FRAME_60 = FLICKS / 60;
export const UNITS = 600;
export const STEP_RATE = 30;
export const ITEM = 'units';
export const POS = `${ITEM}.pos`;
export const ALIVE = `${ITEM}.alive`;
export const FUEL_BUDGET = 10_000_000;
const INNER = 100;
const READS_AT = 0;
const WRITES_AT = 4096;
const STATE_AT = 32768;

export const show = (v: JsonValue | undefined): string => JSON.stringify(v) ?? 'undefined';
export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

let built: { bin: string; dir: string; error: string } | undefined;
export function buildLogic(): { bin: string; error: string } {
  if (built) return built;
  const dir = mkdtempSync(join(tmpdir(), 'deep-546-redraft-4688-'));
  const bin = join(dir, 'deep-logic');
  const env = { ...process.env, ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}) };
  const run = spawnSync('cargo', ['build', '--release', '--locked', '--bin', 'deep-logic'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * MIB });
  let error = '';
  if (run.error) error = `cargo could not run: ${run.error.message}`;
  else if (run.status !== 0) error = `cargo build --release --locked --bin deep-logic exited ${run.status}: ${(run.stderr ?? '').slice(-4000)}`;
  else copyFileSync(join(TARGET, 'release', 'deep-logic'), bin);
  built = { bin, dir, error };
  return built;
}
export function dropBuild(): void {
  if (built) rmSync(built.dir, { recursive: true, force: true });
  built = undefined;
}

const uleb = (n: number): number[] => {
  const out: number[] = [];
  let v = n >>> 0;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v !== 0) b |= 0x80;
    out.push(b);
  } while (v !== 0);
  return out;
};
const sleb = (n: number): number[] => {
  const out: number[] = [];
  let v = n | 0;
  for (;;) {
    const b = v & 0x7f;
    v >>= 7;
    const done = (v === 0 && (b & 0x40) === 0) || (v === -1 && (b & 0x40) !== 0);
    out.push(done ? b : b | 0x80);
    if (done) return out;
  }
};
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const name = (s: string): number[] => { const b = [...Buffer.from(s, 'utf8')]; return [...uleb(b.length), ...b]; };
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];

const I32 = 0x7f, I64 = 0x7e, F64 = 0x7c;
const get = (i: number): number[] => [0x20, ...uleb(i)];
const set = (i: number): number[] => [0x21, ...uleb(i)];
const tee = (i: number): number[] => [0x22, ...uleb(i)];
const i32 = (n: number): number[] => [0x41, ...sleb(n)];
const f64 = (x: number): number[] => [0x44, ...Buffer.from(new Float64Array([x]).buffer)];
const ADD = 0x6a, MUL = 0x6c, LT_U = 0x49, FADD = 0xa0, FSUB = 0xa1, FMUL = 0xa2, FROM_U32 = 0xb8;
const loadF = (offset: number): number[] => [0x2b, 3, ...uleb(offset)];
const storeF = (offset: number): number[] => [0x39, 3, ...uleb(offset)];
const storeI = (offset: number): number[] => [0x36, 2, ...uleb(offset)];
const loop = (body: number[]): number[] => [0x03, 0x40, ...body, 0x0b];
const BR_IF = 0x0d;
const countTo = (i: number, n: number): number[] => [...get(i), ...i32(1), ADD, ...tee(i), ...i32(n), LT_U, BR_IF, 0];
const func = (locals: [number, number][], body: number[]): number[] => {
  const code = [...vec(locals.map(([n, t]) => [...uleb(n), t])), ...body, 0x0b];
  return [...uleb(code.length), ...code];
};

export interface Program { bytes: Buffer; b64: string; sha: string }
export interface Offsets { pos: number; alive: number }

function initBody(): number[] {
  const [I, P] = [1, 2];
  return [
    ...i32(0), ...set(I),
    ...loop([
      ...get(I), ...i32(32), MUL, ...i32(STATE_AT), ADD, ...set(P),
      ...get(P), ...get(I), FROM_U32, ...f64(0.01), FMUL, ...storeF(0),
      ...get(P), ...f64(0), ...storeF(8),
      ...get(P), ...f64(0.5), ...storeF(16),
      ...get(P), ...get(I), FROM_U32, ...f64(0.001), FMUL, ...storeF(24),
      ...countTo(I, UNITS),
    ]),
  ];
}

function stepBody(at: Offsets): number[] {
  const [I, J, P, Q, X, Y, VX, VY] = [1, 2, 3, 4, 5, 6, 7, 8];
  const spring = (x: number, v: number): number[] => [
    ...get(v), ...get(x), ...f64(0.01), FMUL, FSUB, ...set(v),
    ...get(x), ...get(v), ...f64(0.01), FMUL, FADD, ...set(x),
  ];
  return [
    ...i32(0), ...set(I),
    ...loop([
      ...get(I), ...i32(32), MUL, ...i32(STATE_AT), ADD, ...set(P),
      ...get(P), ...loadF(0), ...set(X),
      ...get(P), ...loadF(8), ...set(Y),
      ...get(P), ...loadF(16), ...set(VX),
      ...get(P), ...loadF(24), ...set(VY),
      ...i32(0), ...set(J),
      ...loop([...spring(X, VX), ...spring(Y, VY), ...countTo(J, INNER)]),
      ...get(P), ...get(X), ...storeF(0),
      ...get(P), ...get(Y), ...storeF(8),
      ...get(P), ...get(VX), ...storeF(16),
      ...get(P), ...get(VY), ...storeF(24),
      ...get(I), ...i32(16), MUL, ...i32(WRITES_AT + at.pos), ADD, ...set(Q),
      ...get(Q), ...get(X), ...storeF(0),
      ...get(Q), ...get(Y), ...storeF(8),
      ...get(I), ...i32(4), MUL, ...i32(WRITES_AT + at.alive), ADD, ...i32(1), ...storeI(0),
      ...countTo(I, UNITS),
    ]),
  ];
}

export function program(at: Offsets | null): Program {
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, ...vec([[I64]]), ...vec([])]])),
    ...section(3, vec([[0], [0]])),
    ...section(5, vec([[0x01, 1, 1]])),
    ...section(6, vec([[I32, 0x00, ...i32(READS_AT), 0x0b], [I32, 0x00, ...i32(WRITES_AT), 0x0b]])),
    ...section(7, vec([
      [...name('memory'), 0x02, 0], [...name('reads_at'), 0x03, 0], [...name('writes_at'), 0x03, 1],
      [...name('init'), 0x00, 0], [...name('step'), 0x00, 1],
    ])),
    ...section(10, vec([
      func(at ? [[2, I32]] : [], at ? initBody() : []),
      func(at ? [[4, I32], [4, F64]] : [], at ? stepBody(at) : []),
    ])),
  ]);
  return { bytes, b64: bytes.toString('base64'), sha: createHash('sha256').update(bytes).digest('hex') };
}

export const WRITES: JsonObject = {
  pos: { type: 'vec2', count: UNITS, interpolate: 'linear' },
  alive: { type: 'i32', count: UNITS, interpolate: 'hold' },
};

export function piece(p: Program): JsonObject {
  return {
    seed: 546,
    items: { [ITEM]: { kind: 'logic@1', params: { program: p.sha, step_rate: STEP_RATE, writes: WRITES, budget: { fuel: FUEL_BUDGET } } } },
    assets: { [p.sha]: p.b64 },
  };
}

export function offsetsOf(reply: JsonObject): Offsets | string {
  const items = reply['items'];
  const item = isObject(items) ? items[ITEM] : undefined;
  const layout = isObject(item) ? item['layout'] : undefined;
  const entries = isObject(layout) && Array.isArray(layout['entries']) ? layout['entries'] : [];
  const at = (w: string): number | undefined => {
    const e = entries.find((x) => isObject(x) && x['region'] === 'writes' && x['name'] === w);
    return isObject(e) && typeof e['offset'] === 'number' ? e['offset'] : undefined;
  };
  const pos = at('pos'), alive = at('alive');
  if (pos === undefined || alive === undefined) return `the check reports no writes entries for pos and alive: ${show(reply).slice(0, 1500)}`;
  return { pos, alive };
}

export interface Live { call: (c: JsonObject) => Promise<JsonObject>; stop: () => void }
export function live(bin: string): Live {
  const child: ChildProcessWithoutNullStreams = spawn(bin, [], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  if (child.pid === undefined) throw Error('deep-logic did not start');
  const pid = child.pid;
  let buffer = '';
  let stderr = '';
  const waiting: ((line: string) => void)[] = [];
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d: string) => {
    buffer += d;
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      waiting.shift()?.(line);
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d: string) => { stderr += d; });
  child.stdin.on('error', () => undefined);
  const exited = new Promise<string>((res) => child.once('exit', (code, signal) => res(JSON.stringify({ ok: false, code: 'exited', status: code, signal, stderr: stderr.slice(-1500) }))));
  return {
    call: async (c) => {
      const got = new Promise<string>((res) => waiting.push(res));
      child.stdin.write(`${JSON.stringify(c)}\n`);
      const text = await Promise.race([got, exited]);
      let parsed: JsonValue;
      try { parsed = JSON.parse(text) as JsonValue; } catch { parsed = text; }
      return isObject(parsed) ? parsed : { ok: false, code: 'not_an_object', text: String(text).slice(0, 500) };
    },
    stop: () => {
      if (child.exitCode === null && child.signalCode === null) {
        try { process.kill(pid, 'SIGKILL'); } catch { return; }
      }
    },
  };
}

export function oneShot(bin: string, calls: JsonObject[]): JsonObject[] | string {
  const run = spawnSync(bin, [], { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB });
  if (run.error) return `deep-logic could not run: ${run.error.message}`;
  if (run.status !== 0) return `deep-logic exited ${run.status}: ${(run.stderr ?? '').slice(-1500)}`;
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  if (lines.length !== calls.length) return `deep-logic gave ${lines.length} replies to ${calls.length} calls: ${(run.stdout ?? '').slice(0, 1500)}`;
  return lines.map((l) => { try { const v = JSON.parse(l) as JsonValue; return isObject(v) ? v : { raw: l }; } catch { return { raw: l }; } });
}
