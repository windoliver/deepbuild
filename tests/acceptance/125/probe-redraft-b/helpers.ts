import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { blocked, isObject, readGltf, sha256, type JsonObject } from '../../423/helpers.ts';
import { KHRONOS_CACHE } from '../../428/helpers.ts';
import { probeCall, probedOf, runGpu, type Planted } from '../../435/import/helpers.ts';

export const AC5 = 'AC5 #125.71e60e06';
export const TIMEOUT = 3_600_000;
export const COUNTS_INSTANCES = 'probe-counts-instances' as unknown as Planted;

interface Pin { path: string; sha256: string; size: number }
export interface Model { name: string; licenses: string[]; variant: 'glTF-Binary' | 'glTF'; main: Pin; files: Record<string, Pin> }
export const SAMPLES = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'samples.json'), 'utf8')) as { repository: string; commit: string; models: Model[] };

async function pinnedBytes(pin: Pin): Promise<Buffer> {
  const file = join(KHRONOS_CACHE, pin.sha256);
  if (existsSync(file)) { const bytes = readFileSync(file); if (sha256(bytes) === pin.sha256) return bytes; }
  const url = `https://raw.githubusercontent.com/${SAMPLES.repository}/${SAMPLES.commit}/${encodeURI(pin.path)}`;
  let bytes: Buffer;
  try {
    const response = await fetch(url);
    if (!response.ok) return blocked(`fetching ${pin.path} at ${SAMPLES.commit.slice(0, 10)} answered HTTP ${response.status}`, `reach ${url}`);
    bytes = Buffer.from(await response.arrayBuffer());
  } catch (e) {
    return blocked(`${pin.path} isn't cached and the network is unreachable (${(e as Error).message})`, `run once with the network, or place the file at ${file}`);
  }
  expect(sha256(bytes), `${pin.path} at ${SAMPLES.commit.slice(0, 10)} has its pinned SHA-256`).toBe(pin.sha256);
  mkdirSync(KHRONOS_CACHE, { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, bytes);
  renameSync(temp, file);
  return bytes;
}

export interface Laid { model: Model; sha: string; path: string; bytes: Buffer; beside: Map<string, Buffer> }
export async function layOut(model: Model, folder: string): Promise<Laid> {
  const main = await pinnedBytes(model.main);
  const beside = new Map<string, Buffer>();
  for (const [rel, pin] of Object.entries(model.files)) beside.set(rel, await pinnedBytes(pin));
  if (beside.size === 0) return { model, sha: model.main.sha256, path: join(KHRONOS_CACHE, model.main.sha256), bytes: main, beside };
  const path = join(folder, basename(model.main.path));
  mkdirSync(folder, { recursive: true });
  writeFileSync(path, main);
  for (const [rel, bytes] of beside) { mkdirSync(dirname(join(folder, rel)), { recursive: true }); writeFileSync(join(folder, rel), bytes); }
  return { model, sha: model.main.sha256, path, bytes: main, beside };
}

export function placedMoreThanOnce(l: Laid): boolean {
  const nodes = (readGltf(l.bytes).json['nodes'] ?? []) as JsonObject[];
  const meshes = nodes.map((n) => n['mesh']).filter((m) => typeof m === 'number');
  return new Set(meshes).size < meshes.length;
}

const VALIDATOR = { version: '2.0.0-dev.3.10', integrity: 'sha512-odJ4k0tRkGXiDGn78yDBg+fBbAIvBnXxh3RwAta0emSxGtyagFE8B4xELB1oYe3S5RD8Ci3uZAsZaascH2LAEQ==' };
type Validator = { validateBytes: (b: Uint8Array, o?: object) => Promise<{ info?: Record<string, unknown> }> };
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

export interface Counts { triangles: unknown; vertices: unknown; uv_sets: unknown; materials: unknown; 'animations.length': unknown }
export async function validatorCounts(l: Laid): Promise<Counts> {
  const v = await khronosValidator();
  const report = await v.validateBytes(new Uint8Array(l.bytes), {
    uri: basename(l.model.main.path),
    maxIssues: 0,
    externalResourceFunction: (uri: string) => {
      const bytes = l.beside.get(decodeURIComponent(uri)) ?? l.beside.get(uri);
      return bytes ? Promise.resolve(new Uint8Array(bytes)) : Promise.reject(Error(`${l.model.name} has no file ${uri}`));
    },
  });
  const info = report.info ?? {};
  return { triangles: info['totalTriangleCount'], vertices: info['totalVertexCount'], uv_sets: info['maxUVs'], materials: info['materialCount'], 'animations.length': info['animationCount'] };
}

export function probeEach(bin: string, out: string, laid: Laid[], planted?: Planted): JsonObject[] {
  const { replies } = runGpu(bin, out, laid.map((l) => probeCall({ [l.sha]: l.path })), planted);
  return replies.map((reply, i) => probedOf(reply, [laid[i]!.sha], `the probe of ${laid[i]!.model.name}`).entries[0]!);
}

export function countFailures(name: string, entry: JsonObject, want: Counts): string[] {
  if (entry['code'] !== undefined) return [`${name}: the probe refused it ${String(entry['code'])} at ${String(entry['path'])}: ${String(entry['what'])}`];
  const mesh = isObject(entry['probe']) && isObject(entry['probe']['mesh']) ? entry['probe']['mesh'] : {};
  const animations = mesh['animations'];
  const got: Counts = { triangles: mesh['triangles'], vertices: mesh['vertices'], uv_sets: mesh['uv_sets'], materials: mesh['materials'], 'animations.length': Array.isArray(animations) ? animations.length : animations };
  return (Object.keys(want) as (keyof Counts)[])
    .filter((k) => got[k] !== want[k])
    .map((k) => `${name}: probe.mesh.${k} is ${JSON.stringify(got[k])}, where the Khronos glTF Validator reports ${JSON.stringify(want[k])}`);
}
