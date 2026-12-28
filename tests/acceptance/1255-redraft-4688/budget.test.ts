import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { INTERFACE, ITEM, LATERAL, MOVERS, PAIRS, program, separation, windows, writes, type Json, type JsonObject } from './scene.ts';

interface OsModule { loadavg: () => number[]; cpus: () => unknown[] }
const os = createRequire(import.meta.url)('node:os') as OsModule;
const realLoadavg = os.loadavg;
const PLANTED_LOAD = os.cpus().length + 8;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BINS = ['/opt/homebrew/opt/rustup/bin', join(process.env['HOME'] ?? '', '.cargo', 'bin')].filter((d) => existsSync(d));
const cargoEnv = (more: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
  ...process.env,
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  ...(RUSTUP_BINS.length ? { PATH: `${RUSTUP_BINS.join(':')}:${process.env['PATH'] ?? ''}` } : {}),
  ...more,
});

const LIMIT_MS = 20;
const RUNS = 5;
const WARM_ROUNDS = 100;
const ROUNDS = 400;
const RATE = 60;
const VIEW_SPAN_S = 120;
const FUEL = 10_000_000;

interface Load { start: number; end: number }
interface Mark { at: number; ticks: unknown }
interface Verdict { status: string; reason?: string }
interface Reference { name: string; model: string; chip: string; memoryBytes: number }
interface Benchmark {
  references: Reference[];
  fingerprint(): Record<string, unknown>;
  idleMark(): Mark;
  idleSince(mark: Mark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
}

const dir = mkdtempSync(join(tmpdir(), 'deep-1255-4688-'));
let logicBin = '';
let watBin = '';
let buildError = '';

const tail = (s: string | null | undefined): string => (s ?? '').split('\n').filter((l) => !/Compiling|Finished|Blocking waiting|Downloaded|Downloading|Updating|Locking/.test(l)).join('\n').slice(-3000);

beforeAll(() => {
  const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-logic', '--bin', 'deep-logic'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, env: cargoEnv() });
  if (built.status !== 0) {
    buildError = `cargo build --locked --release -p deep-logic --bin deep-logic failed: ${built.error?.message ?? tail(built.stderr)}`;
    return;
  }
  logicBin = join(dir, 'deep-logic');
  copyFileSync(join(TARGET, 'release', 'deep-logic'), logicBin);
  const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))?.[1] ?? '';
  const watTarget = join(TARGET, 'acceptance-1255-redraft-4688-wat');
  const asm = spawnSync('cargo', ['build', '--locked', '--manifest-path', join(REPO, 'tests', 'acceptance', '416', 'interfaces', 'wat', 'Cargo.toml')], {
    cwd: tmpdir(), encoding: 'utf8', maxBuffer: 1 << 26, env: cargoEnv({ CARGO_TARGET_DIR: watTarget, RUSTUP_TOOLCHAIN: channel }),
  });
  if (asm.status !== 0) {
    buildError = `the assembler separation-pack.mjs names (tests/acceptance/416/interfaces/wat) didn't build: ${asm.error?.message ?? tail(asm.stderr)}`;
    return;
  }
  watBin = join(watTarget, 'debug', 'acceptance-416-wat');
  // deadline: a cold release build of deep-logic (wasmtime with cranelift) and the assembler's build on a reference Mac
}, 900_000);

afterAll(() => {
  os.loadavg = realLoadavg;
  syncBuiltinESMExports();
  rmSync(dir, { recursive: true, force: true });
});

const show = (v: Json | undefined): string => (JSON.stringify(v) ?? 'undefined').slice(0, 1500);
const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
function obj(v: Json | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${show(v)}`).toBe(true);
  return v as JsonObject;
}
function list(v: Json | undefined, what: string): Json[] {
  expect(Array.isArray(v), `${what} is a list: ${show(v)}`).toBe(true);
  return v as Json[];
}
function nums(v: Json | undefined, what: string): number[] {
  return list(v, what).map((x, i) => {
    expect(typeof x === 'number' && Number.isFinite(x), `${what}[${i}] is a number: ${show(x)}`).toBe(true);
    return x as number;
  });
}
const median = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2; };

function assemble(name: string, text: string): Buffer {
  const d = mkdtempSync(join(dir, 'wat-'));
  const file = join(d, `${name}.wat`);
  writeFileSync(file, text);
  const run = spawnSync(watBin, [d, '--program', file], { encoding: 'utf8' });
  expect(run.status, `the assembler takes the ${name} program: ${run.stderr ?? ''}`).toBe(0);
  return readFileSync(join(d, `${name}.wasm`));
}

function oneShot(calls: JsonObject[]): JsonObject[] {
  const run = spawnSync(logicBin, [], { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  expect(run.status, `deep-logic exits 0: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as Json);
  expect(lines.length, `deep-logic answers each of ${calls.length} calls`).toBe(calls.length);
  return lines.map((l, i) => obj(l, `reply ${i}`));
}

interface Library { link: { name: string; asset: string }; assets: Record<string, string> }
function library(): Library {
  const [reply] = oneShot([{ call: 'first_party' }]);
  expect(reply!['ok'], `first_party answers: ${show(reply)}`).toBe(true);
  const packs = list(reply!['packs'], 'first_party.packs').map((p, i) => obj(p, `first_party.packs[${i}]`));
  const pack = packs.find((p) => { const i = p['interfaces']; return isObject(i) && isObject(i[INTERFACE]); });
  expect(pack, `a first-party pack declares ${INTERFACE}`).toBeDefined();
  const libs = Object.entries(obj(pack!['libs'], 'the pack\'s libs')).filter(([, e]) => { const said = isObject(e) ? e['implements'] : null; return Array.isArray(said) && said.includes(INTERFACE); });
  expect(libs.length, `the pack carries one reference library implementing ${INTERFACE}: ${show(pack!['libs'])}`).toBe(1);
  const [name, entry] = libs[0]!;
  const asset = obj(entry, name)['asset'];
  expect(typeof asset, `${name}'s asset`).toBe('string');
  const assets = Object.fromEntries(Object.entries(obj(reply!['assets'], 'first_party.assets')).filter(([, v]) => typeof v === 'string')) as Record<string, string>;
  return { link: { name, asset: asset as string }, assets };
}

function piece(busy: boolean, lib: Library): JsonObject {
  const bytes = assemble(busy ? 'busy' : 'idle', program(busy));
  const sha = createHash('sha256').update(bytes).digest('hex');
  const params: JsonObject = {
    program: sha, step_rate: RATE, writes: writes() as unknown as JsonObject, separation: separation(), budget: { fuel: FUEL }, links: [lib.link],
  };
  return { seed: 1255, items: { [ITEM]: { kind: 'logic@1', params } }, assets: { ...lib.assets, [sha]: bytes.toString('base64') } };
}

interface Live { call: (c: JsonObject) => Promise<JsonObject>; stop: () => void }
function live(bin: string): Live {
  const child: ChildProcessWithoutNullStreams = spawn(bin, [], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  let buffer = '';
  let stderr = '';
  const waiting: ((line: string) => void)[] = [];
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d: string) => {
    buffer += d;
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) { const line = buffer.slice(0, nl); buffer = buffer.slice(nl + 1); waiting.shift()?.(line); }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d: string) => { stderr += d; });
  child.stdin.on('error', () => {});
  const pid = child.pid;
  if (pid === undefined) throw Error('deep-logic did not start');
  const exited = new Promise<string>((res) => child.once('exit', () => res(JSON.stringify({ ok: false, code: 'exited', stderr: stderr.slice(-1500) }))));
  return {
    call: async (c) => {
      const got = new Promise<string>((res) => waiting.push(res));
      child.stdin.write(`${JSON.stringify(c)}\n`);
      return obj(JSON.parse(await Promise.race([got, exited])) as Json, `deep-logic's reply to ${c['call']}`);
    },
    stop: () => { if (child.exitCode === null) { try { process.kill(pid, 'SIGKILL'); } catch { return; } } },
  };
}

describe('#1255.a22f4ff6 conflicts over forty movers and two hours, timed on the release deep-logic', () => {
  it('#1255.a22f4ff6 forty movers over two hours: conflicts over the whole span runs in under 20 ms on the reference Mac', async (ctx: TestContext) => {
    expect(buildError, 'the release deep-logic and the assembler build').toBe('');
    const lib = library();
    const pieces = [piece(true, lib), piece(false, lib)];

    const [play] = oneShot([{ call: 'playback', piece: pieces[0]!, track: [], steps: 1, at: [0] }]);
    expect(play!['ok'], `playback runs the busy piece: ${show(play)}`).toBe(true);
    const at0 = obj(obj(list(play!['arrays'], 'playback.arrays')[0], 'step 0')['arrays'], 'step 0 arrays');
    const arr = (name: string): number[] => nums(at0[`${ITEM}.${name}`], `${ITEM}.${name}`);
    expect(arr('fix_count'), `all ${MOVERS} movers are flown, each over its four fixes`).toEqual(Array(MOVERS).fill(4));
    const want = windows();
    expect(arr('win_count'), `conflicts over the two hours finds the ${PAIRS} crossings' windows and no other`).toEqual([PAIRS]);
    const [a, b, from, to, min, row] = ['win_a', 'win_b', 'win_from', 'win_to', 'win_min', 'win_row'].map(arr);
    for (const [k, w] of want.entries()) {
      expect([a![k], b![k], min![k], row![k]], `window ${k} is pair ${w.a}, ${w.b} under the table's ${LATERAL} m`).toEqual([w.a, w.b, LATERAL, -1]);
      expect(Math.abs(from![k]! - w.from) <= 1e-3 && Math.abs(to![k]! - w.to) <= 1e-3, `window ${k} runs ${from![k]} to ${to![k]} s, the analytic ${w.from} to ${w.to} s within 1e-3 s`).toBe(true);
    }

    const { references, fingerprint, idleMark, idleSince, judgeLimit } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
    const sessions = [live(logicBin), live(logicBin)];
    const kinds = ['busy', 'idle'];
    const runs: number[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    try {
      const ids: string[] = [];
      for (const [i, s] of sessions.entries()) {
        const opened = await s.call({ call: 'view', piece: pieces[i]!, track: [], span: VIEW_SPAN_S });
        expect(opened['ok'], `view opens the ${kinds[i]} piece: ${show(opened)}`).toBe(true);
        ids.push(String(opened['session']));
      }
      let k = 0;
      const round = async (): Promise<(number | null)[]> => {
        k += 1;
        const out: (number | null)[] = [];
        for (const [i, s] of sessions.entries()) {
          const f = await s.call({ call: 'frame', session: ids[i]!, seek: (k + 0.5) / RATE });
          expect([f['ok'], f['traps'] ?? []], `the ${kinds[i]} frame at step ${k} runs and traps nothing: ${show(f)}`).toEqual([true, []]);
          const ns = f['eval_ns'];
          out.push(f['steps'] === 1 && typeof ns === 'number' ? ns / 1e6 : null);
        }
        return out;
      };
      for (let w = 0; w < WARM_ROUNDS; w++) await round();
      for (let r = 0; r < RUNS; r++) {
        const got: number[][] = [[], []];
        const start = os.loadavg()[0]!;
        const mark = idleMark();
        for (let f = 0; f < ROUNDS; f++) (await round()).forEach((x, i) => { if (x !== null) got[i]!.push(x); });
        idle.push(idleSince(mark));
        loads.push({ start, end: os.loadavg()[0]! });
        expect(got.map((g) => g.length >= ROUNDS / 2), `run ${r + 1}: at least ${ROUNDS / 2} one-step frames of each piece`).toEqual([true, true]);
        runs.push(Math.max(0, median(got[0]!) - median(got[1]!)));
      }
    } finally {
      for (const s of sessions) s.stop();
    }

    const machine = fingerprint();
    const verdict = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const shown = `conflicts(0, 7200) over ${MOVERS} movers: ${runs.map((x) => x.toFixed(4)).join(', ')} ms against ${LIMIT_MS} ms, cores idle over each run ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}, one-minute load planted at ${PLANTED_LOAD} on ${os.cpus().length} cores, on ${String(machine['model'])} macOS ${String(machine['macosBuild'])}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(`#1255.a22f4ff6 ${shown}`);
    expect(verdict.status, `FAIL ${shown}`).not.toBe('FAIL');
    expect(verdict.status, `BLOCKED ${shown}`).not.toBe('BLOCKED');

    const coresFree = idle.every((c) => c !== null && c >= 1000);
    const ref = references[0]!;
    const fit = { model: ref.model, chip: ref.chip, memoryBytes: ref.memoryBytes, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: 'a fit reference Mac' };
    if (coresFree) {
      const onFit = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: fit, loads, idle });
      expect(onFit.status, `these five runs, each leaving a core or more idle, read on a fit ${ref.name} beside a planted load of ${PLANTED_LOAD}: ${onFit.status}${onFit.reason ? ` (${onFit.reason})` : ''}; a judge that reads INCONCLUSIVE here decided by the load`).not.toBe('INCONCLUSIVE');
    }
    const machineFit = judgeLimit({ limit: 1, runs: Array(RUNS).fill(0), fingerprint: machine, loads, idle: Array(RUNS).fill(1000) }).status === 'PASS';
    if (verdict.status === 'PASS') return;
    expect(machineFit && coresFree, `INCONCLUSIVE on a fit reference Mac with every run leaving a core or more idle: the judge read the load. ${shown}`).toBe(false);
    ctx.skip(`INCONCLUSIVE ${shown}`);
    // deadline: one warm-up and five runs of 2,100 frame pairs on the release build, plus first_party, playback and two view checks
  }, 600_000);
});
