import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { KHRONOS_CACHE, KHRONOS_COMMIT, REPO, arr, blocked, obj, sha256, shown, str, type JsonObject, type JsonValue } from '../428/helpers.ts';
import { readGltf, type Gltf } from '../428/reference.ts';

export const AC2 = 'AC2 #423.5a4d9d3b';
export const AC3 = 'AC3 #423.57db7d87';
export const AC4 = 'AC4 #423.4c6dcf97';
export const ASSET = 'asset';

export interface Pin { name: string; path: string; sha256: string; size: number; license: JsonObject }

const license = (id: 'CC0-1.0' | 'CC-BY-4.0', credit: string): JsonObject => ({
  id,
  terms: id === 'CC0-1.0' ? 'https://creativecommons.org/publicdomain/zero/1.0/legalcode' : 'https://creativecommons.org/licenses/by/4.0/legalcode',
  shareable: true,
  credit,
});

export const NEGATIVE_SCALE: Pin = {
  name: 'NegativeScaleTest', path: 'Models/NegativeScaleTest/glTF-Binary/NegativeScaleTest.glb',
  sha256: 'ea8c41fd0630f03adcf7a5c06bf86d7b850fa510b6f07cc51eb1fccc205a50f2', size: 62568,
  license: license('CC-BY-4.0', '© 2023 Analytical Graphics, Inc.; model and textures by Ed Mackey (NegativeScaleTest, CC BY 4.0)'),
};
export const TEXTURE_TRANSFORM_MULTI: Pin = {
  name: 'TextureTransformMultiTest', path: 'Models/TextureTransformMultiTest/glTF-Binary/TextureTransformMultiTest.glb',
  sha256: '569aedb53822d5721e7e06af5983348683d4b2ffb1d469338ad4f02bf6a74911', size: 388264,
  license: license('CC-BY-4.0', '© 2020 Analytical Graphics, Inc.; model and textures by Ed Mackey (TextureTransformMultiTest, CC BY 4.0)'),
};
export const TEXTURE_ENCODING: Pin = {
  name: 'TextureEncodingTest', path: 'Models/TextureEncodingTest/glTF-Binary/TextureEncodingTest.glb',
  sha256: 'c2f654bdf918e3cce93db3f8d8c1b008b90d3089e756c9b38149e9306b1338f4', size: 21612,
  license: license('CC0-1.0', '2017, lexaknyazev (TextureEncodingTest, CC0 1.0)'),
};

export interface Fetched { pin: Pin; path: string; gltf: Gltf }

const gitBlob = (bytes: Buffer): string => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');

function committedBlobs(): Set<string> {
  const ids = new Set<string>();
  const tree = execFileSync('git', ['ls-tree', '-r', 'HEAD'], { cwd: REPO, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
  for (const line of tree.split('\n')) { const id = line.split(/\s+/)[2]; if (id) ids.add(id); }
  const index = execFileSync('git', ['ls-files', '-s'], { cwd: REPO, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
  for (const line of index.split('\n')) { const id = line.split(/\s+/)[1]; if (id) ids.add(id); }
  return ids;
}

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
    writeFileSync(temp, bytes);
    renameSync(temp, cached);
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

export const probeCall = (f: Fetched): JsonObject => ({ call: 'probe', files: { [f.pin.sha256]: f.path } });

export function probeEntry(reply: JsonObject, f: Fetched): JsonObject {
  expect(reply['code'], `the probe was answered, not refused: ${shown(reply)}`).toBeUndefined();
  const entries = arr(reply['probes'], 'the probe: probes').map((p, i) => obj(p, `the probe: probes[${i}]`));
  const entry = entries.find((e) => e['sha256'] === f.pin.sha256);
  expect(entry, `the probe answers for ${f.pin.name}`).toBeDefined();
  expect(entry!['code'], `${f.pin.name} is admitted, not refused: ${shown(entry)}`).toBeUndefined();
  return entry!;
}

export function importIds(entry: JsonObject, f: Fetched): Map<number, string> {
  const mesh = obj(obj(entry['probe'], `${f.pin.name}: probe`)['mesh'], `${f.pin.name}: probe.mesh`);
  const ids = new Map<number, string>();
  for (const [i, v] of arr(mesh['ids'], `${f.pin.name}: probe.mesh.ids`).entries()) {
    const row = obj(v, `${f.pin.name}: probe.mesh.ids[${i}]`);
    ids.set(row['node'] as number, str(row['id'], `${f.pin.name}: probe.mesh.ids[${i}].id`));
  }
  return ids;
}

export const sceneItem = (f: Fetched): JsonObject => ({ kind: 'mesh.asset@1', params: { sha256: f.pin.sha256, node: { scene: 0 } }, at: { pos: [0, 0, 0] } });

export function disk(cx: number, cy: number, radius: number): [number, number][] {
  const out: [number, number][] = [];
  for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y++) {
    for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x++) {
      if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= radius) out.push([x, y]);
    }
  }
  return out;
}
