import { spawnSync, execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
export const STATES = /^(PASS|FAIL|INCONCLUSIVE|BLOCKED)\b/;

const made = [];
export const scratch = (prefix) => {
  const dir = mkdtempSync(join(tmpdir(), `deep-5281-${prefix}-`));
  made.push(dir);
  return dir;
};
export const removeScratch = () => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
};

export function copyRepo({ withRecords = false } = {}) {
  const dir = scratch('copy');
  cpSync(join(repoRoot, 'scripts'), join(dir, 'scripts'), { recursive: true });
  cpSync(join(repoRoot, 'package.json'), join(dir, 'package.json'));
  mkdirSync(join(dir, 'benchmarks'));
  for (const part of ['windows', 'budgets.json', 'tasks', ...withRecords ? ['dogfood', 'releases'] : []])
    if (existsSync(join(repoRoot, 'benchmarks', part))) cpSync(join(repoRoot, 'benchmarks', part), join(dir, 'benchmarks', part), { recursive: true });
  return dir;
}

export function runTable(dir, command, env = {}) {
  const result = spawnSync(process.execPath, ['scripts/budget-table.mjs', command], { cwd: dir, encoding: 'utf8', env: { ...process.env, ...env }, timeout: 60_000 });
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

export function tableLine(dir, budget) {
  const text = readFileSync(join(dir, 'benchmarks', 'windows', 'numbers.md'), 'utf8');
  const rows = text.split('\n').filter((row) => row.startsWith('|')).map((row) => row.slice(1, -1).split('|').map((cell) => cell.trim()));
  const [head] = rows;
  const found = rows.find((cells) => cells[0] === budget);
  return found ? Object.fromEntries(head.map((name, at) => [name, found[at]])) : null;
}

export const writeJson = (path, value) => {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
};
export const plantStopHolds = (dir, record) => writeJson(join(dir, 'benchmarks', 'dogfood', 'stop-holds.json'), record);
export const plantRelease = (dir, record) => writeJson(join(dir, 'benchmarks', 'releases', `${record.candidate}.json`), record);
export const withoutKey = (record, key) => Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));

export const referenceMac = { model: 'Mac15,12', chip: 'Apple M3', memoryBytes: 16 * 2 ** 30, cores: 8, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: '25B78' };

export const stopHolds = (change = {}) => ({
  date: '2026-12-20',
  machine: 'Mac15,12',
  method: 'dogfood week: every code-changing Stop hold over seven days, slow holds left out of the p95',
  stops: 240,
  budgetMs: 10000,
  holdMs: 30000,
  p95Ms: 4200,
  longestMs: 12000,
  state: 'PASS',
  ...change,
});

export const releaseRecord = (change = {}) => ({
  candidate: 'c'.repeat(40),
  lastRelease: { sha: 'a'.repeat(40), tag: 'release/0.4.0' },
  margin: 0.1,
  date: '2026-12-21T10:00:00.000Z',
  machine: referenceMac,
  method: 'release budgets: 20 rounds a side, alternated, against the last release',
  tasks: [
    { id: 'deep-hook-overhead', state: 'PASS', keys: [{ key: 'overheadP95Ms', candidate: 0.85, last: 0.83 }] },
    { id: 'hub-idle', state: 'PASS', keys: [{ key: 'cpuPercent', candidate: 0.2, last: 0.2 }] },
  ],
  ...change,
});

export function tinyReleaseRepo() {
  const dir = scratch('repo');
  const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', '-c', 'user.name=acceptance', '-c', 'user.email=acceptance@example.invalid', ...args], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const reporting = (key) => [process.execPath, '-e', `console.log(JSON.stringify({ ${key}: 1 }))`];
  writeJson(join(dir, 'package.json'), { name: 'tiny-release', version: '0.0.0', private: true });
  writeJson(join(dir, 'package-lock.json'), { name: 'tiny-release', version: '0.0.0', lockfileVersion: 3, requires: true, packages: { '': { name: 'tiny-release', version: '0.0.0' } } });
  writeJson(join(dir, 'benchmarks', 'budgets.json'), {
    release: { margin: 0.1 },
    tasks: [{ id: 'deep-hook-overhead', command: reporting('overheadP95Ms') }, { id: 'hub-idle', command: reporting('cpuPercent') }],
  });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'last release');
  git('tag', 'release/0.0.1');
  writeFileSync(join(dir, 'README'), 'candidate\n');
  git('add', '-A');
  git('commit', '-qm', 'candidate');
  return { dir, candidate: git('rev-parse', 'HEAD'), last: git('rev-parse', 'release/0.0.1^{commit}') };
}

export function runReleaseBudgets(repo, candidate, home) {
  const env = { ...process.env, HOME: home };
  delete env.CARGO_TARGET_DIR;
  const result = spawnSync(process.execPath, [join(repoRoot, 'scripts', 'release-budgets.mjs'), '--repo', repo, '--candidate', candidate, '--rounds', '1'], { cwd: repo, encoding: 'utf8', env, timeout: 300_000 });
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

export const laneRecords = (home) => {
  const lanes = join(home, '.deepbuild', 'lanes');
  return existsSync(lanes) ? readdirSync(lanes).filter((name) => /^release-budgets-.+\.json$/.test(name)) : [];
};
