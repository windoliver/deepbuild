import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import type { CommandCheck, CommandRun } from '../../../packages/checks-command/src/index.ts';
import type { ClaimedCheck, ClaimedRuns } from '../../../packages/gate/src/index.ts';
import { openRecord, type RecordStore } from '../../../packages/record/src/index.ts';
import { checkHost, openSupervisor, type Exit, type Host, type Started, type Supervisor } from '../../../packages/supervisor/src/index.ts';

export const CRITERIA = { 1: '#4289.0c3aced1', 2: '#4289.9a9fc9b2', 3: '#4289.5dac4e8c', 4: '#4289.b1d5e633', 5: '#4289.012f5745', 6: '#4289.4e5f85fb' } as const;
export const titlePrefix = (n: keyof typeof CRITERIA): string => `AC${n} ${CRITERIA[n]}`;

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const DEADLINE_MS = 5_000;
export const BOUND_MS = 1_500;
export const STUB_READER_ENV = 'DEEP_TEST_STACK_READER';
export const LINUX_READERS = ['eu-stack', 'gdb'] as const;
export const FOUR = 'node four.mjs';
export const VITEST = 'node_modules/.bin/vitest run';
export const LOOP_TEST = 'loop.test.ts';
export const LOOP_TEST_NAME = 'keeps polling';
export const REAL_HOME = userInfo().homedir;

export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key === 'AI_AGENT') delete process.env[key];
const made: string[] = [];
export const HOME = realpathSync(mkdtempSync('/tmp/dh4289-home-'));
made.push(HOME);
process.env.HOME = HOME;
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(`/tmp/dh4289-${tag}-`));
  made.push(dir);
  return dir;
}
const ours: number[] = [];
afterAll(() => {
  for (const pid of ours.splice(0)) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { }
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function runId(): string {
  let id = '';
  for (let t = BigInt(Date.now()), i = 0; i < 10; i++, t >>= 5n) id = CROCKFORD[Number(t & 31n)] + id;
  for (const byte of randomBytes(16)) id += CROCKFORD[byte & 31];
  return `run:${id}`;
}

export interface World { record: RecordStore; sup: Supervisor; host: Host; close(): Promise<void> }
export type Plant = 'stops-before-reading' | 'waits-for-reader';
export const planted = (plant: Plant): Partial<CommandCheck> => ({ plant: plant as unknown as NonNullable<CommandCheck['plant']> });
export async function openWorld(): Promise<World> {
  const dir = tempDir('world');
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 2 * 86_400_000 } } } });
  const scope = checkHost(sup);
  return { record, sup, host: scope.host, close: async () => { await scope.close().catch(() => undefined); await sup.close(); await record.close(); } };
}

export function writeFiles(dir: string, files: Record<string, string>): string {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}
export function withDependencies(dir: string): string {
  const from = join(REPO, 'node_modules');
  if (!existsSync(join(from, 'vitest'))) throw Error('BLOCKED: the repo\'s node_modules has no vitest (run npm ci once)');
  try { execFileSync('/bin/cp', ['-cR', from, join(dir, 'node_modules')], { stdio: 'pipe' }); } catch { execFileSync('/bin/cp', ['-R', from, join(dir, 'node_modules')], { stdio: 'pipe' }); }
  return dir;
}
const PACKAGE = (name: string): string => `${JSON.stringify({ name, private: true, type: 'module' })}\n`;

export const LOOP_SOURCE = `import { test } from 'vitest';

test('${LOOP_TEST_NAME}', async () => {
  for (;;) await new Promise<void>((resolve) => setTimeout(resolve, 50));
}, 600_000);
`;
export function loopProject(): string {
  const dir = join(HOME, 'work', `loop-${randomBytes(4).toString('hex')}`);
  mkdirSync(dir, { recursive: true });
  return withDependencies(writeFiles(dir, { 'package.json': PACKAGE('dh4289-loop'), [`test/${LOOP_TEST}`]: LOOP_SOURCE }));
}
export function passingProject(): string {
  return withDependencies(writeFiles(tempDir('passes'), {
    'package.json': PACKAGE('dh4289-passes'),
    'test/passes.test.ts': `import { expect, test } from 'vitest';\n\ntest('adds', () => {\n  expect(1 + 1).toBe(2);\n});\n`,
  }));
}
export function fourProcessProject(): string {
  return writeFiles(tempDir('four'), {
    'package.json': PACKAGE('dh4289-four'),
    'four.mjs': `import { spawn } from 'node:child_process';\n\nfor (let i = 0; i < 3; i++) spawn(process.execPath, ['waits.mjs'], { stdio: 'inherit' });\nfor (;;) await new Promise((resolve) => setTimeout(resolve, 50));\n`,
    'waits.mjs': `for (;;) await new Promise((resolve) => setTimeout(resolve, 50));\n`,
  });
}

export function stubReader(): { path: string; pids(): number[] } {
  const dir = tempDir('stub');
  const path = join(dir, 'never-returns');
  writeFileSync(path, `#!/bin/sh\necho $$ >> '${join(dir, 'pids')}'\nexec /bin/sleep 600\n`);
  chmodSync(path, 0o755);
  const pids = (): number[] => {
    const file = join(dir, 'pids');
    const list = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map(Number) : [];
    ours.push(...list);
    return list;
  };
  return { path, pids };
}
export async function withStubReader<T>(path: string, body: () => Promise<T>): Promise<T> {
  process.env[STUB_READER_ENV] = path;
  try { return await body(); } finally { delete process.env[STUB_READER_ENV]; }
}

export interface Marks { started?: { at: number; pid: number; pgid: number }; stops: { signal: NodeJS.Signals; at: number }[]; waited?: number }
export function timed(local: Host): { host: Host; marks: Marks } {
  const marks: Marks = { stops: [] };
  const host: Host = {
    ...local,
    async start(s) {
      const started: Started = await local.start(s);
      if (started.status === 'started') marks.started = { at: Date.now(), pid: started.pid, pgid: started.pgid };
      return started;
    },
    async signal(run, signal) {
      if (signal === 'SIGKILL' || signal === 'SIGTERM' || signal === 'SIGINT') marks.stops.push({ signal, at: Date.now() });
      return local.signal(run, signal);
    },
    async wait(run): Promise<Exit> {
      const exit = await local.wait(run);
      marks.waited = Date.now();
      return exit;
    },
    facts: () => local.facts(),
  };
  return { host, marks };
}
export function deadlineToStop(marks: Marks, deadline: number): number {
  if (!marks.started) throw Error('BLOCKED: the run never started on its host, so no deadline was reached');
  const stop = marks.stops[0];
  if (!stop) throw Error('BLOCKED: the run was never stopped through its host');
  return stop.at - (marks.started.at + deadline);
}

export function alive(pid: number): boolean {
  try { process.kill(pid, 0); } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
  try { return !/Z/.test(execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' })); } catch { return false; }
}
export function groupMembers(pgid: number): number[] {
  return execFileSync('ps', ['-A', '-o', 'pid=,pgid='], { encoding: 'utf8' }).split('\n')
    .map((line) => line.trim().split(/\s+/).map(Number)).filter(([pid, g]) => g === pgid && pid !== undefined && pid > 0).map(([pid]) => pid!);
}
export async function membersBefore(marks: Marks, ms: number): Promise<number[]> {
  for (let i = 0; !marks.started && i < 600; i++) await sleep(100);
  if (!marks.started) throw Error('BLOCKED: the run never started on its host within a minute');
  await sleep(Math.max(0, marks.started.at + ms - Date.now()));
  const members = groupMembers(marks.started.pgid);
  ours.push(...members);
  return members;
}
export async function aliveAt(marks: Marks, ms: number, pids: number[]): Promise<number[]> {
  await sleep(Math.max(0, marks.started!.at + ms - Date.now()));
  return pids.filter(alive);
}
export function stopByPid(pids: number[]): void {
  for (const pid of pids) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { }
}

export function check(host: Host, checkout: string, runner: string, extra: Partial<CommandCheck> = {}): CommandCheck {
  return { host, run: runId(), spec: { kind: 'command', runner, inputs: [], depth: 'unit', oracle: 'code', contract: null }, checkout, deadline: DEADLINE_MS, ...extra };
}

export interface Reading { text: string; sha256: string; ms: number }
export const readingOf = (r: CommandRun): Reading | null | undefined => (r as CommandRun & { reading?: Reading | null }).reading;
export const readingEntry = (r: CommandRun): string | undefined => r.evidence.find((e) => e.startsWith('reading '));
export const noReadingEntry = (r: CommandRun): string | undefined => r.evidence.find((e) => e.startsWith('no_reading '));
export const readingHash = (r: CommandRun): string | undefined => readingEntry(r)?.slice('reading '.length);
export const readingText = (r: CommandRun): string => readingOf(r)?.text ?? '';
export function readingProblems(r: CommandRun): string[] {
  const hash = readingHash(r);
  const reading = readingOf(r);
  if (hash === undefined) return [`${r.run} kept no reading: its evidence is ${JSON.stringify(r.evidence)}`];
  if (!reading) return [`${r.run}'s evidence names reading ${hash}, but the run carries no reading`];
  if (sha256(reading.text) !== hash || reading.sha256 !== hash) return [`${r.run}'s reading hashes to ${sha256(reading.text)}, not the ${hash} its evidence names`];
  return [];
}
export const namesFileOrTimer = (text: string): boolean => text.includes(LOOP_TEST) || /\btimer\b/i.test(text);
export function stopProblems(marks: Marks, deadline: number, pids: number[], left: number[]): string[] {
  const problems: string[] = [];
  if (!pids.length) problems.push('no process of the run was found before its deadline');
  for (const pid of left) problems.push(`process ${pid} of the run was still alive at the deadline plus ${BOUND_MS} ms`);
  const stop = marks.stops[0];
  if (marks.started && stop && stop.at - marks.started.at > deadline + BOUND_MS) problems.push(`the run was stopped ${stop.at - marks.started.at - deadline} ms after its deadline, past the ${BOUND_MS} ms bound`);
  return problems;
}

export const CLAIM = 'claim:4289';
export const REQ = 'req:4289#R1';
export function claimOf(checkName: string, runs: CommandRun[], deadline = '5 s'): ClaimedRuns {
  const claimed: ClaimedCheck = { check: checkName, command: VITEST, source: 'spec', covers: [REQ], deadline, runs };
  return {
    claim: CLAIM, agent: 'session:AGENT', repo: 'repo:dh4289', task: 'task:4289', commit: '0'.repeat(40),
    requirements: [{ req: REQ, depth: 'unit', oracle: 'code', on_base: 'passes' }], checks: [claimed], now: Date.now(),
  };
}
export const copiesOf = (r: CommandRun, n: number): CommandRun[] => Array.from({ length: n }, () => ({ ...r, run: runId() }));

export function cargo(): string {
  for (const dir of [...(process.env.PATH ?? '').split(':').filter(Boolean), '/opt/homebrew/opt/rustup/bin', join(REAL_HOME, '.cargo', 'bin')]) if (existsSync(join(dir, 'cargo'))) return join(dir, 'cargo');
  throw Error('BLOCKED: no cargo on PATH, in /opt/homebrew/opt/rustup/bin or in ~/.cargo/bin, so the Rust test can\'t be built');
}
export function spinningProject(): string {
  const build = writeFiles(tempDir('spin-build'), {
    'Cargo.toml': '[package]\nname = "compiled_loop"\nversion = "0.1.0"\nedition = "2021"\n\n[workspace]\n',
    'src/lib.rs': '#[test]\nfn spins() {\n    loop {}\n}\n',
  });
  const env = { ...process.env, HOME: REAL_HOME, PATH: `${dirname(cargo())}:${process.env.PATH ?? ''}`, CARGO_TARGET_DIR: join(build, 'target') };
  const built = spawnSync(cargo(), ['test', '--no-run', '--message-format=json'], { cwd: build, env, encoding: 'utf8', timeout: 600_000, maxBuffer: 64 << 20 });
  const executable = built.stdout.split('\n').map((line) => { try { return (JSON.parse(line) as { executable?: string | null }).executable; } catch { return undefined; } }).find((e) => typeof e === 'string');
  if (built.status !== 0 || !executable) throw Error(`BLOCKED: cargo test --no-run didn't build the spinning test: ${built.stderr.slice(-800)}`);
  const checkout = writeFiles(tempDir('spin'), {
    'spin.mjs': `import { spawn } from 'node:child_process';\n\nconst child = spawn('./spin-test', ['spins', '--exact', '--test-threads=1'], { stdio: 'inherit' });\nchild.on('exit', (code) => process.exit(code ?? 1));\n`,
  });
  copyFileSync(executable, join(checkout, 'spin-test'));
  chmodSync(join(checkout, 'spin-test'), 0o755);
  return checkout;
}
export const SPIN_RUNNER = 'node spin.mjs';

export function onPath(program: string): string | null {
  for (const dir of (process.env.PATH ?? '').split(':').filter(Boolean)) if (existsSync(join(dir, program))) return join(dir, program);
  return null;
}

export const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}; this is not a pass`); };
interface Fingerprint { model: string | null; chip: string | null; memoryBytes: number | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null }
interface Benchmark { fingerprint(): Fingerprint; references: { name: string; model: string; chip: string; memoryBytes: number }[] }
export async function offReference(loads: number[]): Promise<string[]> {
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  const machine = bench.fingerprint();
  const off: string[] = [];
  if (!bench.references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes)) off.push(`${machine.model ?? 'an unknown model'} (${machine.chip ?? '?'}) is none of the reference Macs`);
  if (machine.power !== 'ac') off.push(`power is ${machine.power}, not mains`);
  if (machine.lowPowerMode !== false) off.push(`Low Power Mode is ${machine.lowPowerMode}`);
  if (machine.thermalState !== 'nominal') off.push(`thermal state is ${machine.thermalState}`);
  const cores = availableParallelism();
  if (loads.some((l) => l > cores)) off.push(`the 1-minute load read ${loads.map((l) => l.toFixed(1)).join(' and ')}, above the ${cores} cores`);
  return off;
}
export const oneMinuteLoad = (): number => loadavg()[0]!;
