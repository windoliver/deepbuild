import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as reference from './fixtures/reference/listing.ts';
import * as real from '../../../packages/checks-command/src/listing.ts';
import * as skipsNested from './fixtures/planted/skips-nested.ts';
import * as ignoresOnly from './fixtures/planted/ignores-only.ts';
import { listingsOf, MODES, type Lister } from './fixtures/listings.ts';

export const AC = { 1: 'AC1 #4481.454ffe59', 2: 'AC2 #4481.3b377c7a' } as const;

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const HERE = 'tests/acceptance/4481/';
const FEATURES = `${HERE}fixtures/features/`;
export const REFERENCE_MODULE = join(REPO, `${HERE}fixtures/reference/listing.ts`);
export const REAL_MODULE = join(REPO, 'packages/checks-command/src/listing.ts');

export const REFERENCE: Lister = reference;
export const REAL: Lister = real;
export const PLANTED = { 'skips-nested': skipsNested as Lister, 'ignores-only': ignoresOnly as Lister } as const;

export interface Entry { file: string; path: string }
export const TEST_FILE = /\.(test|spec)\.[cm]?[jt]s$/;

export function repoTestFiles(): Entry[] {
  return execFileSync('git', ['ls-files', '-z'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28 }).split('\0')
    .filter((file) => TEST_FILE.test(file)).sort().map((file) => ({ file, path: join(REPO, file) }));
}

export function featureFiles(): Entry[] {
  return readdirSync(join(REPO, FEATURES)).filter((name) => name.endsWith('.txt')).sort()
    .map((name) => ({ file: `${FEATURES}${name.slice(0, -'.txt'.length)}`, path: join(REPO, FEATURES, name) }));
}

export interface Difference { key: string; ours: unknown; theirs: unknown }

export async function differencesFromReference(lister: Lister, entries: Entry[]): Promise<Difference[]> {
  const differences: Difference[] = [];
  for (const { file, path } of entries) {
    const source = readFileSync(path, 'utf8');
    const ours = await listingsOf(lister, source, file);
    const theirs = await listingsOf(REFERENCE, source, file);
    for (const mode of MODES) {
      if (JSON.stringify(ours[mode]) !== JSON.stringify(theirs[mode])) differences.push({ key: `${file} ${mode}`, ours: ours[mode], theirs: theirs[mode] });
    }
  }
  return differences;
}

export const shown = (differences: Difference[]): string => differences.slice(0, 5)
  .map((d) => `${d.key}\n  lists ${JSON.stringify(d.ours)}\n  the base's TypeScript lister lists ${JSON.stringify(d.theirs)}`).join('\n');

export interface Peak { bytes: number | null; how: string }
export interface Bench { times: number[]; listers: { pid: number; command: string; peak: Peak }[]; self: Peak; loadBefore: number; loadAfter: number }

export function runDriver<T>(job: { mode: 'list' | 'bench'; module: string; blockTypescript: boolean; entries: Entry[]; samples: number }): T {
  const dir = mkdtempSync(join(tmpdir(), 'acceptance-4481-'));
  try {
    const out = join(dir, 'out.json');
    writeFileSync(join(dir, 'job.json'), JSON.stringify({ ...job, out }));
    const run = spawnSync(process.execPath, [join(REPO, `${HERE}fixtures/driver.ts`), join(dir, 'job.json')], { cwd: REPO, encoding: 'utf8', timeout: 900_000, maxBuffer: 1 << 26 });
    if (run.status !== 0) throw Error(`the driver for ${job.module.slice(REPO.length)} exited ${run.status ?? run.signal}: ${(run.stderr || run.error?.message || '').trim().slice(-3000)}`);
    return JSON.parse(readFileSync(out, 'utf8')) as T;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const p50 = (samples: readonly number[]): number => {
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

const REFERENCE_MACS = [
  { model: 'Mac15,7', chip: 'Apple M3 Pro', gib: 36 },
  { model: 'Mac15,12', chip: 'Apple M3', gib: 16 },
  { model: 'Mac17,10', chip: 'Apple M5 Max', gib: 64 },
  { model: 'Mac18,1', chip: 'Apple M6', gib: 32 },
];
const read = (cmd: string, ...args: string[]): string => execFileSync(cmd, args, { encoding: 'utf8' }).trim();

export function machine(): string {
  if (process.platform !== 'darwin') return `${process.platform} ${process.arch}, ${cpus().length} cores`;
  return `${read('sysctl', '-n', 'hw.model')} / ${read('sysctl', '-n', 'machdep.cpu.brand_string')} / ${Math.round(Number(read('sysctl', '-n', 'hw.memsize')) / 2 ** 30)} GiB / macOS ${read('sw_vers', '-productVersion')}`;
}

export function environmentProblem(withLoad: boolean): string | null {
  if (process.platform !== 'darwin') return `platform ${process.platform}`;
  const model = read('sysctl', '-n', 'hw.model');
  const chip = read('sysctl', '-n', 'machdep.cpu.brand_string');
  const gib = Math.round(Number(read('sysctl', '-n', 'hw.memsize')) / 2 ** 30);
  if (!REFERENCE_MACS.some((m) => m.model === model && m.chip === chip && m.gib === gib)) return `not a reference Mac: ${model} / ${chip} / ${gib} GiB`;
  const batt = read('pmset', '-g', 'batt');
  if (!/'AC Power'/.test(batt)) return `not on mains power: ${batt.split('\n')[0]}`;
  const lpm = /^\s*lowpowermode\s+(\d)/m.exec(read('pmset', '-g'));
  if (lpm && lpm[1] !== '0') return 'Low Power Mode is on';
  const therm = read('pmset', '-g', 'therm');
  if ([...therm.matchAll(/_Limit\s*=\s*(\d+)/g)].some((m) => Number(m[1]) < 100) || !/No thermal warning level/.test(therm)) return `thermal state not nominal: ${therm.replace(/\s+/g, ' ')}`;
  const load = loadavg()[0]!;
  if (withLoad && load > cpus().length) return `load ${load.toFixed(1)} is past the ${cpus().length} cores`;
  return null;
}

export interface Report { passed: string[]; failed: string[] }

export function reportOf(json: { testResults: { name: string; assertionResults: { status: string; fullName: string }[] }[] }): Report {
  const out: Report = { passed: [], failed: [] };
  for (const f of json.testResults) {
    const file = f.name.replace(/.*packages\/checks-command\//, '');
    for (const a of f.assertionResults) {
      if (a.status === 'passed') out.passed.push(`${file} > ${a.fullName}`);
      else if (a.status === 'failed') out.failed.push(`${file} > ${a.fullName}`);
    }
    if (!f.assertionResults.length) out.failed.push(`${file} > (the file)`);
  }
  return { passed: out.passed.sort(), failed: out.failed.sort() };
}

export const BASE_REPORT = JSON.parse(readFileSync(join(REPO, `${HERE}fixtures/base-report.json`), 'utf8')) as Report;

export function regressionsIn(now: Report, base: Report): string[] {
  const passing = new Set(now.passed);
  const failedAtBase = new Set(base.failed);
  return [
    ...base.passed.filter((t) => !passing.has(t)).map((t) => `passed at the base, not now: ${t}`),
    ...now.failed.filter((t) => !failedAtBase.has(t) && !base.passed.includes(t)).map((t) => `fails now and isn't a test that failed at the base: ${t}`),
  ];
}

export function checksCommandSuites(): Report {
  const dir = mkdtempSync(join(tmpdir(), 'acceptance-4481-suites-'));
  try {
    const out = join(dir, 'report.json');
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITEST')));
    const run = spawnSync(process.execPath, [join(REPO, 'node_modules/vitest/vitest.mjs'), 'run', 'packages/checks-command', '--reporter=json', `--outputFile=${out}`], { cwd: REPO, env: { ...env, NO_COLOR: '1' }, encoding: 'utf8', timeout: 1_800_000, maxBuffer: 1 << 28 });
    let json: Parameters<typeof reportOf>[0];
    try {
      json = JSON.parse(readFileSync(out, 'utf8')) as typeof json;
    } catch {
      throw Error(`the packages/checks-command suites wrote no report (exit ${run.status ?? run.signal}): ${(run.stderr || run.stdout || '').slice(-3000)}`);
    }
    return reportOf(json);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
