import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, type TestContext } from 'vitest';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CORES = cpus().length;
const PINNED = 2 * CORES + 1;
const kernel = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
kernel.loadavg = () => [PINNED, PINNED, PINNED];
syncBuiltinESMExports();
const loadNow = (): number => kernel.loadavg()[0] ?? Number.NaN;

const TARGET = 'lists_1477';
const RUNS = 5;
const UPDATE_P99_MS = 4;
const WORKING_SET_MB = 64;
const MB = 1_000_000;
const ALLOCATIONS_PER_FRAME = 200;
const SORT_MS = 40;
const SORT_ROWS = 1_000_000;
const TABLE_ROWS = 100_000;
const COLUMNS = 8;
const SECONDS = 8;
const MINUTE = 60_000;
const BUILD_MS = 12 * MINUTE;
const MEASURE_MS = 6 * MINUTE;
const ARM_MS = 2 * MINUTE;
const SESSION_MS = 2 * MINUTE;
const TEST_MS = 19 * MINUTE;
const HARDWARE = ['model', 'chip', 'memoryBytes'] as const;
const CONDITIONS = ['power', 'lowPowerMode', 'thermalState', 'macosBuild'] as const;
const TABLE_ARMS = ['blank', 'kit', 'panel', 'list-10k', 'list-100k'] as const;

type Machine = Record<string, unknown>;
interface Load { start: number; end: number }
interface IdleMark { at: number; ticks: unknown }
interface Verdict { status: string; reason?: string }
interface Benchmark {
  fingerprint(): Machine;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
}
interface Raw { p99_ms?: number; allocations_per_frame?: number; working_set_bytes?: number | null; data_bytes?: number }
interface ArmLine { arm?: string; status?: string; reason?: string; rows?: number; columns?: number; seconds?: number; frames?: number; raw?: Raw; fingerprint?: Machine | null; list?: string }
interface Reading { name: string; line: ArmLine; idle: number | null; load: Load }
interface Round { blank: Reading; list: Reading; ours: Reading }
interface RecordFile { arms?: Record<string, ArmLine>; decision?: unknown }
interface Series { runs: number[]; idle: (number | null)[]; loads: Load[] }
interface Limit { what: string; limit: number; series: Series }
interface Artifact { reason?: string; target?: { name?: string }; executable?: string | null }

const dir = mkdtempSync(join(tmpdir(), 'deep-1477-redraft-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let benchRead: Promise<Benchmark> | null = null;
const bench = (): Promise<Benchmark> => (benchRead ??= import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<Benchmark>);

function canJudge(b: Benchmark, machine: Machine): boolean {
  const probe = b.judgeLimit({
    limit: 1,
    runs: Array.from({ length: RUNS }, () => 0),
    fingerprint: machine,
    loads: Array.from({ length: RUNS }, () => ({ start: 0, end: 0 })),
    idle: Array.from({ length: RUNS }, () => CORES * 1000),
  });
  return probe.status === 'PASS';
}

const hardwareOf = (machine: Machine | null | undefined): Record<string, unknown> => Object.fromEntries(HARDWARE.map((key) => [key, machine?.[key] ?? null]));
const shownIdle = (idle: (number | null)[]): string => idle.map((cores) => (cores === null ? 'unread' : (cores / 1000).toFixed(2))).join(', ');
const shownLoads = (loads: Load[]): string => loads.map((l) => `${l.start.toFixed(1)}/${l.end.toFixed(1)}`).join(', ');

function decide(ctx: TestContext, b: Benchmark, limits: Limit[], machine: Machine, fit: boolean): void {
  const told = limits.map(({ what, limit, series }) => {
    const v = b.judgeLimit({ limit, runs: series.runs, fingerprint: machine, loads: series.loads, idle: series.idle });
    const text = `${what}: five runs ${series.runs.map((r) => r.toFixed(3)).join(', ')} against ${limit}, cores idle over each run ${shownIdle(series.idle)}, one-minute load at each run's start and end ${shownLoads(series.loads)} (planted above the ${CORES} cores), on ${String(machine['model'])} macOS ${String(machine['macosBuild'])}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
    console.log(`#1477 ${text}`);
    return { v, text, series };
  });
  for (const { v, text } of told) expect(v.status, `FAIL ${text}`).not.toBe('FAIL');
  for (const { v, text, series } of told) {
    if (fit && series.idle.every((cores) => cores !== null && cores >= 1000)) {
      expect(v.status, `on a fit reference Mac with every run leaving a core or more idle, the judge decides by the idle cores and never by the load: ${text}`).toBe('PASS');
    }
  }
  const open = told.filter(({ v }) => v.status !== 'PASS');
  if (open.length) ctx.skip(`INCONCLUSIVE ${open.map(({ text }) => text).join('; ')}`);
}

let built = '';
function bin(): string {
  if (built) return built;
  if (spawnSync('cargo', ['--version'], { stdio: 'ignore' }).status !== 0) throw Error(`BLOCKED: cargo is not on PATH, so ${TARGET} can't be built`);
  const r = spawnSync('cargo', ['test', '--release', '--locked', '-p', 'deep-app', '--test', TARGET, '--no-run', '--message-format=json-render-diagnostics'], {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 1 << 30,
    // deadline: a release build that never ends is stopped by its PID, so the test reads BLOCKED instead of hanging
    timeout: BUILD_MS,
    killSignal: 'SIGKILL',
  });
  const said = (line: string): Artifact => {
    try {
      return JSON.parse(line) as Artifact;
    } catch {
      return {};
    }
  };
  const exe = (r.stdout ?? '').split('\n').map(said).find((m) => m.reason === 'compiler-artifact' && m.target?.name === TARGET && m.executable)?.executable;
  if (r.status !== 0 || !exe) throw Error(`BLOCKED: cargo test --release --no-run of deep-app's ${TARGET} exited ${r.status} (${r.signal ?? 'no signal'}): ${(r.stderr ?? '').slice(-2000)}`);
  built = exe;
  return exe;
}

function armRun(b: Benchmark, exe: string, name: string): Reading {
  const start = loadNow();
  const mark = b.idleMark();
  const r = spawnSync(exe, ['arm', name], {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 1 << 26,
    // deadline: an arm ends itself within 30 s of no frames; this only stops one that hangs past that, by its PID
    timeout: ARM_MS,
    killSignal: 'SIGKILL',
  });
  const idle = b.idleSince(mark);
  const load = { start, end: loadNow() };
  const last = (r.stdout ?? '').trim().split('\n').at(-1) ?? '';
  let line: ArmLine;
  try {
    line = JSON.parse(last) as ArmLine;
  } catch {
    throw Error(`BLOCKED: ${TARGET} arm ${name} printed no JSON line (exit ${r.status}, ${r.signal ?? 'no signal'}): ${last.slice(-400)} ${(r.stderr ?? '').slice(-1500)}`);
  }
  return { name, line, idle, load };
}

function measureRecord(exe: string, out: string, arms: string[] | null): RecordFile {
  const r = spawnSync(exe, ['measure', '--out', out, ...(arms ? ['--arms', arms.join(',')] : [])], {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 1 << 26,
    // deadline: each arm ends itself; this only stops a record that hangs, by its PID
    timeout: MEASURE_MS,
    killSignal: 'SIGKILL',
  });
  if (r.status !== 0 || !existsSync(out)) throw Error(`BLOCKED: ${TARGET} measure --out ${arms ? `--arms ${arms.join(',')} ` : ''}exited ${r.status} (${r.signal ?? 'no signal'}) and wrote ${existsSync(out) ? 'a record' : 'no record'}: ${(r.stderr ?? '').slice(-2000)}`);
  return JSON.parse(readFileSync(out, 'utf8')) as RecordFile;
}

let fullRecord: RecordFile | null = null;
function record(exe: string): RecordFile {
  fullRecord ??= measureRecord(exe, join(dir, 'record.json'), null);
  return fullRecord;
}

let roundsRead: Round[] | null = null;
function rounds(b: Benchmark, exe: string): Round[] {
  if (roundsRead) return roundsRead;
  const warmed = record(exe);
  if (warmed.arms?.['ours']?.status !== 'measured') armRun(b, exe, 'ours');
  const read: Round[] = [];
  for (let k = 0; k < RUNS; k++) {
    const blank = armRun(b, exe, 'blank');
    const list = armRun(b, exe, 'list-100k');
    const ours = armRun(b, exe, 'ours');
    console.log(`#1477 round ${k + 1}: ${[blank, list, ours].map((r) => `${r.name} ${JSON.stringify(r.line.raw ?? r.line.reason ?? r.line.status)} idle ${r.idle === null ? 'unread' : (r.idle / 1000).toFixed(2)}`).join('; ')}`);
    read.push({ blank, list, ours });
  }
  roundsRead = read;
  return read;
}

function drawn(ctx: TestContext, readings: Reading[]): boolean {
  const unshown = readings.filter((r) => r.line.status === 'INCONCLUSIVE');
  if (unshown.length) {
    ctx.skip(`INCONCLUSIVE: ${unshown.map((r) => `${r.name} reads INCONCLUSIVE: ${r.line.reason ?? ''}`).join('; ')}`);
    return false;
  }
  expect(readings.map((r) => `${r.name} ${r.line.status ?? 'no status'}`), 'every arm run is measured').toEqual(readings.map((r) => `${r.name} measured`));
  return true;
}

const num = (value: number | null | undefined): number => (typeof value === 'number' ? value : Number.NaN);
const p99Net = (arm: Raw, blank: Raw): number => num(arm.p99_ms) - num(blank.p99_ms);
const allocationsNet = (arm: Raw, blank: Raw): number => num(arm.allocations_per_frame) - num(blank.allocations_per_frame);
const workingSetAboveDataMb = (arm: Raw, blank: Raw): number => (num(arm.working_set_bytes) - num(arm.data_bytes) - num(blank.working_set_bytes)) / MB;

function series(rs: Round[], pick: 'list' | 'ours', value: (arm: Raw, blank: Raw) => number): Series {
  return {
    runs: rs.map((r) => Math.max(0, value(r[pick].line.raw ?? {}, r.blank.line.raw ?? {}))),
    idle: rs.map((r) => {
      const mine = r[pick].idle;
      const blank = r.blank.idle;
      return mine === null || blank === null ? null : Math.min(mine, blank);
    }),
    loads: rs.map((r) => ({ start: Math.max(r.blank.load.start, r[pick].load.start), end: Math.max(r.blank.load.end, r[pick].load.end) })),
  };
}

function shuffledColumn(): Float64Array {
  let seed = 0x1477;
  const next = (): number => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const perm = new Int32Array(SORT_ROWS);
  for (let i = 0; i < SORT_ROWS; i++) perm[i] = i;
  for (let i = SORT_ROWS - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    const t = perm[i]!;
    perm[i] = perm[j]!;
    perm[j] = t;
  }
  const values = new Float64Array(SORT_ROWS);
  for (let i = 0; i < SORT_ROWS; i++) values[i] = perm[i]! * 0.25 - 125_000;
  return values;
}

interface Sorted { ms: number; sorted: number; order: number[]; idle: number | null; load: Load }
async function sortOnce(b: Benchmark, exe: string, data: string): Promise<Sorted> {
  const start = loadNow();
  const mark = b.idleMark();
  const child = spawn(exe, ['sort', '--data', data], {
    cwd: REPO,
    // deadline: a session that never answers is stopped by its PID, so the run reads BLOCKED instead of hanging
    timeout: SESSION_MS,
    killSignal: 'SIGKILL',
  });
  let asked = 0;
  let answered = 0;
  let sorted = Number.NaN;
  let order: number[] = [];
  let stderr = '';
  let parts: string[] = [];
  const line = (text: string): void => {
    if (text.includes('"ready"') && asked === 0) {
      asked = performance.now();
      child.stdin.write(`${JSON.stringify({ sort: { by: 'n' } })}\n`);
    } else if (text.includes('"sorted"') && answered === 0) {
      answered = performance.now();
      sorted = Number((JSON.parse(text) as { sorted?: number }).sorted);
    } else if (text.includes('"order"')) {
      order = (JSON.parse(text) as { order?: number[] }).order ?? [];
      child.stdin.end();
    }
  };
  child.stdin.on('error', () => undefined);
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    let from = 0;
    for (let at = chunk.indexOf('\n'); at >= 0; at = chunk.indexOf('\n', from)) {
      parts.push(chunk.slice(from, at));
      line(parts.join(''));
      parts = [];
      from = at + 1;
    }
    if (from < chunk.length) parts.push(chunk.slice(from));
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => {
    stderr = (stderr + chunk).slice(-4000);
  });
  const code = await new Promise<number | null>((done) => child.on('close', (c) => done(c)));
  const idle = b.idleSince(mark);
  const load = { start, end: loadNow() };
  if (code !== 0 || asked === 0 || answered === 0) throw Error(`BLOCKED: ${TARGET} sort --data exited ${code} with ${asked ? 'its sort asked' : 'no ready line'}${answered ? '' : ' and no sorted line'}: ${stderr.slice(-1500)}`);
  return { ms: answered - asked, sorted, order, idle, load };
}

function firstOutOfOrder(values: Float64Array, order: number[]): string | null {
  for (let i = 1; i < order.length; i++) {
    const before = values[order[i - 1]!];
    const after = values[order[i]!];
    if (before === undefined || after === undefined || before > after) return `position ${i}: row ${order[i]} (${after}) after row ${order[i - 1]} (${before})`;
  }
  return null;
}

describe('#1477 the long lists and tables bench, its readings judged on the reference Mac by the cores each run left idle', () => {
  it('#1477.b2b9d158 the record gives every arm with its fingerprint, an unrun arm reads INCONCLUSIVE, the panel arm that cannot show its 100,000 rows reads missed with the reason and the line reads build; five fresh ours-arm readings, judged on the fingerprint each line records and the cores each run left idle, count as reference-Mac readings', async (ctx) => {
    const b = await bench();
    const machine = b.fingerprint();
    if (!canJudge(b, machine)) {
      ctx.skip(`INCONCLUSIVE: this machine is no fit reference Mac by the judge's own fingerprint checks: ${JSON.stringify(machine)}`);
      return;
    }
    const exe = bin();
    const rec = record(exe);
    const arms = rec.arms ?? {};
    const unshown = TABLE_ARMS.filter((name) => arms[name]?.status === 'INCONCLUSIVE');
    if (unshown.length) {
      ctx.skip(`INCONCLUSIVE: the record's ${unshown.map((name) => `${name} arm reads INCONCLUSIVE: ${arms[name]?.reason ?? ''}`).join('; ')}`);
      return;
    }
    const expected = (name: string, status: string | undefined): string => (name === 'panel' ? 'missed' : name === 'kit' && status === 'missed' ? 'missed' : 'measured');
    expect(TABLE_ARMS.map((name) => `${name} ${arms[name]?.status ?? 'absent'}`), 'every arm of the record ran: measured, or missed where a table cannot show its rows').toEqual(TABLE_ARMS.map((name) => `${name} ${expected(name, arms[name]?.status)}`));
    const ran = Object.entries(arms).filter(([, a]) => a.status === 'measured' || a.status === 'missed');
    expect(ran.map(([name, a]) => [name, hardwareOf(a.fingerprint)]), 'each arm that ran gives the fingerprint of this machine').toEqual(ran.map(([name]) => [name, hardwareOf(machine)]));
    const missedWhy = TABLE_ARMS.filter((name) => arms[name]?.status === 'missed').map((name) => [name, (arms[name]?.reason ?? '').length > 0]);
    expect(missedWhy, `each table arm that reads missed gives its reason: ${JSON.stringify(arms['panel'])}`).toEqual(missedWhy.map(([name]) => [name, true]));
    const decision = typeof rec.decision === 'string' ? rec.decision : '';
    expect([decision.includes('\n'), decision.split(':')[0]], `the record ends in one line, build, since a table arm missed: ${JSON.stringify(rec.decision)}`).toEqual([false, 'build']);

    const partial = measureRecord(exe, join(dir, 'record-blank-only.json'), ['blank']);
    const unrun = TABLE_ARMS.filter((name) => name !== 'blank');
    expect(unrun.map((name) => [name, partial.arms?.[name]?.status ?? 'absent', partial.arms?.[name]?.fingerprint ?? null]), 'an arm the record did not run reads INCONCLUSIVE and gives no fingerprint').toEqual(unrun.map((name) => [name, 'INCONCLUSIVE', null]));

    const rs = rounds(b, exe);
    if (!drawn(ctx, rs.flatMap((r) => [r.blank, r.ours]))) return;
    const recorded = rs.map((r) => r.ours.line.fingerprint ?? null);
    expect(recorded.map(hardwareOf), 'each fresh arm line records this machine').toEqual(recorded.map(() => hardwareOf(machine)));
    expect(recorded.map((f) => CONDITIONS.filter((key) => f?.[key] === null || f?.[key] === undefined)), 'each fresh arm line records the power, Low Power Mode, thermal state and macOS build it ran under').toEqual(recorded.map(() => []));
    const judgedOn = recorded.find((f) => !canJudge(b, f ?? {})) ?? recorded[0] ?? {};
    decide(ctx, b, [{ what: 'the ours arm, update p99 net of the blank arm (ms), judged on the fingerprint its own lines record', limit: UPDATE_P99_MS, series: series(rs, 'ours', p99Net) }], judgedOn, canJudge(b, judgedOn));
    // deadline: bounds a release build, two records and fifteen arm runs; each part ends itself sooner
  }, TEST_MS);

  it('#1477.46aa3ab4 a variable-height list of 100,000 rows has update p99 under 4 ms and working set above data under 64 MB, net of the blank arm, five runs after a warm-up', async (ctx) => {
    const b = await bench();
    const machine = b.fingerprint();
    const fit = canJudge(b, machine);
    if (!fit) {
      ctx.skip(`INCONCLUSIVE: this machine is no fit reference Mac by the judge's own fingerprint checks: ${JSON.stringify(machine)}`);
      return;
    }
    const rs = rounds(b, bin());
    if (!drawn(ctx, rs.flatMap((r) => [r.blank, r.list]))) return;
    expect(rs.map((r) => [r.list.line.rows, typeof r.list.line.list === 'string' && r.list.line.list.length > 0]), 'each run is the list of 100,000 variable-height rows, naming what drew it').toEqual(rs.map(() => [TABLE_ROWS, true]));
    decide(ctx, b, [
      { what: 'the list of 100,000 rows, update p99 net of the blank arm (ms)', limit: UPDATE_P99_MS, series: series(rs, 'list', p99Net) },
      { what: 'the list of 100,000 rows, working set above its data net of the blank arm (MB of 1,000,000 bytes)', limit: WORKING_SET_MB, series: series(rs, 'list', workingSetAboveDataMb) },
    ], machine, fit);
    // deadline: bounds a release build, the record and fifteen arm runs; each part ends itself sooner
  }, TEST_MS);

  it('#1477.97f5d7c9 at 100,000 rows of 8 columns for 8 s, our table has update p99 at most 4 ms and at most 200 allocations a frame, net of the blank arm, five runs after a warm-up', async (ctx) => {
    const b = await bench();
    const machine = b.fingerprint();
    const fit = canJudge(b, machine);
    if (!fit) {
      ctx.skip(`INCONCLUSIVE: this machine is no fit reference Mac by the judge's own fingerprint checks: ${JSON.stringify(machine)}`);
      return;
    }
    const rs = rounds(b, bin());
    if (!drawn(ctx, rs.flatMap((r) => [r.blank, r.ours]))) return;
    expect(rs.map((r) => [r.ours.line.rows, r.ours.line.columns, r.ours.line.seconds]), 'each run is 100,000 rows of 8 columns for 8 s').toEqual(rs.map(() => [TABLE_ROWS, COLUMNS, SECONDS]));
    decide(ctx, b, [
      { what: 'our table, update p99 net of the blank arm (ms)', limit: UPDATE_P99_MS, series: series(rs, 'ours', p99Net) },
      { what: 'our table, allocations a frame net of the blank arm', limit: ALLOCATIONS_PER_FRAME, series: series(rs, 'ours', allocationsNet) },
    ], machine, fit);
    // deadline: bounds a release build, the record and fifteen arm runs; each part ends itself sooner
  }, TEST_MS);

  it('#1477.fd384f01 sorting 1,000,000 shuffled rows by a number takes at most 40 ms from cold: each run a fresh session, five runs after a warm-up', async (ctx) => {
    const b = await bench();
    const machine = b.fingerprint();
    const fit = canJudge(b, machine);
    if (!fit) {
      ctx.skip(`INCONCLUSIVE: this machine is no fit reference Mac by the judge's own fingerprint checks: ${JSON.stringify(machine)}`);
      return;
    }
    const exe = bin();
    const values = shuffledColumn();
    const data = join(dir, 'shuffled.json');
    writeFileSync(data, `{"columns":[{"name":"n","type":"number","values":[${Array.from(values).join(',')}]}]}`);
    await sortOnce(b, exe, data);
    const sessions: Sorted[] = [];
    for (let k = 0; k < RUNS; k++) sessions.push(await sortOnce(b, exe, data));
    expect(sessions.map((s) => [s.sorted, s.order.length, firstOutOfOrder(values, s.order)]), 'each session sorts all 1,000,000 rows by the number, smallest first').toEqual(sessions.map(() => [SORT_ROWS, SORT_ROWS, null]));
    decide(ctx, b, [{
      what: 'a cold sort of 1,000,000 shuffled rows by a number, from the command sent to the sorted reply (ms)',
      limit: SORT_MS,
      series: { runs: sessions.map((s) => s.ms), idle: sessions.map((s) => s.idle), loads: sessions.map((s) => s.load) },
    }], machine, fit);
    // deadline: bounds a release build and six sort sessions; each session ends itself sooner
  }, TEST_MS);
});
