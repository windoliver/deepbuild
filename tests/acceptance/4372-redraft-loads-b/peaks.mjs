import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { dropScene } from '../../../benchmarks/drop.mjs';
import { idleMark, idleSince, parsePeakRss } from '../../../scripts/benchmark.mjs';
import { ROOT } from './helpers.mjs';

const TARGET = process.env.CARGO_TARGET_DIR ?? join(ROOT, 'target');
export const GPU = join(TARGET, 'release', 'deep-gpu');
export const PLAY_BAKE = join(TARGET, 'release', 'examples', 'play_bake');
const TIMED = process.platform === 'darwin' ? ['-l'] : ['-f', 'peak_rss_kb=%M'];

function cargo(args, env = process.env) {
  // deadline: a release build of one binary finishes well inside forty minutes
  const built = spawnSync('cargo', ['build', '--locked', '--release', ...args], { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'inherit'], timeout: 2_400_000 });
  if (built.status !== 0) throw Error(`cargo build ${args.join(' ')} exited ${built.status}`);
}

export const buildReleaseGpu = () => cargo(['-p', 'deep-gpu-layer', '--bin', 'deep-gpu']);
export const buildReleasePlayBake = () => cargo(['-p', 'deep-play', '--example', 'play_bake']);

const W = 4096;
const CROWD = `(module (memory (export "memory") 49 49) (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const ${W})) (func (export "init") (param $seed i64)) (func (export "step") (param $k i64) (local $i i32) (loop $each (i32.store (i32.add (i32.const ${W}) (i32.shl (local.get $i) (i32.const 2))) (i32.const 1)) (i32.store (i32.add (i32.const ${W + 400000}) (i32.shl (local.get $i) (i32.const 2))) (i32.const 1)) (f64.store (i32.add (i32.const ${W + 800000}) (i32.mul (local.get $i) (i32.const 24))) (f64.convert_i32_s (i32.sub (i32.rem_u (local.get $i) (i32.const 400)) (i32.const 200)))) (f64.store (i32.add (i32.const ${W + 800008}) (i32.mul (local.get $i) (i32.const 24))) (f64.const 0.25)) (f64.store (i32.add (i32.const ${W + 800016}) (i32.mul (local.get $i) (i32.const 24))) (f64.convert_i32_s (i32.sub (i32.div_u (local.get $i) (i32.const 400)) (i32.const 125)))) (local.set $i (i32.add (local.get $i) (i32.const 1))) (br_if $each (i32.lt_u (local.get $i) (i32.const 100000))))))`;

export function assembleCrowd(dir) {
  const wat = join(ROOT, 'tests', 'acceptance', '544', 'wat');
  cargo(['--manifest-path', join(wat, 'Cargo.toml')], { ...process.env, CARGO_TARGET_DIR: join(TARGET, 'redraft-4372-wat') });
  const source = join(dir, 'crowd.wat');
  writeFileSync(source, CROWD);
  // deadline: assembling one small program takes under a minute
  const run = spawnSync(join(TARGET, 'redraft-4372-wat', 'release', 'acceptance-544-wat'), [dir, source], { encoding: 'utf8', timeout: 60_000 });
  if (run.status !== 0) throw Error(`the assembler refused the crowd program: ${run.stderr}`);
  const path = join(dir, 'crowd.wasm');
  return { path, sha: createHash('sha256').update(readFileSync(path)).digest('hex') };
}

function look() {
  const fixture = JSON.parse(readFileSync(join(ROOT, 'crates', 'deep-gpu-layer', 'fixtures', 'parity', 'relation', 'sphere-turn.json'), 'utf8'));
  return { ...fixture.sides.base.look, tone_map: 'none', finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' } };
}

function swarmScene(crowd, withItems) {
  const top = { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 50, 0], target: [0, 0, 0], view_width: 420, near: 1, far: 200 } };
  const sky = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
  const items = {
    cam: top, sky,
    paint: { kind: 'material@1', params: { base_color: [0.9, 0.9, 0.2, 1], unlit: true } },
    pebble: { kind: 'mark.box@1', params: { size: [0.6, 0.6, 0.6] }, material: 'paint', visible: false },
    crowd: { kind: 'logic@1', params: { program: crowd.sha, step_rate: 60, reads: [], budget: { fuel: 10_000_000 }, writes: { live: { type: 'bool', count: 100000 }, gen: { type: 'i32', count: 100000 }, pos: { type: 'vec3', count: 100000 } } } },
    swarm: { kind: 'instance@1', params: { of: ['pebble'], live: { array: 'crowd.live', as: 'bool' }, gen: { array: 'crowd.gen', as: 'u32' }, pos: { array: 'crowd.pos', as: 'f32' } } },
  };
  let order = 0;
  for (const [key, item] of Object.entries(items)) Object.assign(item, { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main' });
  return {
    format: 1, id: 'swarm', profile: 'scene', title: 'swarm', description: 'A fed 100,000-slot instancer.', size: [640, 400], seed: 3903,
    ...(withItems ? { camera: 'cam' } : {}), transport: { span: '0.5s', frame_rate: [60, 1] },
    requires: { modules: { scene3d: '^1', logic: '^1' } }, layers: { main: { writer: 'agent:alpha', title: 'Main', order: 'a0' } },
    items: withItems ? items : {},
  };
}

function peakOf(bin, args, input) {
  // deadline: one view3d call or one 10 s bake answers well inside ten minutes
  const run = spawnSync('/usr/bin/time', [...TIMED, bin, ...args], { input, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 600_000 });
  if (run.status !== 0) throw Error(`${bin} ${args.join(' ')} exited ${run.status}: ${run.stderr.slice(-2000)}`);
  return { stdout: run.stdout, peak: parsePeakRss(run.stderr, process.platform) };
}

function viewSwarm(dir, crowd, withItems) {
  const out = join(dir, `gpu-${withItems ? 'swarm' : 'floor'}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(out);
  const doc = join(out, 'swarm.json');
  writeFileSync(doc, JSON.stringify(swarmScene(crowd, withItems)));
  const call = { call: 'view3d', doc, look: look(), size: [640, 400], fps: 60, frames: 30, counts: true, assets: { [crowd.sha]: crowd.path } };
  const { stdout, peak } = peakOf(GPU, ['run'], `${JSON.stringify({ out, calls: [call] })}\n`);
  const answer = JSON.parse(stdout.trim().split('\n').at(-1));
  if (answer.ok !== true || answer.replies.some((reply) => reply.code)) throw Error(`deep-gpu answered ${stdout.slice(0, 1500)}`);
  return peak;
}

export function swarmAboveFloor(dir, crowd) {
  const start = loadavg()[0];
  const mark = idleMark();
  const floor = viewSwarm(dir, crowd, false);
  const peak = viewSwarm(dir, crowd, true);
  const idle = idleSince(mark);
  return { mb: Math.max(0, peak - floor) / 2 ** 20, load: { start, end: loadavg()[0] }, idle };
}

export function dropBakePeak() {
  const scene = dropScene();
  scene.transport = { ...scene.transport, span: '10s' };
  const start = loadavg()[0];
  const mark = idleMark();
  const { stdout, peak } = peakOf(PLAY_BAKE, ['play'], JSON.stringify(scene));
  const idle = idleSince(mark);
  if (!stdout.includes('"ok":true')) throw Error(`play_bake answered ${stdout.slice(0, 1500)}`);
  return { mb: peak / 2 ** 20, load: { start, end: loadavg()[0] }, idle };
}
