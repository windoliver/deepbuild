import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PROBE = join(REPO, 'tests', 'acceptance', '4759', 'probe');
const WORK = join(process.env.CARGO_TARGET_DIR || join(REPO, 'target'), 'acceptance-4759');
export const SWARM_SLOTS = 100_000;
export const FEW_SLOTS = 10_000;
export const WARM_UP_FRAMES = 2;
export const COUNTED_FRAMES = 30;
export const WATCHED_SLOT_MOVES_AT_STEP = 5;

function childEnv() {
  const { GIT_DIR, GIT_WORK_TREE, ...rest } = process.env;
  return { ...rest, CARGO_INCREMENTAL: rest.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_RELEASE_DEBUG: '0' };
}

const tail = (text, n = 3000) => String(text ?? '').split('\n').filter((line) => !/Blocking waiting/.test(line)).join('\n').slice(-n);

export function buildProbe() {
  const copy = join(WORK, 'probe');
  mkdirSync(join(copy, 'src'), { recursive: true });
  const manifest = readFileSync(join(PROBE, 'Cargo.toml'), 'utf8').replaceAll('path = "../../../../crates/', `path = "${join(REPO, 'crates')}/`);
  writeFileSync(join(copy, 'Cargo.toml'), manifest);
  copyFileSync(join(PROBE, 'src', 'main.rs'), join(copy, 'src', 'main.rs'));
  copyFileSync(join(REPO, 'Cargo.lock'), join(copy, 'Cargo.lock'));
  const args = ['build', '--release', '--quiet', '--manifest-path', join(copy, 'Cargo.toml'), '--target-dir', join(WORK, 'build')];
  const r = spawnSync('cargo', args, { cwd: REPO, env: childEnv(), encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.error) return { refused: `BLOCKED: cargo ${args.join(' ')} did not run: ${r.error.message}` };
  if (r.status !== 0) return { refused: `BLOCKED: the probe does not build against this checkout's scene3d (cargo exited ${r.status}):\n${tail(r.stderr)}` };
  return { binary: join(WORK, 'build', 'release', 'acceptance-4759-probe') };
}

export function swarmLook() {
  const look2d = JSON.parse(readFileSync(join(REPO, 'tests', 'acceptance', '465', 'fixtures', 'look.json'), 'utf8'));
  return { ...look2d, id: 'plain-538', basis: 'physical', palette: { ...look2d.palette, night: '#101114', fogcloud: '#c8ccd4', dusk: '#3a3f4a' },
    roles: { ...look2d.roles, ground: 'night', fog: 'fogcloud', dim: 'dusk' }, tone_map: 'none', finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' } };
}

const CROWD_PROGRAM_SHA = createHash('sha256').update('benchmarks/game-state.mjs crowd program').digest('hex');

export function swarmDocument(slots) {
  const items = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 50, 0], target: [0, 0, 0], view_width: 420, near: 1, far: 200 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    paint: { kind: 'material@1', params: { base_color: [0.9, 0.9, 0.2, 1], unlit: true } },
    pebble: { kind: 'mark.box@1', params: { size: [0.6, 0.6, 0.6] }, material: 'paint', visible: false },
    crowd: { kind: 'logic@1', params: { program: CROWD_PROGRAM_SHA, step_rate: 60, reads: [], budget: { fuel: 10_000_000 },
      writes: { live: { type: 'bool', count: slots }, gen: { type: 'i32', count: slots }, pos: { type: 'vec3', count: slots } } } },
    swarm: { kind: 'instance@1', params: { of: ['pebble'], live: { array: 'crowd.live', as: 'bool' }, gen: { array: 'crowd.gen', as: 'u32' }, pos: { array: 'crowd.pos', as: 'f32' } } },
  };
  let order = 0;
  for (const [key, item] of Object.entries(items)) Object.assign(item, { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main' });
  return { format: 1, id: 'swarm', profile: 'scene', title: 'swarm', description: `#4759: canvas-game-state's swarm at ${slots} slots.`, size: [640, 400], seed: 538, camera: 'cam',
    transport: { span: '0.5s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', logic: '^1' } }, layers: { main: { writer: 'agent:alpha', title: 'Main', order: 'a0' } }, items };
}

export function countFrames(binary, slots) {
  const line = { slots, warm: WARM_UP_FRAMES, frames: COUNTED_FRAMES, look: swarmLook(), doc: swarmDocument(slots) };
  const r = spawnSync(binary, [], { input: JSON.stringify(line), env: childEnv(), encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw Error(`the probe exited ${r.status} at ${slots} slots: ${tail(r.stderr)}`);
  return JSON.parse(r.stdout.trim().split('\n').at(-1));
}

export function growthWithSlots(many, few) {
  const extraSlots = many.slots - few.slots;
  return many.frames.map((frame, k) => ({
    frame: WARM_UP_FRAMES + k,
    extraBytes: frame.bytes - few.frames[k].bytes,
    extraLargest: frame.largest - few.frames[k].largest,
    extraSlots,
    many: frame,
    few: few.frames[k],
  }));
}

export function watchedSlotHeights(reading) {
  return reading.drawn.map((d) => d.slot_5000_y);
}

export function expectedWatchedSlotHeights() {
  return Array.from({ length: COUNTED_FRAMES }, (_, k) => (WARM_UP_FRAMES + k >= WATCHED_SLOT_MOVES_AT_STEP ? 0.25 : 0));
}
