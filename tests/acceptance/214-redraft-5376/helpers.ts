import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { CHUNKS, CHUNK_INDICES, CHUNK_VERTICES, FUEL_BUDGET, MEMORY_MIB, grayScottText, logicWrites } from './gray-scott.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const CRITERION = '#214.6c64caae';
export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const SLOW = 7_200_000;
const MIB = 1024 * 1024;
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';

function cargoEnv(target?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
  delete env['CARGO_TARGET_DIR'];
  if (target) env['CARGO_TARGET_DIR'] = target;
  return env;
}

function cargoBuild(args: string[], cwd: string, target?: string): void {
  const run = spawnSync('cargo', ['build', '--locked', ...args], { cwd, env: cargoEnv(target), encoding: 'utf8', maxBuffer: 64 * MIB });
  if (run.error || run.status !== 0) throw Error(`BLOCKED: cargo build ${args.join(' ')} failed: ${run.error?.message ?? run.stderr.slice(-3000)}`);
}

export function deepGpu(): string {
  const supplied = process.env['DEEP_BIN_DIR'];
  if (supplied !== undefined) return join(resolve(supplied), 'deep-gpu');
  cargoBuild(['--bin', 'deep-gpu'], REPO);
  return join(REPO, 'target', 'debug', 'deep-gpu');
}

export interface Program { bytes: Buffer; sha: string }
export function assembleGrayScott(dir: string): Program {
  const wat = join(REPO, 'tests', 'acceptance', '544', 'wat');
  const target = join(REPO, 'target', 'acceptance-214-redraft-5376-wat');
  cargoBuild(['--manifest-path', join(wat, 'Cargo.toml')], wat, target);
  const file = join(dir, 'gray-scott.wat');
  writeFileSync(file, grayScottText());
  const run = spawnSync(join(target, 'debug', 'acceptance-544-wat'), [dir, file], { encoding: 'utf8', maxBuffer: 64 * MIB });
  if (run.status !== 0) throw Error(`the assembler refused the Gray-Scott program: ${run.stderr.slice(-3000)}`);
  const bytes = readFileSync(join(dir, 'gray-scott.wasm'));
  return { bytes, sha: createHash('sha256').update(bytes).digest('hex') };
}

export function useTempDir(): { make: () => string; clean: () => void } {
  const made: string[] = [];
  return {
    make: () => {
      const d = mkdtempSync(join(tmpdir(), 'deep-214-redraft-5376-'));
      made.push(d);
      return d;
    },
    clean: () => {
      for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
    },
  };
}

export const SIZE: [number, number] = [640, 360];
export const LOGIC_ID = 'reaction';
export const MESH_ID = 'torus';

const LOOK: JsonObject = {
  id: 'look-214-redraft-5376', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #214 redraft acceptance look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

export function torusScene(program: Program): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 6.5, 7.5], target: [0, -0.4, 0], fov: 42, near: 0.5, far: 60 } },
    sky: { kind: 'sky@1', params: { top: [0.02, 0.03, 0.06, 1], low: [0.04, 0.04, 0.05, 1], ambient_top: [0.3, 0.3, 0.34], ambient_low: [0.12, 0.12, 0.12] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-55, 30, 0] } },
    skin: { kind: 'material@1', params: { base_color: [1, 1, 1, 1], metallic: 0, roughness: 0.7 } },
    [LOGIC_ID]: {
      kind: 'logic@1',
      params: { program: program.sha, step_rate: 60, reads: [], writes: logicWrites() as unknown as JsonObject, budget: { fuel: FUEL_BUDGET, memory: MEMORY_MIB } },
    },
    [MESH_ID]: {
      kind: 'mesh.logic@1',
      params: {
        logic: LOGIC_ID, chunks: CHUNKS, max_vertices: CHUNK_VERTICES, max_indices: CHUNK_INDICES,
        positions: 'positions', normals: 'normals', colors: 'colors', indices: 'indices', counts: 'counts',
      },
      material: 'skin',
    },
  };
  let order = 0;
  const ordered: JsonObject = {};
  for (const [id, item] of Object.entries(items)) ordered[id] = { id, name: id, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id: 'gray-scott-torus', profile: 'scene', title: 'A Gray-Scott reaction on a torus', description: 'A 128 × 256 Gray-Scott reaction on a torus, colored by logic.',
    size: SIZE, seed: 214, camera: 'cam', transport: { span: '12s', frame_rate: [60, 1] },
    requires: { modules: { scene3d: '^1', logic: '^1' } }, layers: { main: { writer: 'agent:sess-214', title: 'main', order: 'a0' } }, items: ordered,
  };
}

export interface Seek { after: number; to: number }
export function view3dCall(docPath: string, program: Program, programPath: string, frames: number, extra: JsonObject): JsonObject {
  return { call: 'view3d', doc: docPath, size: SIZE, look: LOOK, fps: 60, frames, assets: { [program.sha]: programPath }, ...extra };
}

export interface Frame { frame: number; hash: string | null; uploads: number[] | null }
export function runDeepGpu(bin: string, out: string, calls: JsonObject[]): Frame[][] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 4096 * MIB, timeout: SLOW, killSignal: 'SIGKILL' });
  if (r.error) throw r.error;
  expect(r.status, `deep-gpu run exits 0; stderr: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-gpu run answers one line').toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonObject;
  expect(answer['ok'], `deep-gpu run answers ok: ${JSON.stringify(answer).slice(0, 2000)}`).toBe(true);
  return (answer['replies'] as JsonObject[]).map((reply, i) => {
    if (reply['code'] === 'unsupported_platform' || reply['code'] === 'gpu_unavailable') expect.fail(`INCONCLUSIVE: view3d reports ${String(reply['code'])}; this is not a pass`);
    expect(reply['code'], `view3d call ${i} draws: ${JSON.stringify(reply).slice(0, 2000)}`).toBeUndefined();
    return (reply['frames'] as JsonObject[]).map((f) => {
      const uploads = (f['chunk_uploads'] as JsonObject | undefined)?.[MESH_ID];
      return { frame: f['frame'] as number, hash: (f['pixel_hash'] as string | null) ?? null, uploads: Array.isArray(uploads) ? (uploads as number[]) : null };
    });
  });
}
