import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };
interface Load { start: number; end: number }
interface IdleMark { at: number; ticks: unknown }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Judged;
}
interface OsObject { loadavg: () => number[]; cpus: () => readonly unknown[] }

const os = createRequire(import.meta.url)('node:os') as OsObject;
const CORES = os.cpus().length;
const PINNED = CORES + 8;
os.loadavg = () => [PINNED, PINNED, PINNED];
syncBuiltinESMExports();

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const MIN = 60_000;
const FLICKS = 705_600_000;
const JOURNEY_S = 30;
const STEPS_PER_S = 120;
const LIMIT_MS = 2000;
const RUNS = 5;
const ROW = 'ask:01MCBHM300GP83QANM5WDCWNNP';

const launchCall: JsonObject = { call: 'launch', launch: { from: 'fixture', center: 'deepbuild/needs-you', clock: 'virtual', size: [1512, 2048] } };
const hoverCall: JsonObject = { call: 'act', locator: { id: ROW }, act: { kind: 'hover' } };
const holdCall: JsonObject = {
  call: 'wait_for',
  wait_for: { t: JOURNEY_S * FLICKS },
  // deadline: virtual milliseconds the replica may run before it answers the 30 s hold, past the journey's 30 s
  timeout: 2 * JOURNEY_S * 1000,
};

const temp = mkdtempSync(join(tmpdir(), 'deep-1427-4688-'));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

const show = (v: unknown, n = 800): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

function blocked(reason: string): never {
  throw Error(`BLOCKED: ${reason}; this is not a pass`);
}

function releaseDrive(): string {
  const args = ['build', '--locked', '--release', '-p', 'deep-replica', '--bin', 'deep-drive'];
  const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'build', '--', 'cargo', ...args], {
    cwd: REPO,
    env: { ...process.env, CARGO_INCREMENTAL: '0' },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    // deadline: a release build of deep-drive from a cold target, inside the lane's 20-minute cap
    timeout: 14 * MIN,
  });
  if (r.error) blocked(`cargo ${args.join(' ')} could not run: ${r.error.message}`);
  if (r.status !== 0) blocked(`cargo ${args.join(' ')} failed (exit ${String(r.status)}): ${(r.stderr ?? '').slice(-3000)}`);
  const bin = join(temp, 'deep-drive');
  copyFileSync(join(TARGET, 'release', 'deep-drive'), bin);
  return bin;
}

interface Drive { call(line: JsonObject): Promise<JsonObject>; end(): Promise<void> }

async function startDrive(bin: string): Promise<Drive> {
  const home = mkdtempSync(join(temp, 'home-'));
  mkdirSync(join(home, 'out'));
  const child = spawn(bin, ['--out', join(home, 'out')], { cwd: REPO, env: { ...process.env, HOME: home }, stdio: ['pipe', 'pipe', 'pipe'] });
  const said: string[] = [];
  child.stderr.on('data', (chunk: Buffer) => { said.push(chunk.toString('utf8')); });
  const waiting: ((line: JsonObject) => void)[] = [];
  createInterface({ input: child.stdout }).on('line', (line) => {
    let value: JsonValue;
    try { value = JSON.parse(line) as JsonValue; } catch { value = { ok: false, error: `not JSON: ${line.slice(0, 300)}` }; }
    waiting.shift()?.(isObject(value) ? value : { ok: false, error: show(value) });
  });
  const exited = new Promise<void>((done) => child.once('exit', (code) => {
    for (const w of waiting.splice(0)) w({ ok: false, error: `deep-drive exited ${String(code)}: ${said.join('').slice(-1500)}` });
    done();
  }));
  const next = (): Promise<JsonObject> => new Promise((done) => waiting.push(done));
  const ready = await next();
  if (ready['ready'] !== true) blocked(`the release deep-drive did not say it was ready: ${show(ready)}`);
  return {
    async call(line) {
      const reply = next();
      child.stdin.write(`${JSON.stringify(line)}\n`);
      return reply;
    },
    async end() {
      child.stdin.end();
      await exited;
    },
  };
}

async function must(drive: Drive, what: string, line: JsonObject): Promise<JsonObject> {
  const reply = await drive.call(line);
  if (reply['ok'] !== true) blocked(`${what}: ${show(reply)}`);
  return reply;
}

async function plainJourney(drive: Drive): Promise<number> {
  const at = performance.now();
  const launched = await must(drive, 'the plain journey\'s launch', launchCall);
  const replica = launched['replica'] ?? null;
  await must(drive, 'the plain journey\'s hover', { ...hoverCall, replica });
  const held = await must(drive, 'the plain journey\'s 30 s hold', { ...holdCall, replica });
  await must(drive, 'the plain journey\'s close', { call: 'close', replica });
  const ms = performance.now() - at;
  expect(Number(held['t']), `the plain journey runs ${JOURNEY_S} s of the virtual clock: ${show(held)}`).toBeGreaterThanOrEqual(JOURNEY_S * FLICKS);
  return ms;
}

async function checkedJourney(drive: Drive): Promise<number> {
  const at = performance.now();
  const reply = await drive.call({ call: 'motion_check', motion_check: { journey: [launchCall, hoverCall, holdCall] } });
  const ms = performance.now() - at;
  if (reply['ok'] !== true) blocked(`motion_check on the 30 s journey: ${show(reply)}`);
  const frames = Number(isObject(reply['recording']) ? reply['recording']['frames'] : NaN);
  expect(frames, `the check recorded every 1/120 s step of the ${JOURNEY_S} s journey: ${show(reply['recording'])}`).toBeGreaterThanOrEqual(JOURNEY_S * STEPS_PER_S);
  expect(String(reply['pacing']), 'the check answered its findings, saying pacing was not measured').toMatch(/^pacing not measured/);
  return ms;
}

const fiveZeros = (): number[] => Array.from({ length: RUNS }, () => 0);

function fitReference(bench: Benchmark, machine: unknown): boolean {
  const probe = bench.judgeLimit({
    limit: 1,
    runs: fiveZeros(),
    fingerprint: machine,
    loads: Array.from({ length: RUNS }, () => ({ start: 0, end: 0 })),
    idle: Array.from({ length: RUNS }, () => 1000),
  });
  return probe.status === 'PASS';
}

describe('#1427.dd0b4e03 the motion check\'s cost on a 30-second journey, judged on each run\'s idle cores', () => {
  it('#1427.dd0b4e03 the check adds under 2 s to a 30-second journey: motion_check over the journey less the same journey unchecked, release deep-drive, five runs after a warm-up', async (ctx) => {
    if (process.platform !== 'darwin') return ctx.skip(`INCONCLUSIVE: deep-drive draws on macOS only; this is ${process.platform}`);
    const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
    const machine = bench.fingerprint();
    if (!fitReference(bench, machine)) return ctx.skip(`INCONCLUSIVE: not a fit reference Mac, so the budget isn't judged here (${show(machine, 600)})`);
    const drive = await startDrive(releaseDrive());
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    const runs: number[] = [];
    const pairs: string[] = [];
    try {
      await checkedJourney(drive);
      await plainJourney(drive);
      for (let k = 0; k < RUNS; k++) {
        const start = os.loadavg()[0] ?? NaN;
        const mark = bench.idleMark();
        let plain: number;
        let checked: number;
        if (k % 2 === 0) {
          plain = await plainJourney(drive);
          checked = await checkedJourney(drive);
        } else {
          checked = await checkedJourney(drive);
          plain = await plainJourney(drive);
        }
        idle.push(bench.idleSince(mark));
        loads.push({ start, end: os.loadavg()[0] ?? NaN });
        runs.push(Math.max(0, checked - plain));
        pairs.push(`${checked.toFixed(0)} − ${plain.toFixed(0)}`);
      }
    } finally {
      await drive.end();
    }
    expect(loads.every((l) => l.start > CORES && l.end > CORES), `the one-minute load the judge is given is pinned above the ${CORES} cores: ${show(loads)}`).toBe(true);
    const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const told = `ms the check adds, checked − plain per run: ${pairs.join(', ')} → ${runs.map((x) => x.toFixed(0)).join(', ')} against ${LIMIT_MS}; cores idle over each run ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; one-minute load given ${PINNED} on ${CORES} cores: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(told);
    expect(verdict.status, told).not.toBe('FAIL');
    const judgeable = fitReference(bench, machine) && idle.every((c) => c !== null && c >= 1000);
    if (verdict.status === 'INCONCLUSIVE' && judgeable) expect(verdict.status, `a fit reference Mac with a core or more idle over every run reads INCONCLUSIVE: the judge read the load. ${told}`).toBe('PASS');
    if (verdict.status !== 'PASS') return ctx.skip(`INCONCLUSIVE: ${told}`);
    expect(verdict.status, told).toBe('PASS');
  },
  // deadline: the release build, a warm-up and five runs of two 30 s journeys, under the lane's 20-minute cap
  19 * MIN);
});
