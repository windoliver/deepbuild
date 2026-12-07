import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [bin, repo, out, mode, framesArg] = process.argv.slice(2);
const SIZE = [1280, 720];
const MARGIN = 24;
const FRAMES = Number(framesArg);

function glassDoc() {
  const items = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', target: [0, 0.5, 0], orbit: { azimuth: 30, elevation: 20, distance: 6 }, fov: 45, near: 0.1, far: 100 } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-45, 30, 0] } },
    floor_mat: { kind: 'material@1', params: { base_color: [0.3, 0.3, 0.3, 1], roughness: 0.8 } },
    floor: { kind: 'plate@1', params: { grid: [1, 1], size: [20, 20] }, at: { pos: [0, 0, 0] }, material: 'floor_mat' },
  };
  for (let i = 0; i < 8; i++) {
    items[`m${i}`] = { kind: 'material@1', params: { base_color: [0.1 + 0.1 * i, 0.5, 0.9 - 0.1 * i, 1], alpha_mode: 'blend', alpha: 0.35 } };
    items[`glass${i}`] = { kind: 'mark.box@1', params: { size: [1.2, 1.2, 1.2] }, at: { pos: [0.25 * i - 1, 0.6, -0.3 * i] }, material: `m${i}`, resolve: 'per_pixel' };
  }
  let order = 0;
  const withIds = Object.fromEntries(Object.entries(items).map(([key, item]) => [key, { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item }]));
  return {
    format: 1, id: 'glass-orbit', profile: 'scene', title: 'glass orbit', size: SIZE, camera: 'cam', transport: { span: '2s' },
    requires: { modules: { scene3d: '^1' } }, layers: { main: { writer: 'agent', title: 'main', order: 'a0' } },
    channels: { orbit: { target: 'items/cam/params/orbit/azimuth', type: 'f32', keys: { k0: { t: '0s', value: 30, interp: 'linear' }, k1: { t: '2s', value: 390, interp: 'linear' } } } },
    items: withIds,
  };
}

mkdirSync(out, { recursive: true });
const docPath = join(out, 'glass-orbit.json');
writeFileSync(docPath, JSON.stringify(glassDoc()));
const call = { call: 'view3d', doc: docPath, size: SIZE, frames: FRAMES, fps: 120, look: { roles: { accent: '#1aa3c8', ground: '#000000' } } };
if (mode === 'capture') Object.assign(call, { capture: 'every', window: { size: [SIZE[0] + 2 * MARGIN, SIZE[1] + 2 * MARGIN], view: [MARGIN, MARGIN], page: [18, 18, 18] } });
else Object.assign(call, { capture: [], timings: true });
const run = spawnSync(bin, ['run'], { cwd: repo, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000 });
const answer = JSON.parse(run.stdout.trim().split('\n')[0]);
writeFileSync(join(out, 'reply.json'), JSON.stringify(answer, null, 1));
if (!answer.ok) {
  console.log(JSON.stringify(answer).slice(0, 2000));
  process.exit(1);
}
const rows = answer.replies[0].frames;
const summary = mode === 'capture'
  ? { frames: rows.length, pixel_hashes: rows.map((r) => r.pixel_hash), windows: rows.map((r) => r.window), finals: rows.map((r) => r.final) }
  : { frames: rows.length, wall_ms: rows.map((r) => r.wall_ms) };
writeFileSync(join(out, 'summary.json'), JSON.stringify(summary));
console.log(JSON.stringify({ mode, frames: rows.length }));
