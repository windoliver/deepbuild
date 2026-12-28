import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const CENSUS = join(REPO, 'scripts', 'census.mjs');
export const FETCHER = join(REPO, 'scripts', 'fetch-lock.mjs');
export const SCENE_FOLDER = 'scene_m-1.1.0';
export const SCENE_ID = 'deepbuild/scene_m';
export const SCENE_VERSION = '1.1.0';
export const SCENE_LABEL = 'scene_m@1';
export const FAMILIAR_FOLDER = 'familiar-1.0.0';
export const FAMILIAR_LABEL = 'familiar@1';
export const LISTING_FILE = 'gdextension/extension_api.json';
export const STATES = ['mapped', 'refused', 'open'] as const;
const CACHE = (home: string): string => join(home, '.deepbuild', 'fetched');

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${show(value)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${show(value)}`).toBe(true);
  return value as JsonValue[];
}
export const show = (v: unknown, max = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, max);
export const sha256 = (bytes: string | Buffer): string => createHash('sha256').update(bytes).digest('hex');
export const readJson = (path: string): JsonValue => JSON.parse(readFileSync(path, 'utf8')) as JsonValue;
export function writeJson(path: string, value: JsonValue): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}
export const clone = <T extends JsonValue>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function namesWord(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![A-Za-z0-9_$])${escaped}(?![A-Za-z0-9_$])`).test(text);
}

export interface Ran { status: number | null; output: string; lines: string[] }

function scriptEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(DEEP_|XDG_)/.test(key) && key !== 'NODE_OPTIONS') env[key] = value;
  return { ...env, HOME: home, XDG_CACHE_HOME: join(home, '.cache'), XDG_CONFIG_HOME: join(home, '.config') };
}

export function runScript(script: string, args: string[], cwd: string, home: string): Ran {
  const r = spawnSync(process.execPath, [script, ...args], { cwd, env: scriptEnv(home), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  const output = `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? `\n${r.error.message}` : ''}`;
  return { status: r.status, output, lines: output.split('\n') };
}
export const census = (args: string[], tree: string, home: string): Ran => runScript(CENSUS, [...args, '--root', tree], tree, home);

const STATE = /^(PASS|FAIL|BLOCKED|INVALID|INCONCLUSIVE)\b/;
export const stateLines = (r: Ran): string[] => r.lines.filter((l) => STATE.test(l));
const clip = (r: Ran): string => `exit ${r.status}; output:\n${r.output.trim().split('\n').slice(0, 40).join('\n').slice(0, 4000)}`;

export function passFailures(r: Ran, what: string): string[] {
  const out: string[] = [];
  if (r.status !== 0) out.push(`${what}: exits ${r.status}, not 0`);
  if (!r.lines.some((l) => l.startsWith('PASS census:'))) out.push(`${what}: prints no "PASS census:" line`);
  const other = stateLines(r).filter((l) => !l.startsWith('PASS'));
  if (other.length) out.push(`${what}: prints ${other.length} line(s) in another state: ${other.slice(0, 5).join(' | ')}`);
  return out.length ? [...out, clip(r)] : [];
}

export function failNamingFailures(r: Ran, word: string, what: string): string[] {
  const out: string[] = [];
  if (r.status === 0) out.push(`${what}: exits 0`);
  if (r.lines.some((l) => l.startsWith('PASS'))) out.push(`${what}: prints a PASS line`);
  if (!r.lines.some((l) => l.startsWith('FAIL census:') && namesWord(l, word))) out.push(`${what}: no "FAIL census:" line names ${word}`);
  return out.length ? [...out, clip(r)] : [];
}

export function blockedNamingFailures(r: Ran, label: string, what: string): string[] {
  const out: string[] = [];
  if (r.status === 0) out.push(`${what}: exits 0`);
  if (r.lines.some((l) => l.startsWith('PASS'))) out.push(`${what}: prints a PASS line`);
  if (!r.lines.some((l) => l.startsWith('BLOCKED census:') && namesWord(l, label))) out.push(`${what}: no "BLOCKED census:" line names ${label}`);
  return out.length ? [...out, clip(r)] : [];
}

export function useTemp(): () => string {
  let dir = '';
  beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-2890-'))); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', ['-c', 'user.name=acceptance', '-c', 'user.email=acceptance@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], {
    cwd, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
  });
  if (r.status !== 0) throw Error(`git ${args.join(' ')} in ${cwd}: ${r.stderr}`);
  return r.stdout;
}
export function commitAll(tree: string): void {
  git(tree, ['init', '-q', '-b', 'work']);
  git(tree, ['add', '-A']);
  git(tree, ['commit', '-q', '-m', 'the before-state']);
}

export interface Census { folder: string; manifest: JsonObject; file: string; census: JsonObject; rows: JsonObject[]; params: JsonObject[]; files: string[] }

export function readCensusOf(folder: string): Census {
  const dir = join(REPO, 'packs', folder);
  const manifest = obj(readJson(join(dir, 'pack.json')), `${folder}/pack.json`);
  expect(typeof manifest['census'], `${folder}/pack.json names its census file: its keys are ${show(Object.keys(manifest))}`).toBe('string');
  const file = join(dir, String(manifest['census']));
  expect(existsSync(file), `${folder}'s census ${String(manifest['census'])} exists`).toBe(true);
  const c = obj(readJson(file), `${folder}'s census`);
  const reference = obj(c['reference'], `${folder}'s census.reference`);
  const files = arr(reference['files'], `${folder}'s census.reference.files`).map(String);
  const rows = arr(c['names'], `${folder}'s census.names`).map((r, i) => obj(r, `census.names[${i}]`));
  const params = arr(c['params'] ?? [], `${folder}'s census.params`).map((r, i) => obj(r, `census.params[${i}]`));
  return { folder, manifest, file, census: c, rows, params, files };
}

export const lockRows = (root: string): JsonObject[] =>
  arr(obj(readJson(join(root, 'scripts', 'fetch-lock.json')), 'the lock')['files'], 'the lock files').filter(isObject);

export function confirmCached(rows: JsonObject[], what: string): void {
  const fetched = runScript(FETCHER, ['fetch', ...rows.map((r) => String(r['url']))], REPO, homedir());
  expect(fetched.status, `BLOCKED: ${what} isn't in the cache at its pinned hash (warm it with DEEP_FETCH_NETWORK=1 node scripts/fetch-lock.mjs fetch): ${fetched.output.slice(0, 2000)}`).toBe(0);
}

export interface Reference { census: Census; commit: string; listingPath: string; rows: JsonObject[]; listing: JsonObject }

export function sceneReference(): Reference {
  const c = readCensusOf(SCENE_FOLDER);
  const commit = String(obj(c.census['reference'], 'census.reference')['commit']);
  expect(/^[0-9a-f]{40}$/.test(commit), `the census names its reference commit by its 40 hex characters: ${show(commit)}`).toBe(true);
  expect(typeof c.census['scope'] === 'string' && c.census['scope'].trim() !== '', `the census states its scope: ${show(c.census['scope'])}`).toBe(true);
  const lock = lockRows(REPO);
  const rows = c.files.map((f) => lock.find((r) => r['path'] === f));
  expect(rows.map((r, i) => (r ? '' : `${c.files[i]} has no row in scripts/fetch-lock.json`)).filter(Boolean), 'each reference file is a lock row').toEqual([]);
  const listingRow = (rows as JsonObject[]).find((r) => String(r['url']).endsWith(`/${LISTING_FILE}`));
  expect(listingRow, `a reference file is the engine's class listing, ${LISTING_FILE}: ${show(rows)}`).toBeDefined();
  const url = String(listingRow!['url']);
  expect(url.includes('godotengine/godot-cpp') && url.split('/').includes(commit), `the listing's lock row is the upstream ${LISTING_FILE} at ${commit}: ${url}`).toBe(true);
  confirmCached(rows as JsonObject[], `the engine's class listing`);
  const listingPath = String(listingRow!['path']);
  const listing = obj(readJson(join(CACHE(homedir()), listingPath)), 'the cached listing');
  return { census: c, commit, listingPath, rows: rows as JsonObject[], listing };
}

export const classesOf = (listing: JsonObject): JsonObject[] => arr(listing['classes'], "the listing's classes").filter(isObject);
export const classNames = (listing: JsonObject): string[] => classesOf(listing).map((c) => String(c['name']));

export function propertiesOf(listing: JsonObject, name: string): string[] {
  const byName = new Map(classesOf(listing).map((c) => [String(c['name']), c]));
  const out = new Set<string>();
  const seen = new Set<string>();
  for (let c = byName.get(name); c && !seen.has(String(c['name'])); c = byName.get(String(c['inherits'] ?? ''))) {
    seen.add(String(c['name']));
    for (const p of Array.isArray(c['properties']) ? c['properties'].filter(isObject) : []) out.add(String(p['name']));
  }
  return [...out];
}

export function recipeInputs(folder: string, manifest: JsonObject, target: string): string[] {
  const file = obj(manifest['recipes'], 'pack.json recipes')[target];
  expect(typeof file, `the recipe ${target} is a file of the pack`).toBe('string');
  return Object.keys(obj(obj(readJson(join(REPO, 'packs', folder, String(file))), target)['inputs'], `${target}'s inputs`));
}

export interface Tree { tree: string; home: string; pack: string; familiar: string | null }

function copyCached(home: string, path: string): void {
  const to = join(CACHE(home), path);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(join(CACHE(homedir()), path), to);
}

export function sceneTree(root: string, ref: Reference, o: { sceneCache?: boolean; familiar?: boolean } = {}): Tree {
  const tree = join(root, 'tree'), home = join(root, 'home');
  mkdirSync(join(tree, 'scripts'), { recursive: true });
  mkdirSync(home, { recursive: true });
  copyFileSync(FETCHER, join(tree, 'scripts', 'fetch-lock.mjs'));
  copyFileSync(join(REPO, 'scripts', 'fetch-lock.json'), join(tree, 'scripts', 'fetch-lock.json'));
  const pack = join(tree, 'packs', SCENE_FOLDER);
  cpSync(join(REPO, 'packs', SCENE_FOLDER), pack, { recursive: true });
  if (o.sceneCache !== false) for (const f of ref.census.files) copyCached(home, f);
  let familiar: string | null = null;
  if (o.familiar) {
    const f = readCensusOf(FAMILIAR_FOLDER);
    const lock = lockRows(REPO);
    confirmCached(f.files.map((p) => lock.find((r) => r['path'] === p) ?? { url: p }), "familiar@1's reference files");
    for (const p of f.files) copyCached(home, p);
    familiar = join(tree, 'packs', FAMILIAR_FOLDER);
    cpSync(join(REPO, 'packs', FAMILIAR_FOLDER), familiar, { recursive: true });
  }
  return { tree, home, pack, familiar };
}

export function plantListing(t: Tree, ref: Reference, listing: JsonObject): void {
  const content = `${JSON.stringify(listing)}\n`;
  const file = join(CACHE(t.home), ref.listingPath);
  writeFileSync(file, content);
  const lockFile = join(t.tree, 'scripts', 'fetch-lock.json');
  const lock = obj(readJson(lockFile), 'the tree lock');
  for (const row of arr(lock['files'], 'the tree lock files').filter(isObject)) {
    if (row['path'] !== ref.listingPath) continue;
    row['sha256'] = sha256(content);
    row['size'] = Buffer.byteLength(content);
  }
  writeJson(lockFile, lock);
}

const CARGO = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);

export function useShow(): () => string {
  let dir = '';
  let made = { bin: '', error: 'not built' };
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-2890-bin-'));
    const bin = join(dir, exe('deep-show'));
    const r = spawnSync('cargo', CARGO, {
      cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' },
    });
    let error = '';
    if (r.error) error = `cargo could not run: ${r.error.message}`;
    else if (r.status !== 0) error = `cargo ${CARGO.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(0, 4000)}`;
    else {
      const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
      copyFileSync(join(target, 'debug', exe('deep-show')), bin);
    }
    made = { bin, error };
  }, 7_200_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(made.error, `the binary builds: cargo ${CARGO.join(' ')}`).toBe('');
    return made.bin;
  };
}

export function runShow(bin: string, scenario: JsonObject): JsonObject[] {
  const name = 'deep-show run';
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code !== 'ETIMEDOUT') throw Error(`${name}: ${r.error.message}`);
  expect(r.error, `${name} finished within its timeout`).toBeUndefined();
  expect(r.status, `${name} exits 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(out['ok'], `${name} refused the scenario: ${show(out, 3000)}`).toBe(true);
  const replies = arr(out['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(arr(scenario['calls'], "the scenario's calls").length);
  return replies;
}

export const installScene: JsonObject = { call: 'install_pack', id: SCENE_ID, dir: join(REPO, 'packs', SCENE_FOLDER) };
export const askWord = (word: string): JsonObject => ({ call: 'deep_kinds', op: 'word', word });
