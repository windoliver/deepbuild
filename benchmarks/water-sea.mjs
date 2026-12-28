// #3033's budget, the `water-sea` mode of benchmarks/canvas.mjs (task `canvas-water-sea`): what a sea adds over the
// same plate with `waves: wind`. A release deep-gpu draws a 1 km × 1 km plate of 256 × 256 cells seen by a level
// camera 12 m up and 60 m in from its near edge, so the water fills the lower half of a 1080p frame, once as a sea from
// a 10 m/s wind and once with that wind's four waves, 300 frames a side at 30 fps; a run's reading is the difference of
// the sides' median `gpu_ms`. One warm-up run and five, each a fresh process. The stage is
// tests/acceptance/3033/budgets.test.ts's.
import { filmic, FLARE_SIZE, gpuMedian, look465, ordered, timeStages, view } from './stages.mjs';

function stage(name, waves) {
  const items = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 12, 440], target: [0, 12, -500], fov: 60, near: 0.1, far: 5000 } },
    sky: { kind: 'sky@1', params: { top: [0.15, 0.3, 0.75, 1], low: [0.6, 0.7, 0.85, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.1, 0.1, 0.1] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-35, 30, 0] } },
    'sea-water': { kind: 'material@1', params: { roughness: 0.05, water: { waves } } },
    sea: { kind: 'plate@1', params: { grid: [256, 256], size: [1000, 1000] }, at: { pos: [0, 0, 0] }, material: 'sea-water' },
  };
  return { format: 1, id: `half-frame-${name}`, profile: 'scene', title: 'Sea', size: FLARE_SIZE, camera: 'cam', seed: 3033, transport: { span: '30s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: 'agent:bench', title: 'main', order: 'a0' } }, items: ordered(items) };
}

export function waterSea({ root, ...bench }) {
  const look = filmic(look465(root), 'filmic-3033');
  const stages = {
    sea: stage('sea', { sea: { wind: 10, direction: 90, spread: 30, seed: 3033 } }),
    'four-waves': stage('four-waves', { wind: { speed: 10, direction: 90 } }),
  };
  timeStages('canvas-water-sea', bench, stages, (draw, docs) => {
    const [sea, four] = draw(Object.values(docs).map((doc) => view(doc, look))).map(gpuMedian);
    return { sea_gpu_ms: Math.max(0, sea - four), four_waves_gpu_ms: four };
  });
}
