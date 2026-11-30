import { type ChildProcess, spawn } from 'node:child_process';
import { copyFileSync, cpSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export interface Failure { id: string; state: string; message: string }
export interface Baseline { failures: Record<string, string>; lint: Record<string, number>; timing: string[] }
const script = async <T>(path: string): Promise<T> => (await import(join(ROOT, path))) as T;
const { reportResults } = await script<{ reportResults(cwd: string, text: string, label: string): { failures: Failure[]; passed: string[]; skips?: { id: string; note: string }[] } }>('scripts/lanes.mjs');
const { childEnv } = await script<{ childEnv(): NodeJS.ProcessEnv }>('scripts/proof-runs.mjs');
export const { classify } = await script<{ classify(failures: Failure[], findings: never[], baseline: Baseline): Record<'known' | 'fresh' | 'unsure', Failure[]> }>('scripts/affected.mjs');

export const FILE = 'packages/hub/test/background.test.ts';
export const AC = { 1: '#1890.e77cd011', 2: '#1890.75952fb4' } as const;
export const PLANT = 'drops-job-failure';
export const CORES = availableParallelism();
const load = (): number => loadavg()[0]!;

const REPORTER = join(ROOT, 'scripts/proof-vitest-reporter.mjs');
const RUN_MS = 300_000;

export interface Run { status: number | null; failures: Failure[]; passed: string[]; skips: { id: string; note: string }[]; output: string; seconds: number; load: [number, number] }

export async function runFile(cwd: string): Promise<Run> {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1890-run-'));
  const report = join(dir, 'report.jsonl');
  writeFileSync(report, '');
  const started = performance.now(), before = load();
  const child = spawn(process.execPath, [join(cwd, 'node_modules/vitest/vitest.mjs'), 'run', FILE, '--reporter=default', `--reporter=${REPORTER}`], {
    cwd, env: { ...childEnv(), DEEP_PROOF_VITEST_REPORT: report }, stdio: ['ignore', 'pipe', 'pipe'], detached: true,
  });
  let output = '';
  child.stdout!.on('data', (d) => { output += d; });
  child.stderr!.on('data', (d) => { output += d; });
  // deadline: a run of the file ends by itself; RUN_MS only stops a child vitest that hangs, by its PID
  const timer = setTimeout(() => { try { process.kill(-child.pid!, 'SIGKILL'); } catch {} }, RUN_MS);
  const status = await new Promise<number | null>((done) => child.once('close', done));
  clearTimeout(timer);
  const results = reportResults(cwd, readFileSync(report, 'utf8'), 'vitest');
  rmSync(dir, { recursive: true, force: true });
  return { status, failures: results.failures, passed: results.passed, skips: results.skips ?? [], output, seconds: (performance.now() - started) / 1000, load: [before, load()] };
}

export const passes = (run: Run): boolean => run.status === 0 && run.failures.length === 0 && run.skips.length === 0 && run.passed.some((id) => id.startsWith(`${FILE} › `));
export const summary = (run: Run): string => [
  `${passes(run) ? 'passed' : 'failed'}, exit ${run.status} in ${run.seconds.toFixed(1)} s at load ${run.load[0].toFixed(1)} → ${run.load[1].toFixed(1)} (${CORES} cores)`,
  ...run.passed.map((id) => `  passed: ${id}`), ...run.failures.map((f) => `  ${f.state}: ${f.id}: ${f.message}`), ...run.skips.map((s) => `  skipped: ${s.id} ${s.note}`),
].join('\n');
export const told = (run: Run): string => `${summary(run)}\n${run.output.trim().split('\n').slice(-25).join('\n')}`;

const busy: ChildProcess[] = [];
const LOAD_WAIT_MS = 240_000;
export async function loaded(): Promise<number> {
  const end = Date.now() + LOAD_WAIT_MS;
  while (load() <= CORES) {
    if (!busy.length) for (let i = 0; i < 2 * CORES; i++) busy.push(spawn(process.execPath, ['-e', 'for (;;);'], { stdio: 'ignore' }));
    if (Date.now() > end) throw Error(`INCONCLUSIVE: the load average stayed at ${load().toFixed(1)}, not above the ${CORES} cores, ${LOAD_WAIT_MS / 1000} s after ${busy.length} busy processes started`);
    // deadline: a second between two reads of the load average, which no event announces; the wait ends above the core count, or at LOAD_WAIT_MS as INCONCLUSIVE
    await new Promise((r) => setTimeout(r, 1000));
  }
  return load();
}
export function unload(): number {
  const n = busy.length;
  for (const p of busy.splice(0)) p.kill('SIGKILL');
  return n;
}

export function copyOfCheckout(plant?: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-1890-checkout-')));
  for (const name of readdirSync(ROOT)) {
    if (['.git', 'node_modules', 'packages', 'vitest.config.ts'].includes(name)) continue;
    symlinkSync(join(ROOT, name), join(dir, name));
  }
  copyFileSync(join(ROOT, 'vitest.config.ts'), join(dir, 'vitest.config.ts'));
  mkdirSync(join(dir, 'packages'));
  for (const name of readdirSync(join(ROOT, 'packages'))) {
    if (name === 'hub' || name === 'cli') cpSync(join(ROOT, 'packages', name), join(dir, 'packages', name), { recursive: true });
    else symlinkSync(join(ROOT, 'packages', name), join(dir, 'packages', name));
  }
  const link = (folder: string): void => {
    mkdirSync(join(dir, folder));
    for (const name of readdirSync(join(ROOT, folder))) {
      const from = join(ROOT, folder, name), to = join(dir, folder, name), stat = lstatSync(from);
      if (stat.isSymbolicLink() && !isAbsolute(readlinkSync(from))) symlinkSync(readlinkSync(from), to);
      else if (stat.isDirectory() && name.startsWith('@')) link(join(folder, name));
      else if (stat.isDirectory() && name.startsWith('.') && name !== '.bin') mkdirSync(to);
      else symlinkSync(from, to);
    }
  };
  link('node_modules');
  if (plant) {
    const dist = join(dir, 'packages/hub/dist');
    renameSync(join(dist, 'plant.js'), join(dist, 'plant.checkout.js'));
    writeFileSync(join(dist, 'plant.js'), [
      `// #1890's planted hub (tests/acceptance/1890/README.md): the checkout's plant module, answering ${plant} whatever DEEP_HUB_PLANT says.`,
      `export * from './plant.checkout.js';`,
      `export function plantOf() { return ${JSON.stringify(plant)}; }`,
      `export const activePlant = () => ${JSON.stringify(plant)};`,
      '',
    ].join('\n'));
  }
  return dir;
}