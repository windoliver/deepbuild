import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  KHRONOS_CACHE, KHRONOS_COMMIT, PLAIN_LOOK, REPO, arr, blocked, frameAt, framesOf, obj, orthoCamera, sceneAsset, sessionDoc, sha256, shown,
  view3dCall, writeJson, type JsonObject, type JsonValue, type ViewFrame,
} from '../428/helpers.ts';
import { list, readGltf, type Gltf, type Ortho } from '../428/reference.ts';

export const AC2 = 'AC2 #423.5a4d9d3b';
export const AC3 = 'AC3 #423.57db7d87';
export const AC4 = 'AC4 #423.4c6dcf97';
export const ASSET = 'asset';
export const RUN_TIMEOUT = 3_600_000;

const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/legalcode';
const CCBY = 'https://creativecommons.org/licenses/by/4.0/legalcode';

export interface Pin { name: string; path: string; sha256: string; size: number; license: JsonObject }

export const NEGATIVE_SCALE: Pin = {
  name: 'NegativeScaleTest', path: 'Models/NegativeScaleTest/glTF-Binary/NegativeScaleTest.glb',
  sha256: 'ea8c41fd0630f03adcf7a5c06bf86d7b850fa510b6f07cc51eb1fccc205a50f2', size: 62568,
  license: { id: 'CC-BY-4.0', terms: CCBY, shareable: true, credit: 'NegativeScaleTest by Ed Mackey, 2023 (glTF Sample Assets, CC BY 4.0)' },
};
export const TEXTURE_TRANSFORM_MULTI: Pin = {
  name: 'TextureTransformMultiTest', path: 'Models/TextureTransformMultiTest/glTF-Binary/TextureTransformMultiTest.glb',
  sha256: '569aedb53822d5721e7e06af5983348683d4b2ffb1d469338ad4f02bf6a74911', size: 388264,
  license: { id: 'CC-BY-4.0', terms: CCBY, shareable: true, credit: '© 2020 Analytical Graphics, Inc.; model and textures by Ed Mackey (TextureTransformMultiTest, CC BY 4.0)' },
};
export const TEXTURE_ENCODING: Pin = {
  name: 'TextureEncodingTest', path: 'Models/TextureEncodingTest/glTF-Binary/TextureEncodingTest.glb',
  sha256: 'c2f654bdf918e3cce93db3f8d8c1b008b90d3089e756c9b38149e9306b1338f4', size: 21612,
  license: { id: 'CC0-1.0', terms: CC0, shareable: true, credit: 'TextureEncodingTest by lexaknyazev, 2017 (glTF Sample Assets, CC0 1.0)' },
};

const gitBlob = (bytes: Buffer): string => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
function committedBlobs(): Set<string> {
  const ids = new Set<string>();
  for (const line of execFileSync('git', ['ls-tree', '-r', 'HEAD'], { cwd: REPO, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 }).split('\n')) { const id = line.split(/\s+/)[2]; if (id) ids.add(id); }
  for (const line of execFileSync('git', ['ls-files', '-s'], { cwd: REPO, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 }).split('\n')) { const id = line.split(/\s+/)[1]; if (id) ids.add(id); }
  return ids;
}

export interface Fetched { pin: Pin; path: string; gltf: Gltf }

export async function fetchByHash(pin: Pin, dir: string): Promise<Fetched> {
  const cached = join(KHRONOS_CACHE, pin.sha256);
  let bytes: Buffer | null = existsSync(cached) ? readFileSync(cached) : null;
  if (!bytes || sha256(bytes) !== pin.sha256) {
    const url = `https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/${KHRONOS_COMMIT}/${pin.path}`;
    try {
      const response = await fetch(url);
      if (!response.ok) blocked(`fetching ${pin.path} at ${KHRONOS_COMMIT.slice(0, 10)} answered HTTP ${response.status}`, `reach ${url}`);
      bytes = Buffer.from(await response.arrayBuffer());
    } catch (e) {
      blocked(`${pin.path} isn't cached and the network is unreachable (${(e as Error).message})`, `run once with the network, or place the file at ${cached}`);
    }
    expect(sha256(bytes), `${pin.path} at ${KHRONOS_COMMIT.slice(0, 10)} has its pinned SHA-256`).toBe(pin.sha256);
    expect(bytes.length, `${pin.path} has its pinned size`).toBe(pin.size);
    mkdirSync(KHRONOS_CACHE, { recursive: true });
    const temp = `${cached}.${process.pid}.tmp`;
    writeFileSync(temp, bytes); renameSync(temp, cached);
  }
  expect(committedBlobs().has(gitBlob(bytes)), `${pin.name} is never committed: no blob in HEAD or the index has its bytes`).toBe(false);
  const path = join(dir, pin.sha256);
  writeFileSync(path, bytes);
  return { pin, path, gltf: readGltf(bytes) };
}

export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: string): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const timedOut = run.error !== undefined && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (run.error && !timedOut) throw Error(`${name}: ${run.error.message}`);
  expect(timedOut, `${name} finished within its timeout`).toBe(false);
  const stdout = run.stdout ?? '';
  expect(run.status, `${name} exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} refused the scenario: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((r, i) => obj(r, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}

export function importIds(g: Gltf): Map<number, string> {
  const nodes = list(g, 'nodes');
  const ids = new Map<number, string>();
  const name = (i: number): string => (nodes[i]!['name'] as string | undefined) ?? '';
  const walk = (group: number[], above: string | null): void => {
    const rank = new Map<string, number>();
    for (const i of group) {
      const n = name(i);
      const k = rank.get(n) ?? 0;
      rank.set(n, k + 1);
      const shared = group.filter((j) => name(j) === n).length > 1;
      const segment = n !== '' && !shared ? n : `${n}~${k}`;
      const id = above === null ? segment : `${above}/${segment}`;
      ids.set(i, id);
      walk((nodes[i]!['children'] as number[] | undefined) ?? [], id);
    }
  };
  const scene = list(g, 'scenes')[(g.json['scene'] as number | undefined) ?? 0]!;
  walk(scene['nodes'] as number[], null);
  return ids;
}

export const nodeNamed = (g: Gltf, name: string): number => {
  const i = list(g, 'nodes').findIndex((n) => n['name'] === name);
  expect(i, `${name} is a node of the file`).toBeGreaterThanOrEqual(0);
  return i;
};

export interface Drawn { reply: JsonObject; frame: ViewFrame; out: string }

export function drawSample(bin: string, out: string, f: Fetched, view: Ortho, items: Record<string, JsonObject>, targets: ('final' | 'linear' | 'ids')[], planted?: string, extra: JsonObject = {}): { probe: JsonObject; drawn: Drawn } {
  const doc = writeJson(out, `doc-${f.pin.name}`, sessionDoc(`blind-423-${f.pin.name}`, view.size, { cam: orthoCamera(view), [ASSET]: sceneAsset(f.pin.sha256), ...items }));
  const view3d = { ...view3dCall({ doc, look: PLAIN_LOOK, size: view.size, targets, imports: true, assets: { [f.pin.sha256]: f.path }, licenses: { [f.pin.sha256]: f.pin.license } }), ...extra };
  const [probe, reply] = runGpu(bin, out, [{ call: 'probe', files: { [f.pin.sha256]: f.path } }, view3d], planted);
  return { probe: probe!, drawn: { reply: reply!, frame: frameAt(framesOf(reply!, f.pin.name), 0, f.pin.name), out } };
}
