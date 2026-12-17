import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { idleMark, idleSince, judgeMachine, measureOnce } from '../../../scripts/benchmark.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
export const LAST_CUT_PR = 4751;
export const LAST_CUT_MERGE_BASE = '64dbbd52453743d3640540b469a7e24790b2a5c3';
export const RUNS = 5;
const REQUIRED_GAIN = 0.15;
const QUIET_BUSY_CORES = 1;
export const BUILD = ['cargo', 'build', '--release', '--locked', '-p', 'deep-app', '-p', 'deep-show'];
const BUILD_TIMEOUT_MS = 3_600_000;
const QUIET_WINDOW_MS = 10_000;

function withoutGitEnv() {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
}

export const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', env: withoutGitEnv() }).trim();

const homeAsTilde = (text) => text.split(homedir()).join('~');

export function exportCommit(sha) {
  const folder = mkdtempSync(join(tmpdir(), `deep-4457-${sha.slice(0, 9)}-`));
  const tree = join(folder, 'tree');
  const archive = join(folder, 'tree.tar');
  execFileSync('git', ['archive', '--format=tar', '-o', archive, sha], { cwd: root, env: withoutGitEnv() });
  mkdirSync(tree);
  execFileSync('tar', ['-xf', archive, '-C', tree]);
  rmSync(archive);
  layPlayerSets(tree);
  return { folder, tree };
}

function layPlayerSets(tree) {
  const { sets } = JSON.parse(readFileSync(join(tree, 'crates/deep-player/web/dist/sets.json'), 'utf8'));
  for (const [set, entry] of Object.entries(sets)) {
    for (const { path, sha256, commit } of [entry.wasm, entry.glue]) {
      const bytes = execFileSync('git', ['cat-file', 'blob', `${commit}:${path}`], { cwd: root, env: withoutGitEnv(), maxBuffer: 1024 ** 3 });
      const found = createHash('sha256').update(bytes).digest('hex');
      if (found !== sha256) throw Error(`BLOCKED: player set ${set}: ${commit}:${path} holds sha256 ${found}, and sets.json names ${sha256}`);
      mkdirSync(dirname(join(tree, path)), { recursive: true });
      writeFileSync(join(tree, path), bytes);
    }
  }
}

export function fetchCrates(tree) {
  execFileSync('cargo', ['fetch', '--locked'], { cwd: tree, env: { ...withoutGitEnv(), RUSTC_WRAPPER: '' }, stdio: ['ignore', 'ignore', 'pipe'], timeout: BUILD_TIMEOUT_MS });
}

export async function busyCoresBeforeRun() {
  const mark = idleMark();
  await new Promise((done) => { setTimeout(done, QUIET_WINDOW_MS); });
  const idle = idleSince(mark);
  return idle === null ? null : Math.max(0, cpus().length - idle / 1000);
}

export function timeCleanBuild(tree) {
  const target = mkdtempSync(join(tmpdir(), 'deep-4457-target-'));
  for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key];
  process.env.CARGO_TARGET_DIR = target;
  try {
    const run = measureOnce(BUILD, tree, false, BUILD_TIMEOUT_MS, false);
    if (run.status !== 0) throw Error(`BLOCKED: ${BUILD.join(' ')} exited ${run.status}: ${homeAsTilde(run.output.trim().split('\n').slice(-12).join(' | '))}`);
    const busyCores = run.idle === null ? null : cpus().length - run.idle / 1000;
    return {
      ms: run.elapsedMs,
      cpuMs: run.cpuMs,
      load: { start: run.loadStart, end: run.loadEnd },
      othersCoresDuring: busyCores === null ? null : Math.max(0, busyCores - run.cpuMs / run.elapsedMs),
    };
  } finally {
    delete process.env.CARGO_TARGET_DIR;
    rmSync(target, { recursive: true, force: true });
  }
}

const p50 = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

export function judgeBuildSpeedup({ base, head, machines }) {
  const five = (runs) => Array.isArray(runs) && runs.length === RUNS && runs.every(({ ms }) => Number.isFinite(ms) && ms > 0);
  if (!five(base) || !five(head)) return { status: 'BLOCKED', reason: `the gain is judged on ${RUNS} clean builds a side, got ${base?.length ?? 0} of the merge base and ${head?.length ?? 0} of the head` };
  const baseP50Ms = p50(base.map(({ ms }) => ms));
  const headP50Ms = p50(head.map(({ ms }) => ms));
  const gain = 1 - headP50Ms / baseP50Ms;
  const reading = { baseP50Ms, headP50Ms, gain };
  const off = machines.map((machine) => judgeMachine(machine)).filter(({ status }) => status !== 'PASS').map(({ reason }) => reason);
  for (const [side, runs] of [['merge base', base], ['head', head]]) {
    runs.forEach(({ busyCoresBefore }, k) => {
      if (!Number.isFinite(busyCoresBefore)) off.push(`the ${side}'s run ${k + 1} has no reading of the machine's load before it`);
      else if (busyCoresBefore >= QUIET_BUSY_CORES) off.push(`the ${side}'s run ${k + 1} started with ${busyCoresBefore.toFixed(2)} cores busy elsewhere, not quiet`);
    });
  }
  if (off.length) return { status: 'INCONCLUSIVE', ...reading, reason: off.join('; ') };
  if (gain >= REQUIRED_GAIN) return { status: 'PASS', ...reading };
  return { status: 'FAIL', ...reading, reason: `the head's p50 of ${(headP50Ms / 1000).toFixed(1)} s is ${(gain * 100).toFixed(1)}% under the merge base's ${(baseP50Ms / 1000).toFixed(1)} s, not at least ${REQUIRED_GAIN * 100}%` };
}
