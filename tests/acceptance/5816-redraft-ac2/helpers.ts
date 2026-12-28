import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { release, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import {
  DARK_SKY, type JsonObject, type JsonValue, type Side, box, exposureFixture, lightsFixture, look, material, occluderFixture,
  orthoFixture, sceneDoc, sphereFixture, sun, translationFixture, writeJson,
} from '../458/relations/helpers.ts';

export type { JsonObject };

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const MIB = 1024 * 1024;

export const AC2 = 'AC2 #5816.702bc75c';
export const TIMEOUT = 3_600_000;
export const LIGHT_LEVEL = 'parity/relation/light-level.scene';
export const SURFACE_BACK = 'parity/relation/surface-back.scene';
export const EXPOSURE_DOUBLES = 'parity/relation/exposure-doubles.scene';
export const BLOOM_AT_SCALE_ONE = 'bloom-at-exposure-scale-1:shown';

export type Planted = 'exposure_after_tone_map' | 'bloom_without_karis';

export interface Shown { size: [number, number]; frame: number; fps: number; sides: Record<string, Side> }
export interface Machine { platform: string; os: string; adapter: JsonObject }
export interface Reading { machine: Machine; lane: Record<string, string>; frames: Record<string, string> }

export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

export function useDeepGpu(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-5816-ac2-bin-'));
    const supplied = process.env['DEEP_BIN_DIR'];
    if (supplied !== undefined) {
      copyFileSync(join(resolve(supplied), 'deep-gpu'), join(dir, 'deep-gpu'));
      return;
    }
    const env = {
      ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0',
      ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
    };
    const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-gpu'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * MIB });
    if (run.status !== 0) error = `cargo build --locked --bin deep-gpu failed: ${run.error?.message ?? run.stderr.slice(-3000)}`;
    else copyFileSync(join(REPO, 'target', 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    expect(error, 'deep-gpu builds').toBe('');
    return join(dir, 'deep-gpu');
  };
}

export function useOut(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-5816-ac2-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

function bloomAtScaleOne(): Shown {
  const doc = sceneDoc('bloom-scale-1-5816', [320, 200], {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 8], target: [0, 0.5, 0], fov: 40, near: 0.1, far: 200 } },
    sky: DARK_SKY,
    stone: material({ base_color: [0.6, 0.6, 0.6, 1], roughness: 0.8 }),
    ember: material({ base_color: [0, 0, 0, 1], roughness: 1, emission: [1, 0.6, 0.2], emission_strength: 6 }),
    floor: box([14, 0.2, 14], [0, -0.1, 0], 'stone'),
    glow: box([0.5, 0.5, 0.5], [0.6, 0.25, 1.6], 'ember'),
    key: sun(0.5, [-55, -40, 0], true),
  });
  const atScaleOne = look({ tone_map: 'filmic', bloom: { intensity: 0.04, radius: 0.85 } });
  delete atScaleOne['exposure'];
  return { size: [320, 200], frame: 0, fps: 30, sides: { shown: { doc, look: atScaleOne } } };
}

export const shownFixtures = (): Record<string, Shown> => ({
  'exposure-doubles': exposureFixture(),
  'lights-add': lightsFixture(),
  'ortho-shift': orthoFixture(),
  'sphere-turn': sphereFixture(),
  'occluder-never-brightens': occluderFixture(),
  translation: translationFixture(),
  'bloom-at-exposure-scale-1': bloomAtScaleOne(),
});

function shownCalls(out: string): { name: string; call: JsonObject }[] {
  return Object.entries(shownFixtures()).flatMap(([fixture, f]) => Object.entries(f.sides).map(([side, s]) => ({
    name: `${fixture}:${side}`,
    call: { call: 'view3d', doc: writeJson(out, `${fixture}-${side}`, s.doc), look: s.look, size: f.size, fps: f.fps, from: f.frame, frames: 1 },
  })));
}

function replied(reply: JsonValue | undefined, what: string): JsonObject {
  const r = reply as JsonObject;
  if (r?.['code'] === 'unsupported_platform' || r?.['code'] === 'no_device') inconclusive(`${what} reports ${String(r['code'])}`);
  expect(r?.['code'], `${what} is answered: ${JSON.stringify(reply).slice(0, 1500)}`).toBeUndefined();
  return r;
}

export function readingOf(bin: string, out: string, planted?: Planted): Reading {
  const shown = shownCalls(out);
  const calls = [{ call: 'full_lane', store: join(out, 'goldens'), configured: {} }, ...shown.map((s) => s.call)];
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: 1_800_000, killSignal: 'SIGKILL' });
  expect(run.status, `deep-gpu ${args.join(' ')} exits 0: ${run.error?.message ?? run.stderr.slice(-2000)}`).toBe(0);
  const answer = JSON.parse(run.stdout) as JsonObject;
  expect(answer['ok'], `deep-gpu ${args.join(' ')} takes the scenario: ${run.stdout.slice(0, 1500)}`).toBe(true);
  const replies = answer['replies'] as JsonValue[];
  const lane = replied(replies[0], 'full_lane');
  const lanes: Record<string, string> = {};
  for (const row of lane['fixtures'] as JsonObject[]) lanes[row['fixture'] as string] = row['result'] as string;
  const frames: Record<string, string> = {};
  shown.forEach(({ name }, i) => {
    const rows = replied(replies[i + 1], `view3d of ${name}`)['frames'] as JsonObject[];
    expect(rows.length, `view3d of ${name} draws one frame`).toBe(1);
    frames[name] = rows[0]!['pixel_hash'] as string;
    expect(frames[name], `view3d of ${name} gives the frame's pixel hash`).toMatch(/^[0-9a-f]{64}$/);
  });
  return { machine: { platform: process.platform, os: release(), adapter: lane['adapter'] as JsonObject }, lane: lanes, frames };
}

export const mergeBase = (): Reading & { base: string } => JSON.parse(readFileSync(join(HERE, 'base-readings.json'), 'utf8')) as Reading & { base: string };

export function onTheMergeBasesMachine(now: Reading, base: Reading): void {
  if (JSON.stringify(now.machine) !== JSON.stringify(base.machine)) {
    inconclusive(`pixel hashes and relation results hold on one machine: the merge base's were read on ${JSON.stringify(base.machine)}, this is ${JSON.stringify(now.machine)}`);
  }
}

export function changesFromTheMergeBase(now: Reading, base: Reading): string[] {
  const changes: string[] = [];
  for (const [fixture, result] of Object.entries(base.lane)) {
    if (fixture === LIGHT_LEVEL) continue;
    if (now.lane[fixture] !== result) changes.push(`${fixture}: the full lane reads ${now.lane[fixture] ?? 'nothing'}, the merge base ${result}`);
  }
  if (SURFACE_BACK in now.lane && now.lane[SURFACE_BACK] !== 'PASS') changes.push(`${SURFACE_BACK}: the full lane reads ${now.lane[SURFACE_BACK]}, not PASS`);
  for (const [frame, hash] of Object.entries(base.frames)) {
    if (now.frames[frame] !== hash) changes.push(`${frame}: pixel hash ${now.frames[frame]?.slice(0, 16) ?? 'none'}, the merge base's ${hash.slice(0, 16)}`);
  }
  return changes;
}
