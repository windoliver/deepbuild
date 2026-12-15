import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const BASE = 'c6973c2d0b8753398962df70c5eac4f87523745d';
export const KIND = 'kind@1';
export const VECTOR = 'vector@1';
export const FILE_MS = 60 * 60_000;

const WORK = join(realpathSync(tmpdir()), 'deep-1859-redraft-4999');
const ENV = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));

const made = [];
process.on('exit', () => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(tag) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-1859-redraft-4999-${tag}-`)));
  made.push(dir);
  return dir;
}

function baseTree() {
  const dir = join(WORK, 'trees', BASE.slice(0, 9));
  const done = `${dir}.exported`;
  if (existsSync(done)) return layPlayerSets(dir);
  if (spawnSync('git', ['cat-file', '-e', `${BASE}^{commit}`], { cwd: REPO, env: ENV }).status !== 0)
    throw Error(`BLOCKED: this repository holds no commit ${BASE}, so the base listing can't be built`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const exported = spawnSync('sh', ['-c', 'git archive "$1" | tar -x -C "$2"', 'sh', BASE, dir], { cwd: REPO, env: ENV, encoding: 'utf8' });
  if (exported.status !== 0) throw Error(`BLOCKED: git archive ${BASE} | tar -x failed: ${exported.stderr}`);
  writeFileSync(done, `${BASE}\n`);
  return layPlayerSets(dir);
}

const sha256Of = (bytes) => createHash('sha256').update(bytes).digest('hex');

function layPlayerSets(dir) {
  const { sets } = JSON.parse(readFileSync(join(dir, 'crates', 'deep-player', 'web', 'dist', 'sets.json'), 'utf8'));
  for (const [set, entry] of Object.entries(sets ?? {})) {
    for (const { path, sha256, commit } of Object.values(entry).filter((v) => typeof v?.path === 'string' && typeof v?.commit === 'string')) {
      const file = join(dir, path);
      if (existsSync(file) && sha256Of(readFileSync(file)) === sha256) continue;
      const read = spawnSync('git', ['cat-file', 'blob', `${commit}:${path}`], { cwd: REPO, env: ENV, maxBuffer: 1024 * 1024 * 1024 });
      if (read.status !== 0) throw Error(`BLOCKED: this checkout holds no ${commit}:${path} for player set ${set}; fetch it with git fetch origin refs/player/${set}:refs/player/${set}`);
      const got = sha256Of(read.stdout);
      if (got !== sha256) throw Error(`BLOCKED: ${commit}:${path} for player set ${set} has sha256 ${got}, and the base's sets.json names ${sha256}`);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, read.stdout);
    }
  }
  return dir;
}

function buildShow(root, target, tag) {
  const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: root, env: { ...ENV, CARGO_TARGET_DIR: target }, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (run.error || run.status !== 0) {
    const said = run.error?.message ?? run.stderr.split('\n').filter((l) => !/^\s*(Compiling|Blocking|Finished|Locking|Updating|Download)/.test(l)).join('\n').slice(-3000);
    throw Error(`BLOCKED: cargo build --locked --bin deep-show in ${tag} failed: ${said}`);
  }
  const bin = join(tempDir(tag), 'deep-show');
  copyFileSync(join(target, 'debug', 'deep-show'), bin);
  chmodSync(bin, 0o755);
  return bin;
}

function dumpOf(bin, cwd) {
  const dir = tempDir('dump');
  const run = spawnSync(bin, ['kinds', '--dump', dir], { cwd, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  let line = null;
  try { line = JSON.parse(run.stdout.split('\n').find((l) => l !== '') ?? 'null'); } catch {}
  if (run.status !== 0 || line?.ok !== true) throw Error(`deep-show kinds --dump exits ${run.status}: ${run.stdout.slice(0, 1500)} ${run.stderr.slice(-1500)}`);
  return JSON.parse(readFileSync(line.path, 'utf8'));
}

export function baseDump() {
  const root = baseTree();
  return dumpOf(buildShow(root, join(WORK, 'target'), 'base'), root);
}

export function checkoutDump() {
  const target = process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
  return dumpOf(buildShow(REPO, target, 'checkout'), REPO);
}

export function vectorKindOf(dump) {
  const row = (dump.registries ?? []).find((r) => r.name === KIND);
  return (row?.entries ?? []).find((e) => e.name === VECTOR);
}

export function vectorInterfaceOf(dump) {
  return (dump.interfaces ?? []).find((i) => i.name === VECTOR);
}

const text = (v) => JSON.stringify(v) ?? 'undefined';

export function kindDifferences(base, now) {
  if (!base) return [`${VECTOR} is missing from the base listing`];
  if (!now) return [`${VECTOR} is missing from ${KIND}`];
  const out = [];
  const baseFields = new Map((base.fields ?? []).map((f) => [f.name, f]));
  const nowFields = new Map((now.fields ?? []).map((f) => [f.name, f]));
  for (const [name, field] of baseFields) {
    if (!nowFields.has(name)) out.push(`${VECTOR} param ${name} removed`);
    else if (text(nowFields.get(name)) !== text(field)) out.push(`${VECTOR} param ${name} changed: ${text(field)} -> ${text(nowFields.get(name))}`);
  }
  for (const name of nowFields.keys()) if (!baseFields.has(name)) out.push(`${VECTOR} param ${name} added`);
  const baseNames = (base.fields ?? []).map((f) => f.name);
  const nowNames = (now.fields ?? []).map((f) => f.name);
  const timesIn = (names, name) => names.filter((n) => n === name).length;
  for (const name of nowFields.keys()) {
    if (baseFields.has(name) && timesIn(baseNames, name) !== timesIn(nowNames, name)) out.push(`${VECTOR} param ${name} listed ${timesIn(nowNames, name)} times, the base lists it ${timesIn(baseNames, name)}`);
  }
  if (text(baseNames) !== text(nowNames) && out.length === 0) out.push(`${VECTOR} params reordered: ${text(baseNames)} -> ${text(nowNames)}`);
  for (const key of new Set([...Object.keys(base), ...Object.keys(now)])) {
    if (key === 'fields') continue;
    if (text(base[key]) !== text(now[key])) out.push(`${VECTOR} ${key} changed: ${text(base[key])} -> ${text(now[key])}`);
  }
  return out;
}

export function interfaceDifferences(base, now) {
  if (!base) return [`interface ${VECTOR} is missing from the base listing`];
  if (!now) return [`interface ${VECTOR} is missing from the listing`];
  return base.digest === now.digest ? [] : [`interface ${VECTOR} digest changed: ${base.digest} -> ${now.digest}`];
}
