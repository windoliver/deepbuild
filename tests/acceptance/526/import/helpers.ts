import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import {
  PLAIN_LOOK, REPO, arr, blocked, inconclusive, num, obj, perspective, sessionDoc, sha256, shown, str, sun, writeJson,
  type JsonObject, type JsonValue,
} from '../../423/helpers.ts';
import { KHRONOS_CACHE } from '../../428/helpers.ts';
import { probeCall, probedOf, runGpu } from '../../435/import/helpers.ts';
import type { Matrix } from '../../1988/glb.ts';

const gitless = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/.test(k)));
for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export const AC = {
  3: 'AC3 #526.8065aff4',
  4: 'AC4 #526.6d772301',
  8: 'AC8 #526.e33775a5',
  9: 'AC9 #526.29d1a6ef',
  10: 'AC10 #526.050e9fa6',
} as const;

export const TIMEOUT = 3_600_000;
export const HERE = dirname(fileURLToPath(import.meta.url));

interface Laid { sha: string; path: string }
export function putFile(dir: string, bytes: Buffer): Laid {
  const sha = sha256(bytes);
  const path = join(dir, sha);
  if (!existsSync(path)) writeFileSync(path, bytes);
  return { sha, path };
}

export function probeEach(bin: string, out: string, files: Laid[]): JsonObject[] {
  const { replies } = runGpu(bin, out, files.map((f) => probeCall({ [f.sha]: f.path })));
  return replies.map((reply, i) => probedOf(reply, [files[i]!.sha], `the probe of ${files[i]!.path}`).entries[0]!);
}

export interface Issue { code: string; path: string }
const issueKey = (i: Issue): string => `${i.code} at ${i.path}`;
function issuesOf(entry: JsonObject, what: string): Issue[] {
  return arr(entry['issues'], `${what}: the refusal's issues`).map((v, i) => {
    const o = obj(v, `${what}: issues[${i}]`);
    return { code: str(o['code'], `${what}: issues[${i}].code`), path: str(o['path'], `${what}: issues[${i}].path`) };
  });
}

export function sameIssueSet(got: Issue[], want: Issue[], what: string): string[] {
  const g = new Set(got.map(issueKey));
  const w = new Set(want.map(issueKey));
  return [
    ...[...w].filter((k) => !g.has(k)).map((k) => `${what} lack ${k}`),
    ...[...g].filter((k) => !w.has(k)).map((k) => `${what} hold ${k}, which isn't expected`),
  ];
}

export function refusedByFormat(entry: JsonObject, want: Issue[], what: string): string[] {
  if (entry['code'] === undefined) return [`${what} was admitted, where it must be refused ${want.map(issueKey).join(', ')}`];
  if (!Array.isArray(entry['issues'])) return [`${what} was refused ${String(entry['code'])} at ${String(entry['path'])} with no issues list: ${shown(entry)}`];
  const issues = issuesOf(entry, what);
  const failures = sameIssueSet(issues, want, `${what}: the refusal's issues`);
  if (issues.length > 0 && (entry['code'] !== issues[0]!.code || entry['path'] !== issues[0]!.path)) {
    failures.push(`${what}: the refusal's code and path (${String(entry['code'])} at ${String(entry['path'])}) aren't its first issue's (${issueKey(issues[0]!)})`);
  }
  return failures;
}

export function admitted(entry: JsonObject, what: string): string[] {
  return entry['code'] === undefined ? [] : [`${what} was refused ${String(entry['code'])} at ${String(entry['path'])}: ${String(entry['what'])}`];
}

export function refusedByLimit(entry: JsonObject, code: string, count: number, what: string): string[] {
  if (entry['code'] === undefined) return [`${what} was admitted, where it must be refused ${code} naming the count ${count}`];
  const failures: string[] = [];
  if (entry['code'] !== code) failures.push(`${what} was refused ${String(entry['code'])}, not ${code}`);
  if (entry['count'] !== count) failures.push(`${what}: the refusal's count is ${JSON.stringify(entry['count'])}, not ${count}`);
  const sentence = typeof entry['what'] === 'string' ? entry['what'] : '';
  if (!new RegExp(`(^|[^0-9])${count}([^0-9]|$)`).test(sentence)) failures.push(`${what}: the refusal's what doesn't name the count ${count}: ${JSON.stringify(entry['what'])}`);
  return failures;
}

interface Bone { id: string; node: number; name: string | null; joint: boolean }
export function bonesOf(entry: JsonObject, what: string): Bone[] {
  expect(entry['code'], `${what} is admitted by the probe, not refused: ${shown(entry)}`).toBeUndefined();
  const mesh = obj(obj(entry['probe'], `${what}: probe`)['mesh'], `${what}: probe.mesh`);
  return arr(mesh['bones'], `${what}: probe.mesh.bones`).map((v, i) => {
    const o = obj(v, `${what}: bones[${i}]`);
    const name = o['name'];
    expect(name === null || typeof name === 'string', `${what}: bones[${i}].name is a string or null`).toBe(true);
    expect(typeof o['joint'], `${what}: bones[${i}].joint is a boolean`).toBe('boolean');
    return { id: str(o['id'], `${what}: bones[${i}].id`), node: num(o['node'], `${what}: bones[${i}].node`), name: name as string | null, joint: o['joint'] as boolean };
  });
}

export function animationNames(entry: JsonObject, what: string): string[] {
  const mesh = obj(obj(entry['probe'], `${what}: probe`)['mesh'], `${what}: probe.mesh`);
  return arr(mesh['animations'], `${what}: probe.mesh.animations`).map((a, i) => str(obj(a, `${what}: animations[${i}]`)['name'], `${what}: animations[${i}].name`));
}

export const ASSET = 'figure';
export const CC0: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };
interface Played { animation: string; span: number }
export function assetDoc(dir: string, id: string, item: string, sha: string, license: JsonObject, pos: number[], played: Played[] = []): string {
  const base = sessionDoc(id, [64, 48], {
    cam: perspective([0, 2, 8], [0, 1, 0], 45),
    sun: sun(3, [-50, 30, 0]),
    [item]: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos } },
  });
  const span = Math.ceil(Math.max(1, ...played.map((p) => p.span))) + 1;
  const doc: JsonObject = {
    ...base,
    requires: { modules: { scene3d: '^1', motion: '^1' } },
    transport: { span: `${span}s` },
    assets: { [ASSET]: { sha256: sha, kind: 'mesh', license } },
  };
  if (played.length > 0) {
    doc['clips'] = Object.fromEntries(played.map((p, k) => [`clip${k}`, { from_asset: { asset: ASSET, animation: p.animation } }]));
    doc['placements'] = Object.fromEntries(played.map((_, k) => [`play${k}`, { clip: `clip${k}`, slots: { item }, start: '0s', order: `a${k}` }]));
  }
  return writeJson(dir, id, doc);
}

interface Evaluation { doc: string; fps: number; from: number; frames: number; evaluate: string[]; assets: Record<string, string>; uris?: Record<string, Record<string, string>> }
export const evaluationCall = (e: Evaluation): JsonObject => ({ call: 'view3d', look: PLAIN_LOOK, size: [64, 48], ...(e as unknown as JsonObject) });

export function rowsOf(reply: JsonObject, what: string): JsonObject[] {
  if (reply['code'] === 'unsupported_platform' || reply['code'] === 'gpu_unavailable') inconclusive(`${what}: view3d answers ${String(reply['code'])}`);
  expect(reply['code'], `${what}: view3d evaluates the document, not refuses it: ${shown(reply)}`).toBeUndefined();
  return arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
}

export function valueOf(row: JsonObject, path: string, what: string): JsonValue {
  const values = obj(row['values'], `${what}: frame ${String(row['frame'])}'s values`);
  expect(path in values, `${what}: frame ${String(row['frame'])} reports ${path}`).toBe(true);
  return values[path]!;
}

export function matrixOf(v: JsonValue, what: string): Matrix {
  const m = arr(v, what).map((x, i) => num(x, `${what}[${i}]`));
  expect(m.length, `${what} has 16 numbers`).toBe(16);
  return m;
}

interface Skinned { node: string; primitive: number; positions: number[][] }
export function skinnedOf(v: JsonValue, what: string): Skinned[] {
  return arr(v, what).map((p, i) => {
    const o = obj(p, `${what}[${i}]`);
    return {
      node: str(o['node'], `${what}[${i}].node`),
      primitive: num(o['primitive'], `${what}[${i}].primitive`),
      positions: arr(o['positions'], `${what}[${i}].positions`).map((q, k) => arr(q, `${what}[${i}].positions[${k}]`).map((x, j) => num(x, `${what}[${i}].positions[${k}][${j}]`))),
    };
  });
}

interface Pin { path: string; sha256: string; size: number }
async function pinnedBytes(repository: string, commit: string, pin: Pin): Promise<Buffer> {
  const file = join(KHRONOS_CACHE, pin.sha256);
  if (existsSync(file)) { const bytes = readFileSync(file); if (sha256(bytes) === pin.sha256) return bytes; }
  const url = `https://raw.githubusercontent.com/${repository}/${commit}/${encodeURI(pin.path)}`;
  let bytes: Buffer;
  try {
    const response = await fetch(url);
    if (!response.ok) return blocked(`fetching ${pin.path} at ${commit.slice(0, 10)} answered HTTP ${response.status}`, `reach ${url}`);
    bytes = Buffer.from(await response.arrayBuffer());
  } catch (e) {
    return blocked(`${pin.path} isn't cached and the network is unreachable (${(e as Error).message})`, `run once with the network, or place the file at ${file}`);
  }
  expect(sha256(bytes), `${pin.path} at ${commit.slice(0, 10)} has its pinned SHA-256`).toBe(pin.sha256);
  mkdirSync(KHRONOS_CACHE, { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, bytes);
  renameSync(temp, file);
  return bytes;
}

interface ValidatorFile { folder: string; name: string; path: string; bytes: Buffer }
export const VALIDATOR_FILES = JSON.parse(readFileSync(join(HERE, 'validator-files.json'), 'utf8')) as { repository: string; commit: string; files: Pin[] };
export async function validatorTestFolders(into: string): Promise<ValidatorFile[]> {
  const out: ValidatorFile[] = [];
  for (const pin of VALIDATOR_FILES.files) {
    const bytes = await pinnedBytes(VALIDATOR_FILES.repository, VALIDATOR_FILES.commit, pin);
    const [folder, name] = pin.path.split('/').slice(-2) as [string, string];
    mkdirSync(join(into, folder), { recursive: true });
    const path = join(into, folder, name);
    writeFileSync(path, bytes);
    out.push({ folder, name, path, bytes });
  }
  return out;
}

const gitBlob = (bytes: Buffer): string => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
let tracked: Set<string> | null = null;
export function committed(bytes: Buffer): boolean {
  if (!tracked) {
    const ids = new Set<string>();
    const tree = execFileSync('git', ['ls-tree', '-r', 'HEAD'], { cwd: REPO, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, env: gitless() });
    for (const line of tree.split('\n')) { const id = line.split(/\s+/)[2]; if (id) ids.add(id); }
    const index = execFileSync('git', ['ls-files', '-s'], { cwd: REPO, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, env: gitless() });
    for (const line of index.split('\n')) { const id = line.split(/\s+/)[1]; if (id) ids.add(id); }
    tracked = ids;
  }
  return tracked.has(gitBlob(bytes));
}

const VALIDATOR = { version: '2.0.0-dev.3.10', integrity: 'sha512-odJ4k0tRkGXiDGn78yDBg+fBbAIvBnXxh3RwAta0emSxGtyagFE8B4xELB1oYe3S5RD8Ci3uZAsZaascH2LAEQ==' };
interface Message { code: string; severity: number; pointer?: string }
type Validator = { validateBytes: (b: Uint8Array, o?: object) => Promise<{ issues?: { messages?: Message[] } }> };
async function khronosValidator(): Promise<Validator> {
  const dir = join(homedir(), '.cache', 'deepbuild-acceptance', `gltf-validator-${VALIDATOR.version}`);
  if (!existsSync(join(dir, 'package', 'package.json'))) {
    const url = `https://registry.npmjs.org/gltf-validator/-/gltf-validator-${VALIDATOR.version}.tgz`;
    let got: Buffer;
    try { got = Buffer.from(await (await fetch(url)).arrayBuffer()); } catch (e) { return blocked(`the Khronos glTF Validator isn't cached and the network is unreachable (${(e as Error).message})`, `reach ${url}`); }
    const integrity = `sha512-${createHash('sha512').update(got).digest('base64')}`;
    expect(integrity, `the Khronos glTF Validator ${VALIDATOR.version} from ${url} has its pinned integrity`).toBe(VALIDATOR.integrity);
    const staging = `${dir}.${process.pid}`;
    mkdirSync(staging, { recursive: true });
    writeFileSync(join(staging, 'validator.tgz'), got);
    const tar = spawnSync('tar', ['-xzf', 'validator.tgz'], { cwd: staging, encoding: 'utf8' });
    expect(tar.status, `the validator's tarball unpacks: ${tar.stderr}`).toBe(0);
    renameSync(staging, dir);
  }
  return createRequire(join(dir, 'package', 'package.json'))('./') as Validator;
}

export async function validatorErrors(bytes: Buffer): Promise<Issue[]> {
  const report = await (await khronosValidator()).validateBytes(new Uint8Array(bytes), { maxIssues: 0 });
  return (report.issues?.messages ?? []).filter((m) => m.severity === 0).map((m) => ({ code: m.code, path: m.pointer ?? '' }));
}

export { sha256 };
export type { JsonObject };
