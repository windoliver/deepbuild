import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const EFFECTS_LOOK = join(root, 'tests', 'acceptance', '380', 'fixtures', 'look.json');
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

export const EFFECT_BYTES = { 'effects.grid': 8, 'effects.shadow': 8, 'effects.particles': 8, 'effects.outline': 8, 'effects.glow': 11 };
export const EFFECT_RW_BYTES = { 'effects.grid': 12, 'effects.shadow': 12, 'effects.particles': 12, 'effects.outline': 16, 'effects.glow': 22 };

export const FOGGED_SKY = { top: [0.85, 0.9, 1, 1], low: [0.03, 0.04, 0.08, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.1, 0.1, 0.1], fog: 'background', fog_density: 0.03 };

export const BOX_VERTICES = 24;
export const ballVertices = (segments) => (segments + 1) * (Math.max(Math.floor(segments / 2), 2) + 1);

export function sceneDoc({ title, budgetClass, size, boxes, segments }) {
  const rows = Math.round(Math.sqrt(boxes / 8));
  const items = { cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'perspective', target: [0, 1, 0], orbit: { azimuth: 30, elevation: 25, distance: 14 }, fov: 40 } },
    sky: { id: 'sky', kind: 'sky@1', name: 'Sky', order: 'a1', params: FOGGED_SKY } };
  for (let i = 0; i < boxes; i++) {
    const paint = { fill: { role: 'accent' } };
    const across = 10.5 / (8 * rows - 1);
    items[`box-${i}`] = { id: `box-${i}`, kind: segments ? 'ball@1' : 'mark.box@1', name: `Box ${i}`, order: `b${String(i).padStart(4, '0')}`,
      params: segments ? { tessellation: 'uv', radius: 1, segments, paint } : { size: [1 / rows, 1, 1 / rows], paint }, at: { pos: [(i % (8 * rows)) * across - 5, 0.5, (Math.floor(i / (8 * rows)) * 1.5) / rows - 5] } };
  }
  return { format: 1, profile: 'scene', title, description: `${title}: a #379 bench document.`, size, camera: 'cam',
    requires: { modules: { scene3d: '^1' } }, budget: { class: budgetClass }, transport: { span: '60s' }, items,
    channels: { slide: { target: 'items/box-0/at/pos/2', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '60s', value: 3, interp: 'linear' } } } } };
}

export function effectsDoc(size) {
  const box = (id, order, dims, pos, role) => ({ id, kind: 'mark.box@1', name: id, order, layer: 'main', params: { size: dims, paint: { fill: { role } } }, at: { pos } });
  const items = {
    cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', layer: 'main', params: { projection: 'perspective', target: [0, 0.4, 0], orbit: { azimuth: 30, elevation: 25, distance: 7 }, fov: 40, near: 0.1 } },
    sky: { id: 'sky', kind: 'sky@1', name: 'Sky', order: 'a3', layer: 'main', params: FOGGED_SKY },
    floor: box('floor', 'a1', [12, 0.1, 12], [0, -0.05, 0], 'floor'),
    lamp: box('lamp', 'a2', [1, 1, 1], [0, 0.5, 0], 'lamp'),
    sun: { id: 'sun', kind: 'light.sun@1', name: 'Sun', order: 'a9', layer: 'main', params: { illuminance: Math.PI, shadow: true }, at: { rot: [-55, -40, 0] } },
    sparks: { id: 'sparks', kind: 'particles@1', name: 'Sparks', order: 'b0', layer: 'main', at: { pos: [0, 1.05, 0] },
      params: { count: 2048, emit: { anchor: 'lamp', shape: 'point', rate: 1200, span: 10 }, life: [0.8, 1.6], motion: { ballistic: { v0: [2, 4], gravity: [0, -9.8, 0], drag: 0.2 } },
        size: 3, opacity: 1, color: [{ at: 0, role: 'spark-a' }, { at: 1, role: 'spark-b' }], draw: 'dot' } },
  };
  return { format: 1, id: 'bench-effects', profile: 'scene', title: 'Effects', description: 'The #380 effects bench document.', size, camera: 'cam',
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' }, transport: { span: '10s' }, layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, items,
    channels: { slide: { target: 'items/lamp/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '10s', value: 0.5, interp: 'linear' } } } } };
}

export function puffedEffectsDoc(size, count, side) {
  const doc = effectsDoc(size);
  doc.items.spot = { id: 'spot', kind: 'mark.box@1', name: 'spot', order: 'a4', layer: 'main', params: { size: [0.01, 0.01, 0.01], paint: { fill: { role: 'lamp' } } }, at: { pos: [2.54, 2.77, 4.4] } };
  doc.items.sparks.params = { ...doc.items.sparks.params, count, emit: { anchor: 'spot', shape: 'point', rate: count * 20, span: 0.05 }, life: [100, 100],
    motion: { ballistic: { v0: [0, 0], gravity: [0, 0, 0], drag: 0 } }, size: side, opacity: 0.1, draw: 'puff', resolution: 'full' };
  delete doc.items.sparks.at;
  return doc;
}

export const effectsLook = () => ({ ...JSON.parse(readFileSync(EFFECTS_LOOK, 'utf8')), bloom: { intensity: 0.3, radius: 0.85 },
  ground_3d: { kind: 'grid', height: 0.001, spacing: 1, major_every: 5, width: 1, fade: 'auto', roles: { minor: 'grid-minor', major: 'grid-major', axis: 'grid-axis' } } });

export const unlayered = ({ layers, items, ...doc }) => ({ ...doc, items: Object.fromEntries(Object.entries(items).map(([id, { layer, ...item }]) => [id, item])) });

function timedFrames(run, dir, size, document) {
  const doc = join(dir, `effects-${size[0]}.json`);
  writeFileSync(doc, JSON.stringify(document));
  const look = effectsLook();
  const [answer] = run('deep-gpu', 'run', [JSON.stringify({ out: dir, calls: [{ call: 'view3d', doc, look, size, frames: 60, fps: 60, selection: ['lamp'], timings: true }] })]);
  const reply = answer.replies?.[0];
  if (!reply?.frames || reply.code) throw Error(`deep-gpu view3d answered ${JSON.stringify(answer).slice(0, 1500)}`);
  return reply.frames.slice(10);
}

export function effectTimes(run, dir, size, document = effectsDoc(size)) {
  const by = {};
  for (const f of timedFrames(run, dir, size, document)) for (const [name, ms] of Object.entries(f.passes_ms ?? {})) (by[name] ??= []).push(ms * 1e6);
  return Object.fromEntries(Object.entries(by).map(([k, v]) => [k, median(v)]));
}

export function frameGpuNs(run, dir, size, document) {
  const frames = timedFrames(run, dir, size, document).map((f) => (typeof f.gpu_ms === 'number' ? f.gpu_ms * 1e6 : NaN));
  if (!frames.every(Number.isFinite)) throw Error('deep-gpu view3d gave a frame without its GPU time');
  return median(frames);
}
