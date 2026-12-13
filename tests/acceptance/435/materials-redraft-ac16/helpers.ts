import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  DARK_SKY, FURNACE_SKY, KHRONOS_CACHE, KHRONOS_COMMIT, PLAIN_LOOK, REPO, arr, blocked, frameAt, framesOf, isObject, num, obj, orthoCamera, readIds, readLinear,
  sessionDoc, sha256, shown, str, sun, view3dCall, writeJson, type JsonObject, type JsonValue,
} from '../../428/helpers.ts';
import { list, readGltf, traceable, type Gltf } from '../../428/reference.ts';
import { decodeImages, lobeReference, lobeTextureInputs, FLOOR } from './reference.ts';
import type { SampleSetup } from './samples.ts';

export const AC16 = 'AC16 #435.f0f1df8d';
export const ASSET = 'asset';
export const PIXELS = 20;
const TOLERANCE = 0.01;

export interface Fetched { setup: SampleSetup; path: string; gltf: Gltf }

export async function fetchSample(setup: SampleSetup, dir: string): Promise<Fetched> {
  const cached = join(KHRONOS_CACHE, setup.sha256);
  let bytes: Buffer | null = existsSync(cached) ? readFileSync(cached) : null;
  if (!bytes || sha256(bytes) !== setup.sha256) {
    const url = `https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/${KHRONOS_COMMIT}/${setup.path}`;
    try {
      const response = await fetch(url);
      if (!response.ok) blocked(`fetching ${setup.path} at ${KHRONOS_COMMIT.slice(0, 10)} answered HTTP ${response.status}`, `reach ${url}`);
      bytes = Buffer.from(await response.arrayBuffer());
    } catch (e) {
      blocked(`${setup.path} isn't cached and the network is unreachable (${(e as Error).message})`, `run once with the network, or place the file at ${cached}`);
    }
    expect(sha256(bytes), `${setup.path} at ${KHRONOS_COMMIT.slice(0, 10)} has its pinned SHA-256`).toBe(setup.sha256);
    expect(bytes.length, `${setup.path} has its pinned size`).toBe(setup.size);
    mkdirSync(KHRONOS_CACHE, { recursive: true });
    const temp = `${cached}.${process.pid}.tmp`;
    writeFileSync(temp, bytes); renameSync(temp, cached);
  }
  const path = join(dir, setup.sha256);
  writeFileSync(path, bytes);
  return { setup, path, gltf: readGltf(bytes) };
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

const materialName = (g: Gltf, i: number): string => `material ${i} (${String(list(g, 'materials')[i]?.['name'] ?? 'unnamed')})`;

export function droppedFailures(samples: Fetched[], probe: JsonObject): string[] {
  const entries = arr(probe['probes'], 'the probe: probes').map((p, i) => obj(p, `the probe: probes[${i}]`));
  expect(entries.length, 'the probe answers one entry per file').toBe(samples.length);
  const failures: string[] = [];
  samples.forEach((s, i) => {
    const e = entries[i]!;
    expect(e['sha256'], `probes[${i}] is ${s.setup.name}'s`).toBe(s.setup.sha256);
    if (e['code'] !== undefined) { failures.push(`${s.setup.name} was refused at import: ${shown(e['code'])} at ${shown(e['path'])}, ${shown(e['what'])}`); return; }
    for (const [k, d] of arr(e['dropped'], `${s.setup.name}: dropped`).entries()) {
      const entry = obj(d, `${s.setup.name}: dropped[${k}]`);
      const owner = typeof entry['material'] === 'number' ? materialName(s.gltf, entry['material']) : `primitive ${shown(entry['primitive'])}`;
      failures.push(`${s.setup.name} ${owner}: ${str(entry['input'], `${s.setup.name}: dropped[${k}].input`)} is in dropped`);
    }
  });
  return failures;
}

export function sampleDoc(f: Fetched): JsonObject {
  const s = f.setup;
  return sessionDoc(`ac16-${s.name}`, s.view.size, {
    cam: orthoCamera(s.view), sky: s.light === 'furnace' ? FURNACE_SKY : DARK_SKY,
    [ASSET]: { kind: 'mesh.asset@1', params: { sha256: s.sha256, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
    ...(s.backdrop?.items ?? {}), ...(s.light === 'sun' ? { sun: sun(Math.PI, [0, 0, 0]) } : {}),
  });
}

export function view3dOf(f: Fetched, out: string): JsonObject {
  const s = f.setup;
  return view3dCall({
    doc: writeJson(out, `ac16-${s.name}`, sampleDoc(f)), look: PLAIN_LOOK, size: s.view.size, targets: ['linear', 'ids'], imports: true,
    assets: { [s.sha256]: f.path }, licenses: { [s.sha256]: s.license },
  });
}

function shuffled<T>(items: T[], seed: number): T[] {
  const out = [...items];
  let state = seed >>> 0;
  for (let i = out.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const AROUND: [number, number][] = [[0, 0], [-2, -2], [0, -2], [2, -2], [-2, 0], [2, 0], [-2, 2], [0, 2], [2, 2]];

export function renderFailures(f: Fetched, reply: JsonObject, out: string): string[] {
  const s = f.setup;
  const frame = frameAt(framesOf(reply, s.name), 0, s.name);
  const linear = readLinear(out, frame.linear, s.view.size, `${s.name}: linear`);
  const ids = readIds(out, frame, `${s.name}: ids`);
  const ours = (id: string | null): boolean => id === ASSET || (id?.startsWith(`${ASSET}#`) ?? false);
  const candidates: [number, number][] = [];
  for (let y = 2; y < s.view.size[1] - 2; y++) for (let x = 2; x < s.view.size[0] - 2; x++) {
    const id = ids.at(x, y);
    if (ours(id) && AROUND.every(([dx, dy]) => ids.at(x + dx, y + dy) === id)) candidates.push([x, y]);
  }
  const g = f.gltf;
  const tr = traceable(g, s.backdrop?.tris ?? []);
  const ref = lobeReference(g, tr, {
    view: s.view, light: s.light, backdrop: s.backdrop?.tris ?? [], backdropColor: s.backdrop?.color ?? (() => [0, 0, 0]),
    images: decodeImages(g, s.judged), judged: new Set(s.judged),
  }, shuffled(candidates, 435), PIXELS);
  const judged = ref.filter((p) => p.value !== null);
  const failures: string[] = [];
  if (judged.length < PIXELS) failures.push(`${s.name}: only ${judged.length} of ${PIXELS} sampled pixels could be held to the CPU reference; is each judged material drawn where the file puts it?`);
  for (const p of judged) {
    const drawn = linear.at(p.x, p.y);
    const off = [0, 1, 2].filter((c) => !(Math.abs(drawn[c]! - p.value![c]!) <= TOLERANCE * Math.max(p.value![c]!, FLOOR)));
    if (off.length) {
      failures.push(`${s.name} ${materialName(g, p.material)} at (${p.x}, ${p.y}), sampling ${p.textures.join(', ')}: drawn ${drawn.map((v) => v.toFixed(5)).join(', ')}, the CPU reference ${p.value!.map((v) => v.toFixed(5)).join(', ')}, off by more than 1% in channel ${off.join(', ')}`);
    }
  }
  console.log(`${AC16}: ${s.name}: ${judged.length} pixels held to the CPU reference on ${[...new Set(judged.map((p) => p.material))].map((m) => materialName(g, m)).join(', ')}; ${failures.length} failures`);
  return failures;
}

export async function checkSamples(bin: string, out: string, samples: Fetched[], planted?: string): Promise<string[]> {
  const probe = { call: 'probe', files: Object.fromEntries(samples.map((s) => [s.setup.sha256, s.path])) };
  const replies = runGpu(bin, out, [probe, ...samples.map((s) => view3dOf(s, out))], planted);
  const p = replies[0]!;
  expect(p['code'], `the probe was answered, not refused: ${shown(p)}`).toBeUndefined();
  expect(isObject(p['worker']) && num(p['worker']['pid'], 'the probe: worker.pid') > 0, 'the probe names its decode worker').toBe(true);
  return [...droppedFailures(samples, p), ...samples.flatMap((s, i) => renderFailures(s, replies[i + 1]!, out))];
}

export function singleLobeTextures(samples: Fetched[]): { material: string; texture: string }[] {
  const out: { material: string; texture: string }[] = [];
  for (const s of samples) {
    list(s.gltf, 'materials').forEach((_, i) => {
      const inputs = lobeTextureInputs(s.gltf, i);
      if (inputs.length === 1) out.push({ material: `${s.setup.name} ${materialName(s.gltf, i)}`, texture: inputs[0]! });
    });
  }
  return out;
}
