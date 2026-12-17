import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it, type TestContext } from 'vitest';
import { HZ, NODES, PARTS, index, rmsCurrents } from './grid.ts';
import { STATE_AT, WRITES_AT, program, type Program } from './object.ts';

const ID = '#1181.c7d086b8';
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BINS = ['/opt/homebrew/opt/rustup/bin', join(process.env['HOME'] ?? '', '.cargo', 'bin')].filter((d) => existsSync(d));
const LIMIT_MS = 0.1;
const RATE = 1000;
const RUNS = 5;
const ROUNDS = 5;
const STEPS_A_CALL = 10_000;
const WARM_STEPS = 2000;
const HEAD_BYTES = 8 * NODES.length + 8 * 8 * PARTS.length + 4 * PARTS.length;
const I_RMS_AT = STATE_AT + 8 * NODES.length;
// deadline: a release build of deep-logic that never ends fails the test instead of holding the lane
const BUILD_MS = 900_000;
// deadline: the build, the warm-up and the five runs end inside the lane's 20-minute cap, or the test fails
const TEST_MS = 1_020_000;

const CORES = cpus().length;
const PLANTED_LOAD = CORES + 7.25;
const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
os.loadavg = (): number[] => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };
interface Load { start: number; end: number }
interface IdleMark { at: number; ticks: unknown }
interface Verdict { status: string; reason?: string }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
}

const show = (v: unknown): string => JSON.stringify(v)?.slice(0, 1500) ?? String(v);
const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const rel = (got: number, want: number): number => Math.abs(got - want) / Math.abs(want);

const scratch = mkdtempSync(join(tmpdir(), 'deep-1181-4688-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

function releaseLogic(): string {
  const run = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-logic'], {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, ...(RUSTUP_BINS.length ? { PATH: `${RUSTUP_BINS.join(':')}:${process.env['PATH'] ?? ''}` } : {}) },
    // deadline: a release build that never ends fails the test instead of holding the lane past its cap
    timeout: BUILD_MS,
  });
  expect(run.error === undefined && run.status === 0, `cargo build --locked --release -p deep-logic: ${run.error?.message ?? ''} ${(run.stderr ?? '').slice(-3000)}`).toBe(true);
  const bin = join(scratch, 'deep-logic');
  copyFileSync(join(TARGET, 'release', 'deep-logic'), bin);
  return bin;
}

interface Driver { call(line: JsonObject): Promise<{ reply: JsonObject; ms: number }>; stop(): void }
function driver(bin: string): Driver {
  const child = spawn(bin, [], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (d: string) => { stderr += d; });
  const waiting: { resolve: (reply: JsonObject) => void; reject: (e: Error) => void }[] = [];
  createInterface({ input: child.stdout }).on('line', (l) => waiting.shift()?.resolve(JSON.parse(l) as JsonObject));
  child.on('exit', (code, signal) => {
    for (const w of waiting.splice(0)) w.reject(Error(`deep-logic ended (${code ?? signal}) before it replied: ${stderr.slice(-2000)}`));
  });
  return {
    call: (line) => new Promise((done, fail) => {
      const t0 = performance.now();
      waiting.push({ resolve: (reply) => done({ reply, ms: performance.now() - t0 }), reject: fail });
      child.stdin.write(`${JSON.stringify(line)}\n`);
    }),
    stop: () => { if (child.exitCode === null && child.signalCode === null) child.kill(); },
  };
}

interface Library { name: string; asset: string; assets: Record<string, string> }
async function circuitLibrary(d: Driver): Promise<Library> {
  const { reply } = await d.call({ call: 'first_party' });
  expect(reply['ok'], `first_party lists the build's first-party packs: ${show(reply)}`).toBe(true);
  const packs = Array.isArray(reply['packs']) ? reply['packs'].filter(isObject) : [];
  const pack = packs.find((p) => isObject(p['interfaces']) && isObject(p['interfaces']['circuit@1']));
  expect(pack, `a first-party pack declares circuit@1: ${packs.map((p) => `${String(p['name'])}@${String(p['version'])}`).join(', ')}`).toBeDefined();
  const libs = Object.entries(isObject(pack!['libs']) ? pack!['libs'] : {})
    .filter(([, e]) => isObject(e) && Array.isArray(e['implements']) && e['implements'].includes('circuit@1'));
  expect(libs.length, `the pack carries one reference library implementing circuit@1: ${show(pack!['libs'])}`).toBe(1);
  const [name, entry] = libs[0]!;
  const asset = isObject(entry) && typeof entry['asset'] === 'string' ? entry['asset'] : '';
  const assets = Object.fromEntries(Object.entries(isObject(reply['assets']) ? reply['assets'] : {}).filter((e): e is [string, string] => typeof e[1] === 'string'));
  expect(typeof assets[asset], `the build carries the reference library's asset ${asset}`).toBe('string');
  return { name, asset, assets };
}

type Writes = Record<string, { type: 'f64' | 'i32'; count?: number }>;
const STATE_WRITES: Writes = {
  v: { type: 'f64', count: NODES.length },
  i_rms: { type: 'f64', count: PARTS.length },
  i: { type: 'f64', count: PARTS.length },
  p: { type: 'f64', count: PARTS.length },
  r: { type: 'f64', count: PARTS.length },
  on: { type: 'i32', count: PARTS.length },
  energy: { type: 'f64', count: PARTS.length },
  kwh: { type: 'f64', count: PARTS.length },
  drift: { type: 'f64', count: PARTS.length },
  drift_x: { type: 'f64', count: PARTS.length },
};
const SEEN_WRITES: Writes = { seen: { type: 'f64' } };

function piece(lib: Library, p: Program, writes: Writes): JsonObject {
  return {
    seed: 1181,
    packs: [],
    items: {
      grid: {
        kind: 'logic@1',
        params: {
          program: p.sha,
          step_rate: RATE,
          writes: writes as unknown as JsonObject,
          circuit: { nodes: NODES, parts: PARTS } as unknown as JsonObject,
          budget: { fuel: 10_000_000 },
          links: [{ name: lib.name, asset: lib.asset }],
        },
      },
    },
    assets: { ...lib.assets, [p.sha]: p.b64 },
  };
}

const kinds = PARTS.map((p) => String(p['kind']));
const busyProgram = (copy: 'head' | 'seen'): Program => program({
  nodes: NODES.length, parts: kinds, solves: true, per: RATE,
  copy: copy === 'head' ? { from: STATE_AT, to: WRITES_AT, bytes: HEAD_BYTES } : { from: I_RMS_AT, to: WRITES_AT, bytes: 8 },
});
const idleProgram = (): Program => program({ nodes: NODES.length, parts: kinds, solves: false, per: RATE, copy: { from: I_RMS_AT, to: WRITES_AT, bytes: 8 } });

async function open(d: Driver, pc: JsonObject, what: string): Promise<string> {
  const { reply } = await d.call({ call: 'open', piece: pc, track: [] });
  expect(reply['ok'], `open takes the ${what} piece of 64 nodes and 128 parts linking circuit@1's reference library: ${show(reply)}`).toBe(true);
  return String(reply['session']);
}

function arraysAt(reply: JsonObject, k: number): JsonObject {
  const steps = Array.isArray(reply['steps']) ? reply['steps'].filter(isObject) : [];
  const at = steps.find((s) => s['step'] === k);
  expect(at && isObject(at['arrays']), `the step reply carries step ${k}'s arrays: ${show(reply)}`).toBe(true);
  return at!['arrays'] as JsonObject;
}
const numbers = (arrays: JsonObject, name: string): number[] => {
  const a = arrays[`grid.${name}`];
  expect(Array.isArray(a), `grid.${name} is among the step's arrays: ${show(Object.keys(arrays))}`).toBe(true);
  return (a as Json[]).map(Number);
};

async function stepTo(d: Driver, session: string, to: number, what: string): Promise<{ reply: JsonObject; ms: number }> {
  const r = await d.call({ call: 'step', session, to });
  expect([r.reply['ok'], r.reply['failed']], `the ${what} session steps to ${to} with no item failed: ${show(r.reply['issues'] ?? r.reply)}`).toEqual([true, []]);
  return r;
}

describe(`${ID} circuit@1's budget on the reference Mac`, () => {
  it('#1181.c7d086b8 a circuit of 64 nodes and 128 parts solves in under 0.1 ms a step: the release deep-logic, five runs judged by judgeLimit on each run\'s idle cores', async (ctx: TestContext) => {
    const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Benchmark;
    const machine = bench.fingerprint();
    const zeros: Load[] = Array.from({ length: RUNS }, () => ({ start: 0, end: 0 }));
    const probe = bench.judgeLimit({ limit: LIMIT_MS, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: zeros, idle: Array.from({ length: RUNS }, () => 1_000_000) });
    const fit = probe.status === 'PASS';
    if (!fit) ctx.skip(`INCONCLUSIVE: this machine isn't a fit reference Mac, so no budget result is read here: ${probe.reason ?? probe.status}`);

    expect([NODES.length, new Set(NODES).size, PARTS.length, new Set(PARTS.map((p) => p['id'])).size], 'the circuit is 64 nodes and 128 parts, each named once').toEqual([64, 64, 128, 128]);
    const bin = releaseLogic();
    const d = driver(bin);
    try {
      const lib = await circuitLibrary(d);
      const want = rmsCurrents();

      const checked = await open(d, piece(lib, busyProgram('head'), STATE_WRITES), 'checked');
      const two = await stepTo(d, checked, 1, 'checked');
      const a = arraysAt(two.reply, 1);
      const iRms = numbers(a, 'i_rms');
      const off = Object.entries(want).filter(([id, amps]) => !(rel(iRms[index(id)]!, amps) <= 1e-9)).map(([id, amps]) => `${id} ${iRms[index(id)]} A against ${amps} A`);
      expect(off, `at step 1 every source, fuse, feed, lamp and heater carries the rms current of a nodal solve of the circuit (230 V, ${HZ} Hz) within 1e-9 relative`).toEqual([]);
      const on = numbers(a, 'on');
      expect(on[index('main_fuse')], 'the 63 A slow fuse is closed').toBe(1);
      expect(rel(numbers(a, 'r')[index('lamp0')]!, 529), 'a 100 W lamp at 230 V is 529 ohms').toBeLessThanOrEqual(1e-12);

      const busy = await open(d, piece(lib, busyProgram('seen'), SEEN_WRITES), 'busy');
      const idle = await open(d, piece(lib, idleProgram(), SEEN_WRITES), 'idle');
      const at = { [busy]: -1, [idle]: -1 };
      const advance = async (session: string, n: number, what: string): Promise<{ ms: number; seen: number }> => {
        const to = at[session]! + n;
        const r = await stepTo(d, session, to, what);
        at[session] = to;
        return { ms: r.ms, seen: numbers(arraysAt(r.reply, to), 'seen')[0]! };
      };
      const warmBusy = await advance(busy, WARM_STEPS, 'busy');
      const warmIdle = await advance(idle, WARM_STEPS, 'idle');
      expect([rel(warmBusy.seen, want['mains']!) <= 1e-9, rel(warmIdle.seen, want['mains']!) > 1e-3], `what is timed is a solve: the busy program's source current is the nodal solve's ${want['mains']} A (got ${warmBusy.seen}), and its idle twin, which builds the same circuit and never calls solve, has no such current (got ${warmIdle.seen})`).toEqual([true, true]);

      const runs: number[] = [];
      const loads: Load[] = [];
      const idleCores: (number | null)[] = [];
      for (let run = 0; run < RUNS; run++) {
        const start = os.loadavg()[0]!;
        const mark = bench.idleMark();
        let busyMs = 0;
        let idleMs = 0;
        for (let round = 0; round < ROUNDS; round++) {
          const order = (run + round) % 2 === 0 ? [busy, idle] : [idle, busy];
          for (const session of order) {
            const r = await advance(session, STEPS_A_CALL, session === busy ? 'busy' : 'idle');
            if (session === busy) {
              busyMs += r.ms;
              expect(rel(r.seen, want['mains']!), `run ${run + 1}: the busy program still solves the circuit`).toBeLessThanOrEqual(1e-9);
            } else idleMs += r.ms;
          }
        }
        idleCores.push(bench.idleSince(mark));
        loads.push({ start, end: os.loadavg()[0]! });
        runs.push(Math.max(0, (busyMs - idleMs) / (ROUNDS * STEPS_A_CALL)));
      }
      expect(loads.every((l) => l.start > CORES && l.end > CORES), `the one-minute load the judge is given is planted above the ${CORES} cores: ${show(loads)}`).toBe(true);

      const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle: idleCores });
      const shown = `a step's solve of 64 nodes and 128 parts: ${runs.map((r) => r.toFixed(5)).join(', ')} ms against ${LIMIT_MS} ms; cores idle over each run ${idleCores.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; one-minute load given ${loads.map((l) => `${l.start.toFixed(2)}-${l.end.toFixed(2)}`).join(', ')} on ${CORES} cores; on ${String(machine['model'])}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
      console.log(`${ID} ${shown}`);
      expect(verdict.status, `FAIL ${shown}`).not.toBe('FAIL');
      expect(['PASS', 'INCONCLUSIVE'], `the judge reads five runs: ${shown}`).toContain(verdict.status);
      if (verdict.status === 'PASS') return;
      const everyRunIdle = idleCores.every((c) => c !== null && c >= 1000);
      if (fit && everyRunIdle) expect(verdict.status, `on a fit reference Mac that left a core or more idle over every run the judge reads INCONCLUSIVE, so it read something other than the runs' idle cores, such as the one-minute load planted at ${PLANTED_LOAD}: ${shown}`).toBe('PASS');
      ctx.skip(`INCONCLUSIVE ${shown}`);
    } finally {
      d.stop();
    }
    // deadline: the build, the warm-up and the five runs end inside the lane's 20-minute cap, or the test fails
  }, TEST_MS);
});
