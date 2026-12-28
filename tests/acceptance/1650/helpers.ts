import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { runCommandCheck, type CommandCheck, type CommandRun } from '../../../packages/checks-command/src/index.ts';
import { claimVerdict, type ClaimedRuns } from '../../../packages/gate/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { openSupervisor, type Supervisor } from '../../../packages/supervisor/src/index.ts';
import type { Verdict } from '../../../packages/verdicts/src/index.ts';

export const ID = {
  ac1: 'AC1 #1650.5af90088',
  ac2: 'AC2 #1650.2a4ffd7c',
  ac3: 'AC3 #1650.b4cbff17',
  ac4: 'AC4 #1650.8198ea7b',
  ac5: 'AC5 #1650.4915cae2',
  ac6: 'AC6 #1650.03aa1028',
  ac7: 'AC7 #1650.52ceb4ad',
  ac8: 'AC8 #1650.aa6838f9',
  ac9: 'AC9 #1650.6926afa1',
  ac10: 'AC10 #1650.b77894d0',
};

export const FIXTURE = fileURLToPath(new URL('./fixtures/crash.c', import.meta.url));
export const OS_REPORTS = join(userInfo().homedir, 'Library/Logs/DiagnosticReports');
export const REPORTS_SEAM = 'DEEP_TEST_DIAGNOSTIC_REPORTS';
export const MIB = 1024 * 1024;
export const PAGE = 16384;

export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
export const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
export const short = (value: unknown, n = 600): string => {
  const text = typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));
  return text.length > n ? `${text.slice(0, n)}...` : text;
};

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_')) delete process.env[key];
const made: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(`/tmp/dh1650-${tag}-`));
  made.push(dir);
  return dir;
}
process.env.HOME = tempDir('home');

const crashed = new Set<number>();
afterAll(async () => {
  for (const pid of crashed) await osReport(pid, 3000).catch(() => undefined);
  for (const name of readdirSync(OS_REPORTS).filter((n) => n.startsWith('crash') && n.endsWith('.ips'))) {
    const path = join(OS_REPORTS, name);
    let body: OsReport['body'] | undefined;
    try { body = parseReport(readFileSync(path, 'utf8'))?.body; } catch { continue; }
    if (body?.procName === 'crash' && (crashed.has(body.pid) || body.parentPid === process.pid)) unlinkSync(path);
  }
  crashed.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

export const DEREF_LINE = readFileSync(FIXTURE, 'utf8').split('\n').findIndex((line) => line.includes('*target = 1650;')) + 1;

export interface Build { dir: string; kind: 'debug' | 'stripped' | 'padded'; here: { from: number; to: number } }
const builds = new Map<Build['kind'], Build>();
const TEXT_BASE = 0x100000000;

function symbolsOf(bin: string): Map<string, number> {
  const out = execFileSync('nm', ['-n', bin]).toString();
  const symbols = new Map<string, number>();
  for (const line of out.split('\n')) {
    const m = /^([0-9a-f]+) [Tt] _?(\S+)$/.exec(line.trim());
    if (m) symbols.set(m[2]!, parseInt(m[1]!, 16) - TEXT_BASE);
  }
  return symbols;
}

export function build(kind: Build['kind']): Build {
  const known = builds.get(kind);
  if (known) return known;
  const dir = tempDir(kind);
  const bin = join(dir, 'crash');
  const flags = kind === 'stripped' ? ['-O0'] : kind === 'padded' ? ['-g', '-O0', '-DPADDED'] : ['-g', '-O0'];
  try {
    execFileSync('cc', [...flags, '-o', bin, FIXTURE], { stdio: ['ignore', 'ignore', 'pipe'] });
  } catch (error) {
    throw Error(`BLOCKED: cc couldn't build fixtures/crash.c (${kind}): ${String((error as { stderr?: Buffer }).stderr ?? error)}`);
  }
  const symbols = symbolsOf(bin);
  const from = symbols.get('crash_here');
  const after = [...symbols.values()].filter((at) => from !== undefined && at > from).sort((a, b) => a - b)[0];
  if (from === undefined || after === undefined) throw Error(`BLOCKED: nm found no crash_here in the ${kind} build`);
  if (kind === 'stripped') {
    execFileSync('strip', [bin]);
    if (symbolsOf(bin).has('crash_here') || existsSync(`${bin}.dSYM`)) throw Error('BLOCKED: the stripped build still holds crash_here or a dSYM');
  } else if (!existsSync(`${bin}.dSYM`)) throw Error(`BLOCKED: cc -g wrote no crash.dSYM beside the ${kind} build`);
  const b = { dir, kind, here: { from, to: after } };
  builds.set(kind, b);
  return b;
}

export interface World { sup: Supervisor; runs: string[]; close(): Promise<void> }
export async function openWorld(): Promise<World> {
  const dir = tempDir('world');
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 2 * 86_400_000 } } } });
  const runs: string[] = [];
  return {
    sup, runs,
    close: async () => {
      for (const run of runs) await sup.cleanup(run).catch(() => undefined);
      await sup.close();
      await record.close();
    },
  };
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function base32(value: bigint, length: number): string {
  let s = '';
  for (let i = 0; i < length; i++) { s = CROCKFORD[Number(value & 31n)] + s; value >>= 5n; }
  return s;
}
export const runId = (): string => `run:${base32(BigInt(Date.now()), 10)}${base32(BigInt(`0x${randomBytes(10).toString('hex')}`), 16)}`;
export const tag = (): string => randomBytes(4).toString('hex');

export type Extra = Partial<Omit<CommandCheck, 'host' | 'spec' | 'checkout'>>;
export async function runFixture(w: World, b: Build, args: string, extra: Extra = {}): Promise<CommandRun> {
  const id = runId();
  w.runs.push(id);
  const run = await runCommandCheck({
    host: w.sup, run: id, checkout: b.dir, deadline: 60_000, outside: true,
    spec: { kind: 'command', runner: `./crash ${args}`, inputs: [], depth: 'unit', oracle: 'code', contract: null },
    ...extra,
  });
  const pid = /pid (\d+)/.exec(run.output.stdout)?.[1];
  if (pid !== undefined && /^(here|there)\b/.test(args)) crashed.add(Number(pid));
  return run;
}

export function pidOf(run: CommandRun): number {
  const pid = /pid (\d+)/.exec(run.output.stdout)?.[1];
  if (pid === undefined) throw Error(`BLOCKED: ${run.run} printed no pid (outcome ${run.outcome}, exit ${JSON.stringify(run.exit)}, stdout ${short(run.output.stdout)}, stderr ${short(run.output.stderr)})`);
  return Number(pid);
}

export async function withReports<T>(dir: string, body: () => Promise<T>): Promise<T> {
  process.env[REPORTS_SEAM] = dir;
  try {
    return await body();
  } finally {
    delete process.env[REPORTS_SEAM];
  }
}

export interface OsReport { path: string; text: string; header: Record<string, unknown>; body: Record<string, unknown> & { pid: number } }
export function parseReport(text: string): Pick<OsReport, 'header' | 'body'> | undefined {
  const nl = text.indexOf('\n');
  try {
    return { header: JSON.parse(text.slice(0, nl)) as Record<string, unknown>, body: JSON.parse(text.slice(nl + 1)) as OsReport['body'] };
  } catch {
    return undefined;
  }
}
export async function osReport(pid: number, ms = 10_000): Promise<OsReport> {
  const until = Date.now() + ms;
  for (;;) {
    for (const name of readdirSync(OS_REPORTS).filter((n) => n.startsWith('crash') && n.endsWith('.ips'))) {
      const path = join(OS_REPORTS, name);
      let text: string;
      try { text = readFileSync(path, 'utf8'); } catch { continue; }
      const parsed = parseReport(text);
      if (parsed?.body.pid === pid && parsed.body.procName === 'crash') return { path, text, ...parsed };
    }
    if (Date.now() >= until) throw Error(`BLOCKED: the OS wrote no crash report for pid ${pid} in ${OS_REPORTS} within ${ms} ms`);
    await sleep(100);
  }
}

export function launchedMs(os: OsReport): number {
  const m = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)(?:\.(\d+))? ([+-]\d\d)(\d\d)$/.exec(String(os.body.procLaunch));
  if (!m) throw Error(`BLOCKED: the OS's report for pid ${os.body.pid} has a procLaunch this suite can't read: ${String(os.body.procLaunch)}`);
  return Date.parse(`${m[1]}T${m[2]}.${(m[3] ?? '0').padEnd(3, '0').slice(0, 3)}${m[4]}:${m[5]}`);
}

export async function fileValue(path: string, ms = 10_000): Promise<string> {
  const until = Date.now() + ms;
  for (;;) {
    const text = existsSync(path) ? readFileSync(path, 'utf8').trim() : '';
    if (text) return text;
    if (Date.now() >= until) throw Error(`BLOCKED: the fixture wrote nothing to ${path} within ${ms} ms`);
    await sleep(10);
  }
}

export function writeReport(dir: string, name: string, text: string): void {
  const part = join(dir, `.${name}.part`);
  writeFileSync(part, text);
  renameSync(part, join(dir, name));
}
const stampOf = (d: Date): string => d.toISOString().replace('T', ' ').replace('Z', ' +0000');
const fileStampOf = (d: Date): string => d.toISOString().slice(0, 19).replace('T', '-').replaceAll(':', '');

export async function killAt(beatFile: string, mib: number): Promise<{ pid: number; mib: number }> {
  const until = Date.now() + 60_000;
  for (;;) {
    const [pid, written] = (existsSync(beatFile) ? readFileSync(beatFile, 'utf8').trim() : '').split(' ').map(Number);
    if (pid && written !== undefined && written >= mib) {
      process.kill(pid, 'SIGKILL');
      return { pid, mib: written };
    }
    if (Date.now() >= until) throw Error(`BLOCKED: the allocator never wrote ${mib} MiB (its beat: ${existsSync(beatFile) ? readFileSync(beatFile, 'utf8').trim() : 'none'})`);
    await sleep(5);
  }
}

export function memoryEvent(dir: string, e: { pid: number; mib: number; reason: 'per-process-limit' | 'vm-pageshortage' }): void {
  const now = new Date();
  const incident = randomUUID().toUpperCase();
  const pages = Math.ceil((e.mib * MIB) / PAGE);
  const header = { bug_type: '298', timestamp: stampOf(now), os_version: 'macOS 27', incident_id: incident };
  const body = {
    incident, date: stampOf(now), memoryStatus: { pageSize: PAGE }, largestProcess: 'crash',
    processes: [{ pid: e.pid, name: 'crash', reason: e.reason, rpages: pages, lifetimeMax: pages }],
  };
  writeReport(dir, `JetsamEvent-${fileStampOf(now)}.ips`, `${JSON.stringify(header)}\n${JSON.stringify(body, null, 2)}\n`);
}

export function crashReport(dir: string, os: OsReport, change: (body: OsReport['body']) => void): void {
  const body = structuredClone(os.body);
  change(body);
  writeReport(dir, `crash-${fileStampOf(new Date())}.ips`, `${JSON.stringify(os.header)}\n${JSON.stringify(body, null, 2)}\n`);
}

export const REQ = 'req:1650#R1';
export function claimOf(checks: { check: string; runner: string; runs: CommandRun[] }[]): ClaimedRuns {
  return {
    claim: 'claim:1650', agent: 'session:AGENT', repo: 'repo:dh1650', task: 'task:1650', commit: '0'.repeat(40),
    requirements: [{ req: REQ, depth: 'unit', oracle: 'code', on_base: 'passes' }],
    checks: checks.map((c) => ({ check: c.check, command: c.runner, source: 'spec' as const, covers: [REQ], runs: c.runs })),
    now: Date.now(),
  };
}
export const verdictOf = (check: string, runner: string, run: CommandRun): Verdict => claimVerdict(claimOf([{ check, runner, runs: [run] }]));
export const reasonsOf = (v: Verdict): string => v.reasons.join(' | ');
export const sendBackOf = (v: Verdict, check: string): string | undefined => {
  const back = v.send_backs.find((b) => b.checks.includes(check));
  return back === undefined ? undefined : JSON.stringify(back);
};

export function signalCause(run: CommandRun) {
  const c = run.cause;
  return c?.cause === 'signal' ? c : undefined;
}
export function memoryCause(run: CommandRun) {
  const c = run.cause;
  return c?.cause === 'memory' ? c : undefined;
}
export function deadlineCause(run: CommandRun) {
  const c = run.cause;
  return c?.cause === 'deadline' ? c : undefined;
}
export const endOf = (run: CommandRun): string => `outcome ${run.outcome}, exit ${JSON.stringify(run.exit)}, evidence ${short(run.evidence)}`;
export const noReport = (run: CommandRun): string => `no crash report on ${run.run}: it carries no signal cause, only ${endOf(run)}`;

export type Frame = NonNullable<ReturnType<typeof signalCause>>['frames'][number];
export const frameText = (f: Frame): string => `${f.image} +0x${f.offset.toString(16)} ${f.symbol}${f.file === null ? '' : ` ${f.file}:${f.line}`}`;
export const projectFrames = (run: CommandRun): Frame[] => (signalCause(run)?.frames ?? []).filter((f) => f.image === 'crash');

export function none(problems: string[], what: string): void {
  expect(problems, what).toEqual([]);
}
export function caught(problems: string[], naming: RegExp, what: string): void {
  expect(problems.length, `${what}: the judge found nothing wrong`).toBeGreaterThan(0);
  expect(problems.some((p) => naming.test(p)), `${what}, naming ${naming}: ${problems.join('; ')}`).toBe(true);
}
