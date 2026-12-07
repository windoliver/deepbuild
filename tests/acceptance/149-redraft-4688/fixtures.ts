import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, type JsonObject } from './helpers.ts';

export const HD = [1920, 1080] as const;
export const FAMILIES = ['light', 'paper', 'profiles', 'ink', 'wash', 'spatter', 'offset', 'hatch', 'targets', 'noise'] as const;
export type Family = (typeof FAMILIES)[number];

const PALETTE: JsonObject = { paper_cream: '#f4ecd8', vermilion: '#d9482b', moss: '#5f7f3b', ochre: '#c98f2b', wine: '#7a2d4a', umber: '#2a2320', sea: '#2f6f8f', stone: '#8b8f97' };
const ROLES: JsonObject = { paper: 'paper_cream', vermilion: 'vermilion', moss: 'moss', ochre: 'ochre', wine: 'wine', shade: 'umber', sea: 'sea', stone: 'stone' };

export const FLAT_GROUND: JsonObject = { kind: 'flat' };
export const PAPER_GROUND: JsonObject = {
  kind: 'paper',
  params: {
    role: 'paper', seed: 'document',
    tooth: { kind: 'cold_press', scale: 14, depth: 0.4, seed: 3 },
    age: { folds: 2, creases: 3, stains: { count: 10, size: 60, role: 'ochre' }, foxing: 0.2, plate_mark: { inset: 40, depth: 0.3 }, craquelure: { scale: 30, amount: 0.2 }, seed: 'document' },
    anchor: 'world', zoom: 'crossfade_octaves',
  },
};

interface Fields { lines?: JsonObject; fills?: JsonObject; ground?: JsonObject; light?: JsonObject; strokes?: JsonObject }

const FIELDS: Record<Family, Fields> = {
  light: { light: { dir: 135, elevation: 45, rim: [{ role: 'vermilion', width: 3.5, dir: 160, on: 'lit' }, { role: 'ochre', width: 3.5, dir: 20, on: 'lit' }], cast: { role: 'shade', length: 24, softness: 4 }, weight: 0.6 } },
  paper: { ground: PAPER_GROUND, lines: { line: { kind: 'exact', width: 3, pressure: 0.5 } }, fills: { fill: { kind: 'flat', pressure: 0.6 } } },
  profiles: { lines: { line: { kind: 'exact', width: 6, dry: 0.2, profile: { taper_in: 0.3, taper_out: 0.4, swell: 0.5, flick: 6, overshoot: 4, breaks: { every: 80, gap: 6 }, double: { offset: 2, opacity: 0.4 }, dry_tail: 0.3, seed: 5 } } } },
  ink: { fills: { fill: { kind: 'ink', coverage: 0.9, starve: { scale: 40, amount: 0.3 }, pinholes: 0.1, streaks: { angle: 30, density: 0.2 }, spread: 1, edge: 'ragged', seed: 11 } } },
  wash: { fills: { fill: { kind: 'wash', pool: 0.6, granulation: 0.4, blooms: { count: 3, size: 60 }, bleed: 3, wet_in_wet: true, oversize: 0.1, resist: { by: 'resist' }, seed: 12 } } },
  spatter: { fills: { fill: { kind: 'spatter', dot: [1, 4], density: 0.3, angle: 20, where: 'all', seed: 13 } } },
  offset: { fills: { fill: { kind: 'flat', offset: { dx: 6, dy: -4, oversize: 0.1, seed: 14 } } } },
  hatch: { fills: { fill: { kind: 'hatch', angle: 45, gap: 5, width: 1, follow: 'outline', by_tone: [{ below: 0.3, passes: 3, cross: true }, { below: 0.7, passes: 1 }], stipple: { dot: 1.5, density: 0.3 }, min_width: 0.5, seed: 15 } } },
  targets: { strokes: { on: 'crayon', density: 0.002, size: [8, 20], palette: { crayon: ['vermilion', 'ochre'] }, layers: 2, dry: 0.3 } },
  noise: {},
};

export function lookOf(family: Family, ground?: JsonObject): JsonObject {
  const look = JSON.parse(readFileSync(join(REPO, 'crates', 'deep-canvas-marks', 'looks', 'notebook_pencil.json'), 'utf8')) as JsonObject;
  const f = FIELDS[family];
  look['id'] = `budget-${family}-149`;
  look['description'] = `A drawing look for the ${family} family's budget fixture.`;
  look['palette'] = { ...(look['palette'] as JsonObject), ...PALETTE };
  look['roles'] = { ...(look['roles'] as JsonObject), ...ROLES };
  look['lines'] = { line: { kind: 'exact', width: 3 }, ...f.lines };
  look['fills'] = { fill: { kind: 'flat' }, ...f.fills };
  look['ground'] = ground ?? f.ground ?? FLAT_GROUND;
  if (f.light) look['light'] = f.light;
  if (f.strokes) look['strokes'] = f.strokes;
  return look;
}

const item = (id: string, kind: string, order: string, params: JsonObject, extra: JsonObject = {}): JsonObject => ({ id, kind, layer: 'main', name: id, order, params, ...extra });
const filled = (role: string): JsonObject => ({ fill: { fill: 'fill', role }, stroke: { line: 'line', role: 'ink' } });
const rect = (id: string, order: string, box: number[], role: string, extra: JsonObject = {}): JsonObject => item(id, 'rect@1', order, { box, paint: filled(role) }, extra);
const circle = (id: string, order: string, center: number[], r: number, role: string, extra: JsonObject = {}): JsonObject => item(id, 'circle@1', order, { center, r, paint: filled(role) }, extra);
const path = (id: string, order: string, d: string, role: string, extra: JsonObject = {}): JsonObject => item(id, 'path@1', order, { d, paint: filled(role) }, extra);
const line = (id: string, order: string, d: string, role: string): JsonObject => item(id, 'path@1', order, { d, paint: { stroke: { line: 'line', role } } });

const NOISE: JsonObject = { kind: 'fractal', scale: 240, octaves: 6, roughness: 0.5, cycle: 4, evolution: 0, stops: [{ at: 0, role: 'sea' }, { at: 0.6, role: 'stone' }, { at: 1, role: 'paper' }], anchor: 'world', seed: 7 };

const SUBJECTS2D: Record<Family, { title: string; items: JsonObject; collections?: JsonObject }> = {
  light: {
    title: 'A lantern and two jars on a shelf, lit from the upper left',
    items: { shelf: rect('shelf', 'b0', [260, 760, 1400, 60], 'wine'), jar1: circle('jar1', 'b1', [620, 640], 120, 'sea'), jar2: circle('jar2', 'b2', [1300, 660], 100, 'moss'), lantern: path('lantern', 'b3', 'M 900 760 L 1020 760 L 1000 480 L 920 480 Z', 'ochre') },
    collections: { lit: { members: ['jar1', 'jar2', 'lantern'] } },
  },
  paper: {
    title: 'A pressed fern on a sheet',
    items: { stem: line('stem', 'b0', 'M 960 980 C 940 720 1000 420 960 120', 'moss'), leaf1: path('leaf1', 'b1', 'M 958 700 C 800 640 700 600 600 520 C 760 560 860 600 958 660 Z', 'moss'), leaf2: path('leaf2', 'b2', 'M 962 560 C 1120 500 1220 460 1320 380 C 1160 420 1060 470 962 520 Z', 'moss'), leaf3: path('leaf3', 'b3', 'M 960 400 C 840 340 760 300 700 240 C 800 280 880 320 960 360 Z', 'moss') },
  },
  profiles: {
    title: 'A heron standing in reeds',
    items: { body: line('body', 'b0', 'M 820 520 C 900 440 1060 440 1120 520 C 1060 600 900 600 820 520', 'ink'), neck: line('neck', 'b1', 'M 1100 500 C 1180 380 1120 300 1180 220', 'ink'), leg: line('leg', 'b2', 'M 960 590 L 960 900', 'ink'), reed1: line('reed1', 'b3', 'M 400 1000 C 380 760 440 560 410 300', 'moss'), reed2: line('reed2', 'b4', 'M 1500 1000 C 1520 780 1470 600 1510 340', 'moss') },
  },
  ink: {
    title: 'A printed kite over a field',
    items: { field: rect('field', 'b0', [0, 760, 1920, 320], 'moss'), kite: path('kite', 'b1', 'M 960 160 L 1140 380 L 960 640 L 780 380 Z', 'vermilion'), tail: line('tail', 'b2', 'M 960 640 C 900 760 1040 820 980 960', 'ink') },
  },
  wash: {
    title: 'A harbour at dusk with two masts',
    items: { sky: rect('sky', 'b0', [0, 0, 1920, 620], 'ochre'), sea: rect('sea', 'b1', [0, 620, 1920, 460], 'sea'), hull: path('hull', 'b2', 'M 700 700 L 1220 700 L 1140 820 L 780 820 Z', 'wine'), mast1: rect('mast1', 'b3', [860, 300, 12, 400], 'shade'), mast2: rect('mast2', 'b4', [1060, 340, 12, 360], 'shade') },
    collections: { resist: { members: ['mast1', 'mast2'] } },
  },
  spatter: {
    title: 'A flock of starlings over a barn',
    items: { barn: path('barn', 'b0', 'M 600 980 L 600 620 L 960 420 L 1320 620 L 1320 980 Z', 'wine'), flock: circle('flock', 'b1', [1400, 260], 160, 'stone'), ground: rect('ground', 'b2', [0, 980, 1920, 100], 'moss') },
  },
  offset: {
    title: 'A bowl of fruit printed out of register',
    items: { bowl: path('bowl', 'b0', 'M 560 600 L 1360 600 C 1320 860 600 860 560 600 Z', 'sea'), apple: circle('apple', 'b1', [800, 520], 110, 'vermilion'), pear: circle('pear', 'b2', [1000, 500], 120, 'moss'), plum: circle('plum', 'b3', [1180, 530], 100, 'wine') },
  },
  hatch: {
    title: 'A stone bridge over a stream',
    items: { stream: rect('stream', 'b0', [0, 820, 1920, 260], 'sea'), bridge: path('bridge', 'b1', 'M 300 820 L 300 560 L 1620 560 L 1620 820 L 1300 820 C 1260 640 660 640 620 820 Z', 'stone'), parapet: rect('parapet', 'b2', [280, 520, 1360, 40], 'stone') },
  },
  targets: {
    title: 'A crayon sun over three hills',
    items: {
      medium: item('medium', 'group@1', 'b0', { passes: [{ op: 'press', params: {} }] }),
      sun: circle('sun', 'b1', [1400, 300], 160, 'ochre', { parent: 'medium' }),
      hill1: path('hill1', 'b2', 'M 0 1080 C 300 700 700 700 900 1080 Z', 'moss', { parent: 'medium' }),
      hill2: path('hill2', 'b3', 'M 600 1080 C 900 760 1300 760 1500 1080 Z', 'moss', { parent: 'medium' }),
      hill3: path('hill3', 'b4', 'M 1200 1080 C 1500 800 1800 800 1920 1080 Z', 'moss', { parent: 'medium' }),
    },
    collections: { crayon: { members: ['sun', 'hill1', 'hill2', 'hill3'] } },
  },
  noise: {
    title: 'A cloud bank over hills',
    items: { clouds: item('clouds', 'rect@1', 'b0', { box: [0, 0, 1920, 700], paint: { fill: { noise: NOISE } } }), hills: path('hills', 'b1', 'M 0 1080 L 0 760 C 500 600 1300 640 1920 740 L 1920 1080 Z', 'moss') },
  },
};

const TARGET_INPUT = (output: string, resolution: string, mips: boolean): JsonObject => ({ type: 'texture', from: { texture: { target: { collection: 'crayon', output, resolution, mips } } } });
export const TARGET_READS = [
  { input: 'col', output: 'color', resolution: 'full', mips: false },
  { input: 'cov', output: 'coverage', resolution: 'half', mips: false },
  { input: 'prs', output: 'pressure', resolution: 'half', mips: true },
  { input: 'hgt', output: 'height', resolution: 'full', mips: true },
] as const;

function pressPass(): JsonObject {
  const inputs: JsonObject = { src: { type: 'texture', from: { texture: { target: { op: 'core', output: 'color' } } } } };
  for (const r of TARGET_READS) inputs[r.input] = TARGET_INPUT(r.output, r.resolution, r.mips);
  return item('press', 'gpu.pass@1', 'z0', {
    origin: 'composed', about: 'Lays the crayon collection\'s own targets over its group, a budget fixture.', inputs,
    steps: {
      uv: { op: 'screen_uv@1' },
      c: { op: 'sample@1', args: { tex: 'src', uv: 'uv', lod: 0 } },
      t0: { op: 'sample@1', args: { tex: 'col', uv: 'uv', lod: 0 } },
      t1: { op: 'sample@1', args: { tex: 'cov', uv: 'uv', lod: 0 } },
      t2: { op: 'sample@1', args: { tex: 'prs', uv: 'uv', lod: 0 } },
      t3: { op: 'sample@1', args: { tex: 'hgt', uv: 'uv', lod: 0 } },
      s1: { op: 'add@1', args: { a: 't0', b: 't1' } },
      s2: { op: 'add@1', args: { a: 's1', b: 't2' } },
      s3: { op: 'add@1', args: { a: 's2', b: 't3' } },
      m: { op: 'mul@1', args: { a: 's3', b: [0.05, 0.05, 0.05, 0] } },
      out: { op: 'add@1', args: { a: 'c', b: 'm' } },
    },
    outputs: { color: 'out', blend: 'replace' }, resolution: 'full', cost: { ns_per_px: 1 }, fallback: 'look',
  });
}

const CAMERA2D: JsonObject = item('cam', 'camera@1', 'a0', { projection: 'orthographic', target: [960, 540, 0], view_width: 1920 });
const DOLLY2D: JsonObject = {
  dolly: { target: 'items/cam/params/target/0', type: 'f32', keys: { k0: { t: '0s', value: 960, interp: 'linear' }, k1: { t: '2s', value: 1060, interp: 'linear' } } },
};

export function doc2d(family: Family): JsonObject {
  const s = SUBJECTS2D[family];
  const items: JsonObject = { cam: CAMERA2D, ...s.items };
  if (family === 'targets') items['press'] = pressPass();
  const doc: JsonObject = {
    format: 1, id: `budget-${family}-2d-149`, profile: 'figure', title: s.title, description: `${s.title}: the ${family} family's 2D budget fixture.`,
    size: [...HD], seed: 149, camera: 'cam', transport: { span: '2s' }, requires: { modules: { effects: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a1' } }, channels: DOLLY2D, items,
  };
  if (s.collections) doc['collections'] = s.collections;
  return doc;
}

const at = (pos: number[]): JsonObject => ({ pos });
const solidPaint = (family: Family, role: string): JsonObject => (family === 'noise' ? { fill: { noise: NOISE } } : { fill: { fill: 'fill', role } });

const TITLES3D: Record<Family, string> = {
  light: 'Three jars on a table, lit from the upper left',
  paper: 'A box and a ball on a sheet of paper',
  profiles: 'A garden gate drawn in tapered lines',
  ink: 'Three printed blocks',
  wash: 'A buoy and a crate at the water\'s edge',
  spatter: 'A bale and a drum in a dusty yard',
  offset: 'Toy blocks printed out of register',
  hatch: 'A plinth, a column and a ball in hatching',
  targets: 'A crayon-coated block and ball',
  noise: 'A block wrapped in a cloud texture',
};

export function doc3d(family: Family): JsonObject {
  const members = ['block', 'ball', 'drum'];
  const items: JsonObject = {
    cam: item('cam', 'camera@1', 'a0', { projection: 'perspective', target: [0, 0.5, 0], position: [3.2, 2.2, 5.6], fov: 40, near: 0.1, far: 60 }),
    floor: item('floor', 'mark.box@1', 'b0', { size: [8, 0.1, 8], paint: solidPaint(family, 'stone') }, { at: at([0, -0.05, 0]) }),
    block: item('block', 'mark.box@1', 'b1', { size: [1, 1, 1], paint: solidPaint(family, 'vermilion') }, { at: at([-1.2, 0.5, 0]) }),
    ball: item('ball', 'mark.sphere@1', 'b2', { size: [1, 1, 1], paint: solidPaint(family, 'sea') }, { at: at([0.2, 0.5, 0.4]) }),
    drum: item('drum', 'mark.cylinder@1', 'b3', { size: [0.8, 1.4, 0.8], paint: solidPaint(family, 'ochre') }, { at: at([1.4, 0.7, -0.4]) }),
    rail: item('rail', 'mark.line@1', 'b4', { points: [[-2.5, 0.05, 1.5], [-1, 0.4, 1.8], [0.5, 0.2, 1.6], [2.5, 0.6, 1.2]], width: 4, paint: { stroke: { line: 'line', role: 'ink' } } }),
  };
  return {
    format: 1, id: `budget-${family}-3d-149`, profile: 'scene', title: TITLES3D[family], description: `${TITLES3D[family]}: the ${family} family's 3D budget fixture.`,
    size: [...HD], seed: 149, camera: 'cam', transport: { span: '2s' }, requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a1' } },
    channels: { orbit: { target: 'items/cam/params/position/0', type: 'f32', keys: { k0: { t: '0s', value: 3.2, interp: 'linear' }, k1: { t: '2s', value: 2.4, interp: 'linear' } } } },
    collections: { lit: { members }, resist: { members: ['drum'] }, crayon: { members } },
    items,
  };
}

export const film2d = (doc: JsonObject, look: JsonObject, frames: number): JsonObject => ({ call: 'film2d', doc, look, frames, fps: 30, from: 0 });
export const view3d = (doc: string, look: JsonObject, frames: number): JsonObject => ({ call: 'view3d', doc, look, size: [...HD], frames, fps: 30, from: 0, timings: true, capture: [] });
export function still2d(family: Family): JsonObject {
  const doc = doc2d(family);
  delete doc['camera'];
  delete doc['channels'];
  delete (doc['items'] as JsonObject)['cam'];
  return doc;
}

export const layersCall = (doc: JsonObject, look: JsonObject): JsonObject => ({ call: 'layers', doc, look, by: ['gpu_layer'], float: true, target_costs: true });

export function declaredBytes(resolution: string, mips: boolean): { width: number; height: number; bytes: number } {
  const [w, h]: [number, number] = resolution === 'half' ? [Math.ceil(HD[0] / 2), Math.ceil(HD[1] / 2)] : [HD[0], HD[1]];
  const levels = mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1;
  let texels = 0;
  for (let l = 0; l < levels; l++) texels += Math.max(1, w >> l) * Math.max(1, h >> l);
  return { width: w, height: h, bytes: texels * 8 };
}
