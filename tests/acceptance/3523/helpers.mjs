import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { references } from '../../../scripts/benchmark.mjs';

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const SUITE = 'tests/acceptance/3523';

export const CRITERION = {
  1: '#3523.6617e8be',
  2: '#3523.b1b5129f',
  3: '#3523.d27783fa',
  4: '#3523.15c2e292',
};
export const AC = {
  1: `AC1 ${CRITERION[1]}`,
  2: `AC2 ${CRITERION[2]}`,
  3: `AC3 ${CRITERION[3]}`,
  4: `AC4 ${CRITERION[4]}`,
};

export const PIPELINES = 46;
export const FRAMES = [0, 30, 59];
export const AT_MOST = 0.5;
export const ONE_HOUR_MS = 3_600_000;
export const UI_THREAD = 'main';
export const PIPELINE_KINDS = ['render_pipeline', 'compute_pipeline'];
export const TWICE = 'pipeline_made_twice';
export const ON_UI_THREAD = 'warm_up_on_ui_thread';
export const TWICE_PIPELINE = 'scene3d.sky';

const CACHE = join(tmpdir(), 'deep-3523');
const PROBE_CRATES = ['wgpu', 'wgpu-core', 'wgpu-hal'];
const WGPU = '30.0.1';
const RUSTUP = '/opt/homebrew/opt/rustup/bin';

export function blocked(why) {
  return new Error(`BLOCKED: ${why}`);
}

export function cleanEnv(extra = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  return { ...env, PATH: `${RUSTUP}:${env.PATH ?? ''}`, NO_COLOR: '1', CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', ...extra };
}

function git(...args) {
  return execFileSync('git', args, { cwd: REPO, env: cleanEnv(), encoding: 'utf8', maxBuffer: 1 << 30 });
}

function gitBytes(...args) {
  return execFileSync('git', args, { cwd: REPO, env: cleanEnv(), maxBuffer: 1 << 30 });
}

export function mergeBase() {
  return git('merge-base', 'HEAD', 'origin/main').trim();
}

export function headCommit() {
  return git('rev-parse', 'HEAD').trim();
}

const outsideSuite = ['--', '.', `:(exclude)${SUITE}`];

export function changeIsMergeBase(base) {
  const diff = spawnSync('git', ['diff', '--quiet', base, ...outsideSuite], { cwd: REPO, env: cleanEnv() });
  return diff.status === 0 && git('ls-files', '-o', '--exclude-standard', ...outsideSuite).trim() === '';
}

function changeKey(base) {
  const hash = createHash('sha256').update(gitBytes('diff', '--binary', base, ...outsideSuite));
  for (const path of git('ls-files', '-z', '-o', '--exclude-standard', ...outsideSuite).split('\0').filter(Boolean)) {
    hash.update(path).update(readFileSync(join(REPO, path)));
  }
  return `change-${hash.digest('hex').slice(0, 16)}`;
}

function exportCommit(commit, dir) {
  mkdirSync(dir, { recursive: true });
  const tar = join(dirname(dir), `${commit}.tar`);
  execFileSync('git', ['archive', '--format=tar', '-o', tar, commit], { cwd: REPO, env: cleanEnv() });
  execFileSync('tar', ['-xf', tar, '-C', dir]);
  rmSync(tar, { force: true });
}

function exportWorkingTree(dir) {
  mkdirSync(dir, { recursive: true });
  for (const path of git('ls-files', '-z', '-c', '-o', '--exclude-standard').split('\0').filter(Boolean)) {
    const from = join(REPO, path);
    if (!existsSync(from) && !isLink(from)) continue;
    const to = join(dir, path);
    mkdirSync(dirname(to), { recursive: true });
    if (isLink(from)) symlinkSync(readlinkSync(from), to);
    else copyFileSync(from, to);
  }
}

function isLink(path) {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

function once(dir, make) {
  const done = `${dir}.done`;
  if (existsSync(done)) return dir;
  rmSync(dir, { recursive: true, force: true });
  make(dir);
  writeFileSync(done, '');
  return dir;
}

function registryCrate(name) {
  const src = join(homedir(), '.cargo', 'registry', 'src');
  const index = execFileSync('ls', [src], { encoding: 'utf8' }).split('\n').filter((d) => d.startsWith('index.crates.io-'));
  for (const folder of index) {
    const path = join(src, folder, `${name}-${WGPU}`);
    if (existsSync(path)) return path;
  }
  throw blocked(`the registry holds no ${name}-${WGPU} to copy for the probe`);
}

function withProbe(plain, root) {
  const crates = once(join(root, 'probe-crates'), (dir) => {
    mkdirSync(dir, { recursive: true });
    for (const name of PROBE_CRATES) {
      cpSync(registryCrate(name), join(dir, `${name}-${WGPU}`), { recursive: true });
      const patch = readFileSync(join(plain, 'docs', 'spikes', '3444', 'probe', `${name}-${WGPU}.patch`));
      const applied = spawnSync('patch', ['-p1'], { cwd: dir, input: patch, encoding: 'utf8' });
      if (applied.status !== 0) throw blocked(`the probe's ${name} patch did not apply: ${applied.stdout}${applied.stderr}`);
    }
  });
  return once(join(root, 'probe'), (dir) => {
    cpSync(plain, dir, { recursive: true });
    const config = join(dir, '.cargo', 'config.toml');
    const text = readFileSync(config, 'utf8');
    if (!text.includes('[patch.crates-io]\n')) throw blocked('the tree\'s .cargo/config.toml has no [patch.crates-io] table');
    const lines = PROBE_CRATES.map((name) => `${name} = { path = ${JSON.stringify(join(crates, `${name}-${WGPU}`))} }\n`).join('');
    writeFileSync(config, text.replace('[patch.crates-io]\n', `[patch.crates-io]\n${lines}`));
  });
}

export function trees() {
  const base = mergeBase();
  const baseRoot = join(CACHE, base);
  const basePlain = once(join(baseRoot, 'plain'), (dir) => exportCommit(base, dir));
  const baseTree = { side: 'merge base', commit: base, root: baseRoot, plain: basePlain, probe: withProbe(basePlain, baseRoot) };
  if (changeIsMergeBase(base)) return { base: baseTree, change: { ...baseTree, side: 'change', commit: headCommit(), same: true } };
  const root = join(CACHE, changeKey(base));
  const plain = once(join(root, 'plain'), exportWorkingTree);
  return { base: baseTree, change: { side: 'change', commit: headCommit(), root, plain, probe: withProbe(plain, root), same: false } };
}

function leased(cwd, target, args, what) {
  const run = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...args], {
    cwd, env: cleanEnv({ CARGO_TARGET_DIR: target }), encoding: 'utf8', maxBuffer: 1 << 30,
  });
  if (run.status !== 0) throw blocked(`${what} did not build (exit ${run.status}): ${run.stderr.slice(-3000)}`);
}

export function probeBinary(tree) {
  const target = join(tree.root, 'target-probe');
  leased(tree.probe, target, ['build', '--release', '--offline', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'], `the ${tree.side}'s deep-gpu with the probe`);
  return join(target, 'release', 'deep-gpu');
}

export function showBinary(tree) {
  const target = join(tree.root, 'target-plain');
  leased(tree.plain, target, ['build', '--locked', '--offline', '--bin', 'deep-show'], `the ${tree.side}'s deep-show`);
  return join(target, 'debug', 'deep-show');
}

function plantedWrapper(bin, planted, folder) {
  const wrapper = join(folder, `deep-gpu-${planted}`);
  writeFileSync(wrapper, `#!/bin/sh\nexec ${JSON.stringify(bin)} "$@" --planted ${planted}\n`);
  chmodSync(wrapper, 0o755);
  return wrapper;
}

export function coldRun(harnessTree, bin, commit, out, planted) {
  mkdirSync(dirname(out), { recursive: true });
  const target = planted ? plantedWrapper(bin, planted, dirname(out)) : bin;
  const run = spawnSync(process.execPath, [join(harnessTree.plain, 'docs', 'spikes', '3444', 'run.mjs'), 'cold', '--bin', target, '--commit', commit, '--out', out], {
    cwd: harnessTree.plain, env: cleanEnv(), encoding: 'utf8', maxBuffer: 1 << 30,
  });
  if (run.status !== 0) throw blocked(`#3444's cold run of ${planted ? `${target} (--planted ${planted})` : bin} exited ${run.status}: ${(run.stderr || run.stdout).slice(-3000)}`);
  const reading = JSON.parse(readFileSync(out, 'utf8'));
  return { ...reading, rows: probeRows(out, reading) };
}

function probeRows(out, reading) {
  if (!reading.probe?.path) throw blocked(`${out} keeps no probe rows`);
  return readFileSync(join(dirname(out), reading.probe.path), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

export function runFolder(prefix) {
  return mkdtempSync(join(tmpdir(), `deep-3523-${prefix}-`));
}

export function isReferenceMac(machine) {
  return references.some((reference) => ['model', 'chip', 'memoryBytes'].every((key) => machine?.[key] === reference[key]));
}

export function onMetal(reading) {
  return /metal/i.test(String(reading.adapter?.backend ?? ''));
}

export function readingsCompared(change, base) {
  return {
    ratio: change.first_settled_ms / base.first_settled_ms,
    spanMs: Date.parse(change.ended) - Date.parse(base.started),
    sameMachine: ['model', 'chip', 'memoryBytes', 'macosBuild'].every((key) => change.machine?.[key] === base.machine?.[key]),
    alternated: Date.parse(base.ended) <= Date.parse(change.started),
  };
}

const labelOf = (name) => name.replace(/ #\d+$/, '').replace(/ \[[^\]]*\]$/, '');

function countBy(names, key) {
  const counts = new Map();
  for (const name of names) counts.set(key(name), (counts.get(key(name)) ?? 0) + 1);
  return counts;
}

export function spikeNames(tree) {
  const names = JSON.parse(readFileSync(join(tree.plain, 'docs', 'spikes', '3444', 'out', 'cold-main.json'), 'utf8')).pipelines.map((p) => p.name);
  if (names.length !== PIPELINES) throw blocked(`#3444's kept cold run names ${names.length} pipelines, not ${PIPELINES}`);
  return names;
}

export function pipelineFailures(change, base, spike) {
  const failures = [];
  const ours = change.pipelines.map((p) => p.name);
  const theirs = base.pipelines.map((p) => p.name);
  for (const name of spike) if (!theirs.includes(name)) failures.push(`${name}, one of #3444's ${PIPELINES}, is not made on the merge base`);
  for (const name of spike) if (!ours.includes(name)) failures.push(`${name}, one of #3444's ${PIPELINES}, is not made by the change`);
  if (change.pipelines_made !== change.pipelines.length) failures.push(`the device counted ${change.pipelines_made} pipelines made and the probe's rows hold ${change.pipelines.length}`);
  if (change.pipelines_made !== base.pipelines_made) failures.push(`the change's device counted ${change.pipelines_made} pipelines made, and the merge base's ${base.pipelines_made}`);
  const labels = countBy(ours, (name) => change.pipelines.find((p) => p.name === name)?.label ?? labelOf(name));
  const baseLabels = countBy(theirs, (name) => base.pipelines.find((p) => p.name === name)?.label ?? labelOf(name));
  for (const [label, times] of labels) {
    const was = baseLabels.get(label) ?? 0;
    if (times !== was) failures.push(`${label} is made ${times} times in the fresh open, and ${was} on the merge base`);
  }
  for (const [label, was] of baseLabels) if (!labels.has(label)) failures.push(`${label} is made 0 times in the fresh open, and ${was} on the merge base`);
  for (const [name, times] of countBy(ours, (name) => name)) if (times > 1) failures.push(`${name} is named ${times} times`);
  for (const name of theirs) if (!ours.includes(name)) failures.push(`${name}, made on the merge base, is not made by the change`);
  for (const name of ours) if (!theirs.includes(name)) failures.push(`${name}, made by the change, is not made on the merge base`);
  return failures;
}

export function frameFailures(change, base) {
  const failures = [];
  for (const frame of FRAMES) {
    const ours = change.frames?.find((f) => f.frame === frame)?.pixel_hash;
    const theirs = base.frames?.find((f) => f.frame === frame)?.pixel_hash;
    if (typeof theirs !== 'string') failures.push(`frame ${frame} has no pixel hash on the merge base`);
    else if (ours !== theirs) failures.push(`frame ${frame} hashes ${ours ?? 'nothing'} on the change and ${theirs} on the merge base`);
  }
  return failures;
}

export function threadFailures(reading) {
  const failures = [];
  if (reading.same_process?.pipelines_made !== 0) failures.push(`the second open in the same process made ${reading.same_process?.pipelines_made ?? 'an unread number of'} pipelines, not 0`);
  const made = reading.rows.filter((r) => r.ev === 'create' && PIPELINE_KINDS.includes(r.kind));
  if (made.length < PIPELINES) failures.push(`the probe's rows hold ${made.length} pipeline creates, under the ${PIPELINES} of the fresh open`);
  for (const row of made) {
    if (typeof row.thread !== 'string') failures.push(`${row.label}'s create row names no thread`);
    else if (row.thread === UI_THREAD) failures.push(`${row.label} is made on the thread ${UI_THREAD}, the UI thread`);
  }
  return failures;
}

export function kitGoldens(bin, tree) {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-3523-kit-'));
  try {
    const scenario = { evidence, calls: [{ call: 'kit', modules: ['scene3d'], parts: ['fixtures'] }] };
    const run = spawnSync(bin, ['run'], { cwd: tree.plain, env: cleanEnv(), input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
    if (run.status !== 0) throw blocked(`the ${tree.side}'s deep-show run exited ${run.status}: ${run.stdout.slice(0, 2000)} ${run.stderr.slice(-2000)}`);
    const answer = JSON.parse(run.stdout.trim().split('\n')[0]);
    if (answer.ok !== true) throw blocked(`the ${tree.side}'s deep-show refused the kit call: ${JSON.stringify(answer).slice(0, 2000)}`);
    const module = answer.replies[0]?.modules?.find((m) => m.module === 'scene3d');
    if (!module) throw blocked(`the ${tree.side}'s kit reported no scene3d module`);
    const fixtures = module.parts?.find((p) => p.part === 'fixtures' || p.name === 'fixtures');
    if (!fixtures) throw blocked(`the ${tree.side}'s kit ran no fixtures part for scene3d`);
    const goldens = new Map();
    const visit = (value) => {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === 'object') {
        if (value.golden && typeof value.golden === 'object') goldens.set(`${value.fixture} ${value.case} ${value.backend}`, value.golden.digest ?? null);
        Object.values(value).forEach(visit);
      }
    };
    visit(module);
    return goldens;
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export function goldenFailures(change, base) {
  const failures = [];
  for (const [key, digest] of base) {
    if (typeof digest !== 'string') failures.push(`golden ${key} has no hash on the merge base`);
    else if (!change.has(key)) failures.push(`golden ${key} is not judged on the change`);
    else if (change.get(key) !== digest) failures.push(`golden ${key} hashes ${change.get(key)} on the change and ${digest} on the merge base`);
  }
  for (const key of change.keys()) if (!base.has(key)) failures.push(`golden ${key} is judged on the change and not on the merge base`);
  return failures;
}
