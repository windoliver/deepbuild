import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { REPO, arr, blocked, isObject, obj, sha256, shown, type JsonObject, type JsonValue } from '../../423/helpers.ts';

for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export const AC5 = 'AC5 #125.71e60e06';
export const TIMEOUT = 3_600_000;
export const PLANTED = 'probe-counts-instances';

export interface Pin { path: string; sha256: string; size: number }
interface Refusal { code: string; path: string; naming: string }
export interface Model { name: string; variant: 'glTF-Binary' | 'glTF'; license: string[]; main: Pin; resources: Record<string, Pin>; refused?: Refusal }
interface SampleSet { repository: string; commit: string; models: Model[] }
const HERE = dirname(fileURLToPath(import.meta.url));
export const SET = JSON.parse(readFileSync(join(HERE, 'samples.json'), 'utf8')) as SampleSet;

const CACHE = join(homedir(), '.cache', 'deepbuild-acceptance', 'khronos');
async function pinned(pin: Pin): Promise<Buffer> {
  const file = join(CACHE, pin.sha256);
  if (existsSync(file)) { const bytes = readFileSync(file); if (sha256(bytes) === pin.sha256) return bytes; }
  const url = `https://raw.githubusercontent.com/${SET.repository}/${SET.commit}/${pin.path.split('/').map(encodeURIComponent).join('/')}`;
  let bytes: Buffer;
  try {
    const response = await fetch(url);
    if (!response.ok) return blocked(`fetching ${pin.path} at ${SET.commit.slice(0, 10)} answered HTTP ${response.status}`, `reach ${url}`);
    bytes = Buffer.from(await response.arrayBuffer());
  } catch (e) {
    return blocked(`${pin.path} isn't cached and the network is unreachable (${(e as Error).message})`, `run once with the network, or place the file at ${file}`);
  }
  expect(sha256(bytes), `${pin.path} at ${SET.commit.slice(0, 10)} has its pinned SHA-256`).toBe(pin.sha256);
  expect(bytes.length, `${pin.path} has its pinned size`).toBe(pin.size);
  mkdirSync(CACHE, { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, bytes);
  renameSync(temp, file);
  return bytes;
}

const gitBlob = (bytes: Buffer): string => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
let tracked: Set<string> | null = null;
function trackedBlobs(): Set<string> {
  if (tracked) return tracked;
  const ids = new Set<string>();
  for (const line of execFileSync('git', ['ls-tree', '-r', 'HEAD', '--', relative(REPO, HERE)], { cwd: REPO, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 }).split('\n')) { const id = line.split(/\s+/)[2]; if (id) ids.add(id); }
  for (const line of execFileSync('git', ['ls-files', '-s', '--', relative(REPO, HERE)], { cwd: REPO, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 }).split('\n')) { const id = line.split(/\s+/)[1]; if (id) ids.add(id); }
  tracked = ids;
  return ids;
}

export interface Fetched { model: Model; sha: string; path: string; bytes: Buffer; files: Record<string, Buffer> }
export async function fetchModel(model: Model, dir: string): Promise<Fetched> {
  const bytes = await pinned(model.main);
  const files: Record<string, Buffer> = {};
  for (const [uri, pin] of Object.entries(model.resources)) files[uri] = await pinned(pin);
  for (const [what, b] of [[model.main.path, bytes] as const, ...Object.entries(model.resources).map(([u, p]) => [p.path, files[u]!] as const)]) {
    expect(trackedBlobs().has(gitBlob(b)), `${what} is never committed to this suite: no blob under its folder in HEAD or the index has its bytes`).toBe(false);
  }
  if (model.variant === 'glTF-Binary') return { model, sha: model.main.sha256, path: join(CACHE, model.main.sha256), bytes, files };
  mkdirSync(dir, { recursive: true });
  const path = join(dir, model.main.sha256);
  writeFileSync(path, bytes);
  for (const [uri, b] of Object.entries(files)) { const at = join(dir, uri); mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, b); }
  return { model, sha: model.main.sha256, path, bytes, files };
}

const VALIDATOR = { version: '2.0.0-dev.3.10', integrity: 'sha512-odJ4k0tRkGXiDGn78yDBg+fBbAIvBnXxh3RwAta0emSxGtyagFE8B4xELB1oYe3S5RD8Ci3uZAsZaascH2LAEQ==' };
type Validator = { validateBytes: (b: Uint8Array, o?: JsonObject | Record<string, unknown>) => Promise<JsonObject> };
async function khronosValidator(): Promise<Validator> {
  const dir = join(homedir(), '.cache', 'deepbuild-acceptance', `gltf-validator-${VALIDATOR.version}`);
  if (!existsSync(join(dir, 'package', 'package.json'))) {
    const url = `https://registry.npmjs.org/gltf-validator/-/gltf-validator-${VALIDATOR.version}.tgz`;
    let got: Buffer;
    try { got = Buffer.from(await (await fetch(url)).arrayBuffer()); } catch (e) { return blocked(`the Khronos glTF Validator ${VALIDATOR.version} isn't cached and the network is unreachable (${(e as Error).message})`, `run once with the network, or unpack ${url} into ${dir}`); }
    const integrity = `sha512-${createHash('sha512').update(got).digest('base64')}`;
    if (integrity !== VALIDATOR.integrity) return blocked(`the Khronos glTF Validator ${VALIDATOR.version} fetched from ${url} hashes to ${integrity}, not the pinned ${VALIDATOR.integrity}`, `reach the npm registry's own tarball`);
    const staging = `${dir}.${process.pid}`;
    mkdirSync(staging, { recursive: true });
    writeFileSync(join(staging, 'validator.tgz'), got);
    const tar = spawnSync('tar', ['-xzf', 'validator.tgz'], { cwd: staging, encoding: 'utf8' });
    if (tar.status !== 0) return blocked(`the validator's tarball didn't unpack: ${tar.stderr}`, `unpack ${url} into ${dir}`);
    renameSync(staging, dir);
  }
  return createRequire(join(dir, 'package', 'package.json'))('./') as Validator;
}

const infos = new Map<string, JsonObject>();
export async function validatorInfo(f: Fetched): Promise<JsonObject> {
  const held = infos.get(f.sha);
  if (held) return held;
  const v = await khronosValidator();
  const resource = (uri: string): Promise<Uint8Array> => {
    const b = f.files[uri] ?? f.files[decodeURIComponent(uri)];
    return b ? Promise.resolve(new Uint8Array(b)) : Promise.reject(Error(`${f.model.name} names ${uri}, which isn't pinned`));
  };
  const report = await v.validateBytes(new Uint8Array(f.bytes), { uri: basename(f.model.main.path), maxIssues: 0, externalResourceFunction: resource });
  const info = obj(report['info'], `the validator's info for ${f.model.name}`);
  infos.set(f.sha, info);
  return info;
}

export function probeEach(bin: string, out: string, fetched: Fetched[], planted?: typeof PLANTED): JsonObject[] {
  const args = ['run', '--backend', 'noop', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const calls = fetched.map((f) => ({ call: 'probe', files: { [f.sha]: f.path } }));
  mkdirSync(out, { recursive: true });
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (run.error && (run.error as NodeJS.ErrnoException).code !== 'ETIMEDOUT') throw Error(`${name}: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  expect(run.error, `${name} finished within its timeout`).toBeUndefined();
  expect(run.status, `${name} exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((line) => line !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  let answer: JsonValue;
  try { answer = JSON.parse(lines[0]!) as JsonValue; } catch { return expect.fail(`${name}: its answer is not JSON: ${lines[0]!.slice(0, 600)}`); }
  const a = obj(answer, `${name}: the answer`);
  expect(a['ok'], `${name} refused the run: ${shown(a)}`).toBe(true);
  const replies = arr(a['replies'], `${name}: replies`).map((r, i) => obj(r, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies.map((r, i) => {
    const what = `${name}: the probe of ${fetched[i]!.model.name}`;
    expect(r['code'], `${what} was answered, not refused: ${shown(r)}`).toBeUndefined();
    const entries = arr(r['probes'], `${what}: probes`);
    expect(entries.length, `${what}: one entry for its one file`).toBe(1);
    return obj(entries[0], `${what}: probes[0]`);
  });
}

const COUNTS: [string, string][] = [['triangles', 'totalTriangleCount'], ['vertices', 'totalVertexCount'], ['uv_sets', 'maxUVs'], ['materials', 'materialCount'], ['animations', 'animationCount']];
export function countFailures(model: Model, info: JsonObject, entry: JsonObject): string[] {
  const name = model.name;
  if (entry['code'] !== undefined) {
    const r = model.refused;
    if (r && entry['code'] === r.code && entry['path'] === r.path && String(entry['what']).includes(r.naming)) return [];
    return [`${name}: the probe refused it ${String(entry['code'])} at ${String(entry['path'])}: ${String(entry['what'])}`];
  }
  const mesh = isObject(entry['probe']) && isObject(entry['probe']['mesh']) ? entry['probe']['mesh'] : {};
  const count = (field: string): JsonValue | undefined => (field === 'animations' && Array.isArray(mesh['animations']) ? mesh['animations'].length : mesh[field]);
  return COUNTS.filter(([field, key]) => count(field) !== info[key])
    .map(([field, key]) => `${name}: probe.mesh.${field} is ${JSON.stringify(count(field))}, where the validator's ${key} is ${JSON.stringify(info[key])}`);
}
