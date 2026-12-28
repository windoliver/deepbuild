import { execFile, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import type { CheckResult } from '../../../packages/conformance/src/index.ts';
import { openExtensionHost, openTrust, packageDigest } from '../../../packages/extension-host/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { openSupervisor } from '../../../packages/supervisor/src/index.ts';

export type Obj = Record<string, any>;
export type { CheckResult };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const FLICKS = 705_600_000;
export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const sha256 = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');
export const tempDir = (tag: string): string => mkdtempSync(join(tmpdir(), `dd184m-${tag}-`));
export const said = (v: unknown, n = 600): string => (JSON.stringify(v) ?? String(v)).slice(0, n);

export function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v as Obj).sort().map((k) => `${JSON.stringify(k)}:${canon((v as Obj)[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? 'null';
}

export const GRID = [
  '........',
  '.######.',
  '.#....#.',
  '.#.##.#.',
  '...##...',
  '##.##.##',
  '##......',
  '#######E',
] as const;
export const SIDE = 8;
export const START: readonly [number, number] = [0, 0];
export const EXIT: readonly [number, number] = [7, 7];
export const DIRS: readonly (readonly [number, number])[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

const open = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < SIDE && y < SIDE && GRID[y]![x] !== '#';

export function shortestRoute(): { cells: [number, number][]; dirs: number[] } {
  const key = (x: number, y: number): number => y * SIDE + x;
  const from = new Map<number, { prev: number; dir: number }>([[key(START[0], START[1]), { prev: -1, dir: -1 }]]);
  const queue: [number, number][] = [[START[0], START[1]]];
  while (queue.length) {
    const [x, y] = queue.shift()!;
    if (x === EXIT[0] && y === EXIT[1]) break;
    DIRS.forEach(([dx, dy], d) => {
      const nx = x + dx;
      const ny = y + dy;
      if (open(nx, ny) && !from.has(key(nx, ny))) {
        from.set(key(nx, ny), { prev: key(x, y), dir: d });
        queue.push([nx, ny]);
      }
    });
  }
  const cells: [number, number][] = [];
  const dirs: number[] = [];
  for (let k = key(EXIT[0], EXIT[1]); k !== -1; k = from.get(k)!.prev) {
    cells.unshift([k % SIDE, Math.floor(k / SIDE)]);
    if (from.get(k)!.dir >= 0) dirs.unshift(from.get(k)!.dir);
  }
  return { cells, dirs };
}

export function openNeighbours(x: number, y: number): number {
  return DIRS.filter(([dx, dy]) => open(x + dx, y + dy)).length;
}

const escaped = (bytes: number[]): string => bytes.map((b) => `\\${b.toString(16).padStart(2, '0')}`).join('');

export function mazeWat(): string {
  const cells = GRID.flatMap((row) => [...row].map((c) => (c === '#' ? 1 : c === 'E' ? 2 : 0)));
  return `(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 1024))
  (global (export "writes_at") i32 (i32.const 2048))
  (data (i32.const 0) "${escaped(cells)}")
  (global $x (mut i32) (i32.const ${START[0]}))
  (global $y (mut i32) (i32.const ${START[1]}))
  (global $won (mut i32) (i32.const 0))
  (func (export "init") (param $seed i64))
  (func $move (param $d i32)
    (local $nx i32) (local $ny i32) (local $c i32)
    (local.set $nx (global.get $x))
    (local.set $ny (global.get $y))
    (if (i32.eq (local.get $d) (i32.const 0)) (then (local.set $ny (i32.sub (local.get $ny) (i32.const 1)))))
    (if (i32.eq (local.get $d) (i32.const 1)) (then (local.set $nx (i32.add (local.get $nx) (i32.const 1)))))
    (if (i32.eq (local.get $d) (i32.const 2)) (then (local.set $ny (i32.add (local.get $ny) (i32.const 1)))))
    (if (i32.eq (local.get $d) (i32.const 3)) (then (local.set $nx (i32.sub (local.get $nx) (i32.const 1)))))
    (if (i32.ge_u (local.get $nx) (i32.const ${SIDE})) (then (return)))
    (if (i32.ge_u (local.get $ny) (i32.const ${SIDE})) (then (return)))
    (local.set $c (i32.load8_u (i32.add (i32.mul (local.get $ny) (i32.const ${SIDE})) (local.get $nx))))
    (if (i32.eq (local.get $c) (i32.const 1)) (then (return)))
    (global.set $x (local.get $nx))
    (global.set $y (local.get $ny))
    (if (i32.eq (local.get $c) (i32.const 2)) (then (global.set $won (i32.const 1)))))
  (func (export "step") (param $k i64)
    (local $n i32) (local $j i32)
    (local.set $n (i32.load (i32.const 1024)))
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $j) (local.get $n)))
      (if (i32.eqz (global.get $won))
        (then (call $move (i32.trunc_f64_s (f64.load (i32.add (i32.const 1040) (i32.shl (local.get $j) (i32.const 4))))))))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br $each)))
    (i32.store (i32.const 2048) (global.get $x))
    (i32.store (i32.const 2052) (global.get $y))
    (i32.store (i32.const 2056) (global.get $won))))
`;
}

export function routeBotWat(): string {
  const { cells, dirs } = shortestRoute();
  return `(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 1024))
  (global (export "writes_at") i32 (i32.const 2048))
  (data (i32.const 0) "${escaped(cells.flat())}")
  (data (i32.const 256) "${escaped(dirs)}")
  (global $press (mut i32) (i32.const 0))
  (global $serial (mut i32) (i32.const 0))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (local $x i32) (local $y i32) (local $i i32)
    (local.set $x (i32.load (i32.const 1024)))
    (local.set $y (i32.load (i32.const 1028)))
    (block $found (loop $each
      (br_if $found (i32.ge_u (local.get $i) (i32.const ${dirs.length})))
      (if (i32.and
            (i32.eq (i32.load8_u (i32.shl (local.get $i) (i32.const 1))) (local.get $x))
            (i32.eq (i32.load8_u (i32.add (i32.shl (local.get $i) (i32.const 1)) (i32.const 1))) (local.get $y)))
        (then
          (global.set $press (i32.load8_u (i32.add (i32.const 256) (local.get $i))))
          (global.set $serial (i32.add (local.get $i) (i32.const 1)))
          (br $found)))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $each)))
    (f64.store (i32.const 2048) (f64.convert_i32_u (global.get $press)))
    (f64.store (i32.const 2056) (f64.convert_i32_u (global.get $serial)))))
`;
}

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const BIN = join(tmpdir(), `dd184m-bin-${userInfo().uid}-${sha256(REPO).slice(0, 8)}`);
const CARGO_ENV = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0' };

function cargo(args: string[], cwd: string, env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile('cargo', ['build', '--locked', '-q', ...args], { cwd, env, maxBuffer: 64 * 1024 * 1024 }, (error, _out, stderr) => {
      if (!error) return resolve();
      reject(Error(`BLOCKED: cargo build ${args.join(' ')} failed: ${String(stderr).slice(-2000)}`));
    });
  });
}

function keep(from: string, as: string): string {
  mkdirSync(BIN, { recursive: true });
  const out = join(BIN, as);
  const next = `${out}.${process.pid}.new`;
  copyFileSync(from, next);
  renameSync(next, out);
  return out;
}

let drive: Promise<string> | undefined;
export function driveBin(): Promise<string> {
  drive ??= (async () => {
    if (process.platform !== 'darwin') blocked(`#184 runs on macOS only, and deep-drive's replica exits on ${process.platform}`);
    await cargo(['-p', 'deep-replica', '--bin', 'deep-drive'], REPO, CARGO_ENV);
    return keep(join(TARGET, 'debug', 'deep-drive'), 'deep-drive');
  })();
  return drive;
}

let wat: Promise<string> | undefined;
function assembler(): Promise<string> {
  wat ??= (async () => {
    const copy = join(tempDir('wat-crate'), 'wat');
    cpSync(join(REPO, 'tests', 'acceptance', '533', 'wat'), copy, { recursive: true });
    const lock = join(copy, 'Cargo.lock');
    writeFileSync(lock, readFileSync(lock, 'utf8').replace(/\n\[\[patch\.unused\]\]\n(?:[^\n[][^\n]*\n?)*/g, '\n'));
    const target = join(TARGET, 'acceptance-184-redraft-3442-maze-wat');
    await cargo(['--manifest-path', join(copy, 'Cargo.toml')], copy, { ...CARGO_ENV, CARGO_TARGET_DIR: target });
    return keep(join(target, 'debug', 'acceptance-533-wat'), 'acceptance-533-wat');
  })();
  return wat;
}

export interface Program { bytes: Buffer; sha: string }
export async function assemble(name: string, text: string): Promise<Program> {
  const bin = await assembler();
  const dir = tempDir('wasm');
  const file = join(dir, `${name}.wat`);
  writeFileSync(file, text);
  const run = spawnSync(bin, [dir, file], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (run.status !== 0) throw Error(`the assembler refused ${name}: ${(run.stderr ?? '').slice(-2000)}`);
  const bytes = readFileSync(join(dir, `${name}.wasm`));
  return { bytes, sha: sha256(bytes) };
}

const children = new Set<ChildProcess>();
afterAll(() => {
  for (const child of children) if (child.exitCode === null && child.pid !== undefined) try { process.kill(child.pid, 'SIGKILL'); } catch { void 0; }
});

function lines(child: ChildProcess): (ms: number) => Promise<Obj> {
  let buffer = '';
  const waiting: ((line: Obj) => void)[] = [];
  const ready: Obj[] = [];
  let ended = false;
  child.stdout!.setEncoding('utf8').on('data', (d: string) => {
    buffer += d;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const line = buffer.slice(0, i);
      buffer = buffer.slice(i + 1);
      let parsed: Obj;
      try { parsed = JSON.parse(line) as Obj; } catch { parsed = { unparsed: line.slice(0, 600) }; }
      const wake = waiting.shift();
      if (wake) wake(parsed);
      else ready.push(parsed);
    }
  });
  child.on('exit', () => { ended = true; for (const wake of waiting.splice(0)) wake({ exited: true }); });
  return (ms) => {
    const got = ready.shift();
    if (got) return Promise.resolve(got);
    if (ended) return Promise.resolve({ exited: true });
    return new Promise((resolve) => {
      // deadline: bounds the wait for deep-drive's next JSON line, so a replica that hangs fails instead of holding the suite
      const timer = setTimeout(() => resolve({ timedOut: ms }), ms);
      waiting.push((line) => { clearTimeout(timer); resolve(line); });
    });
  };
}

export interface Played { piece: string; call: Obj; reply: Obj }

export class Replicas {
  readonly log: Played[] = [];
  private busy = 0;
  private readonly queue: (() => void)[] = [];
  private readonly docs = new Map<string, Obj>();
  readonly evidence = tempDir('evidence');
  constructor(private readonly bin: string, private readonly cap: number) {}

  store(p: Program): void {
    const dir = join(this.evidence, p.sha.slice(0, 2));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, p.sha.slice(2)), p.bytes);
  }

  putDocument(doc: string, document: Obj): string {
    this.docs.set(`${doc}@1`, document);
    return `${doc}@1`;
  }

  private async slot(): Promise<() => void> {
    if (this.busy >= this.cap) await new Promise<void>((go) => this.queue.push(go));
    this.busy++;
    return () => {
      this.busy--;
      this.queue.shift()?.();
    };
  }

  private async once(call: Obj): Promise<Obj> {
    const dir = tempDir('replica');
    const out = join(dir, 'out');
    mkdirSync(out, { recursive: true });
    const child = spawn(this.bin, ['--out', out], { cwd: REPO, env: { ...process.env, HOME: dir }, stdio: ['pipe', 'pipe', 'pipe'] });
    children.add(child);
    child.stdin!.on('error', () => undefined);
    let err = '';
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { err = (err + d).slice(-4000); });
    const next = lines(child);
    const exited = new Promise<void>((done) => child.on('exit', () => done()));
    try {
      // deadline: a fresh replica's start, bounded so one that never says ready fails
      const ready = await next(300_000);
      if (ready['ready'] !== true) blocked(`deep-drive didn't say {"ready": true}: ${said(ready)} ${err.slice(-600)}`);
      child.stdin!.write(`${JSON.stringify(call)}\n`);
      // deadline: one play of 120 s of the maze, bounded so a replica that never answers fails
      const reply = await next(600_000);
      if (reply['exited'] || reply['timedOut'] || reply['unparsed'] !== undefined) blocked(`deep-drive gave no JSON reply to a play: ${said(reply)} ${err.slice(-600)}`);
      return reply;
    } finally {
      child.stdin!.end();
      const gone = await Promise.race([exited.then(() => true), new Promise<boolean>((done) => {
        // deadline: a replica's exit once its stdin ends, after which it is killed by its PID
        setTimeout(() => done(false), 10_000).unref();
      })]);
      if (!gone && child.pid !== undefined) try { process.kill(child.pid, 'SIGKILL'); } catch { void 0; }
      children.delete(child);
    }
  }

  readonly replica = async (c: Obj): Promise<Obj> => {
    const { call: _call, piece, ...run } = c;
    const document = this.docs.get(String(piece));
    if (!document) return { ok: false, error: { code: 'not_found', message: `no revision ${String(piece)} is recorded` } };
    const release = await this.slot();
    try {
      const reply = await this.once({ ...run, call: 'play', document, evidence: this.evidence });
      this.log.push({ piece: String(piece), call: run, reply });
      return reply;
    } finally {
      release();
    }
  };
}

export const PLAYTEST_DIR = join(REPO, 'packages', 'checks', 'playtest');
export const PLAYTEST_ID = 'deepbuild/playtest';

const closers: (() => Promise<void>)[] = [];
// deadline: closing the host, record and supervisor at the file's end, bounded so a close that hangs fails
afterAll(async () => { for (const close of closers.splice(0)) await close().catch(() => undefined); }, 120_000);

export async function openHub(replicas: Replicas, docs: string[]): Promise<Obj> {
  const dir = tempDir('hub');
  const home = join(dir, 'deepbuild');
  mkdirSync(home, { recursive: true });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } } as never);
  const trust = await openTrust({ record, now: Date.now } as never);
  expect(existsSync(join(PLAYTEST_DIR, 'deepbuild.json')), 'the playtest plug-in is a first-party package at packages/checks/playtest').toBe(true);
  const manifest = JSON.parse(readFileSync(join(PLAYTEST_DIR, 'deepbuild.json'), 'utf8')) as Obj;
  const release = [{ id: PLAYTEST_ID, version: String(manifest['version']), digest: packageDigest(PLAYTEST_DIR) }];
  const host = (await openExtensionHost({ record, asks, supervisor, trust, home, release, now: Date.now, replica: replicas.replica } as never)) as unknown as Obj;
  closers.push(async () => {
    await host['close']().catch(() => undefined);
    await supervisor.close().catch(() => undefined);
    await record.close().catch(() => undefined);
  });
  await host['ready']();
  const installed = await host['install']({ from: PLAYTEST_DIR, builtBy: null, grant: { docs } });
  const conformance = await host['check'](installed);
  expect(conformance.passed, `${PLAYTEST_ID} passes conformance: ${said(conformance, 2000)}`).toBe(true);
  const load = await host['load'](installed);
  expect(load.status === 'loaded' && load.place, `${PLAYTEST_ID} loads in the hub: ${said(load)}`).toBe('hub');
  return host;
}

export async function runPlaytest(host: Obj, input: Obj): Promise<CheckResult> {
  const spec = { kind: 'playtest', runner: 'deep.canvas.play', inputs: [], depth: 'journey', oracle: 'code', contract: null, play: input };
  // deadline: the check run's own bound, the time its 40 runs and their replays may take before the host ends it
  return (await host['runCheck']('playtest', spec, { checkout: tempDir('checkout'), deadline: 1_000_000 })) as CheckResult;
}

export const shown = (r: CheckResult): string =>
  `${r.outcome}, testsRun ${r.testsRun}; failures: ${r.failures.map((f) => `[${f.test}] ${f.message}`).join(' | ').slice(0, 3000) || '(none)'}`;

export const valuesOf = (reply: Obj, path: string): unknown[] => {
  const v = (reply['values'] as Obj | undefined)?.[path];
  return Array.isArray(v) ? v : [];
};
export const scalar = (v: unknown): number => Number(Array.isArray(v) ? v[0] : v);
export const cellOf = (v: unknown): [number, number] => (Array.isArray(v) ? [Number(v[0]), Number(v[1])] : [NaN, NaN]);
