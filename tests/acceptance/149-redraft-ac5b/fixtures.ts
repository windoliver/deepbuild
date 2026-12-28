import { SIZE, clone, type JsonObject } from './helpers.ts';

export interface Family {
  name: string;
  look: (base: JsonObject, drawn: boolean) => JsonObject;
  doc2d: (drawn: boolean) => JsonObject;
  doc3d: (drawn: boolean) => JsonObject;
}

const SPAN = '2s';
const glide = (target: string, from: number, to: number): JsonObject =>
  ({ target, type: 'f32', keys: { k0: { t: '0s', value: from, interp: 'linear' }, k1: { t: SPAN, value: to, interp: 'linear' } } });

function withIds(items: Record<string, JsonObject>): JsonObject {
  const out: JsonObject = {};
  let order = 0;
  for (const [id, item] of Object.entries(items)) out[id] = { id, name: id, order: `b${String(order++).padStart(2, '0')}`, layer: 'main', ...item };
  return out;
}
function doc2(id: string, title: string, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  return {
    format: 1, id: `doc-149-ac5b-2d-${id}`, profile: 'figure', title, description: `${title}: a #149 seek-against-play fixture in 2D.`,
    size: [...SIZE], seed: 149, transport: { span: SPAN }, requires: { modules: { effects: '^1' } }, budget: { class: 'figure' },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a1' } }, ...extra, items: withIds(items),
  };
}
const ORBIT: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', target: [0, 0.5, 0], orbit: { azimuth: 10, elevation: 22, distance: 6 }, fov: 40, near: 0.1 } };
function doc3(id: string, title: string, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const channels = (extra['channels'] ?? {}) as JsonObject;
  return {
    format: 1, id: `doc-149-ac5b-3d-${id}`, profile: 'scene', title, description: `${title}: a #149 seek-against-play fixture in 3D.`,
    size: [...SIZE], seed: 149, camera: 'cam', transport: { span: SPAN }, requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'figure' },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, ...extra,
    channels: { orbit: glide('items/cam/params/orbit/azimuth', 10, 70), ...channels },
    items: withIds({ cam: ORBIT, ...items }),
  };
}
const rect = (box: number[], fill: JsonObject, more: JsonObject = {}): JsonObject => ({ kind: 'rect@1', params: { box, paint: { fill } }, ...more });
const circle = (center: number[], r: number, fill: JsonObject, more: JsonObject = {}): JsonObject => ({ kind: 'circle@1', params: { center, r, paint: { fill } }, ...more });
const path = (d: string, stroke: JsonObject, more: JsonObject = {}): JsonObject => ({ kind: 'path@1', params: { d, paint: { stroke } }, ...more });
const box3 = (size: number[], pos: number[], fill: JsonObject): JsonObject => ({ kind: 'mark.box@1', params: { size, paint: { fill } }, at: { pos } });
const sphere3 = (size: number[], pos: number[], fill: JsonObject): JsonObject => ({ kind: 'mark.sphere@1', params: { size, paint: { fill } }, at: { pos } });
const line3 = (points: number[][], stroke: JsonObject): JsonObject => ({ kind: 'mark.line@1', params: { points, paint: { stroke } } });

function lookWith(base: JsonObject, change: (look: JsonObject) => void): JsonObject {
  const look = clone(base);
  change(look);
  return look;
}
const lines = (look: JsonObject): JsonObject => look['lines'] as JsonObject;
const fills = (look: JsonObject): JsonObject => look['fills'] as JsonObject;

const light: Family = {
  name: 'light',
  look: (base, drawn) => lookWith(base, (l) => {
    if (!drawn) return;
    l['light'] = {
      dir: 135, elevation: 40,
      rim: [{ role: 'accent', width: 3, dir: 160 }, { role: 'rule', width: 2.5, dir: 20 }],
      cast: { role: 'muted', length: 18, softness: 3 }, weight: 1.2,
      relief: { from: 'mask', strength: 0.6 },
      back: { lamps: ['lantern'], transmission: { sails: 0.5 } },
    };
  }),
  doc2d: () => doc2('light', 'A lantern behind a paper boat', {
    sea: rect([0, 120, 320, 60], { role: 'muted' }),
    hull: { kind: 'path@1', params: { d: 'M 90 110 L 210 110 L 185 132 L 115 132 Z', paint: { fill: { role: 'ink' }, stroke: { line: 'line', role: 'ink' } } } },
    sail: circle([150, 80], 26, { role: 'accent' }),
    lantern: circle([40, 40], 9, { role: 'margin' }),
  }, {
    collections: { sails: { members: ['sail'] } },
    channels: { drift: glide('items/hull/at/pos/0', 0, 60), sail: glide('items/sail/at/pos/0', 0, 60), lamp: glide('items/lantern/at/pos/0', 0, 220) },
  }),
  doc3d: () => doc3('light', 'A lantern beside two crates', {
    floor: box3([4, 0.2, 4], [0, -0.1, 0], { role: 'muted' }),
    crate: box3([1, 1, 1], [-0.7, 0.5, 0], { role: 'accent' }),
    drum: sphere3([0.9, 0.9, 0.9], [0.8, 0.45, 0.3], { role: 'rule' }),
    lantern: sphere3([0.2, 0.2, 0.2], [0, 1.8, 1], { role: 'margin' }),
  }, { collections: { sails: { members: ['drum'] } } }),
};

const paper: Family = {
  name: 'paper',
  look: (base, drawn) => lookWith(base, (l) => {
    if (!drawn) return;
    const params = (l['ground'] as JsonObject)['params'] as JsonObject;
    params['tooth'] = { kind: 'cold_press', scale: 4, depth: 0.6, seed: 5 };
    params['age'] = {
      folds: 1, creases: 1, stains: { count: 3, size: 30, role: 'muted' }, foxing: 0.4, plate_mark: { inset: 12, depth: 0.5 },
      craquelure: { scale: 20, amount: 0.3 }, tarnish: { ramp: ['margin', 'rule'], width: 8 }, tape: [[12, 10, 44, 14]], seed: 'document',
    };
    params['anchor'] = 'world';
    params['zoom'] = 'crossfade_octaves';
    (lines(l)['line'] as JsonObject)['pressure'] = 0.5;
    (fills(l)['fill'] as JsonObject)['pressure'] = 0.6;
  }),
  doc2d: () => doc2('paper', 'A tide chart pinned to old paper', {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [160, 90, 0], view_width: 320 } },
    shoal: rect([60, 60, 120, 50], { role: 'accent', fill: 'fill' }),
    coast: path('M 20 140 C 90 100 200 160 300 120', { line: 'line', role: 'ink' }),
  }, {
    camera: 'cam',
    channels: { push: glide('items/cam/params/view_width', 320, 200), pan: glide('items/cam/params/target/0', 160, 190) },
  }),
  doc3d: () => doc3('paper', 'A tide marker on old paper', {
    plinth: box3([2.4, 0.3, 2.4], [0, 0.15, 0], { role: 'muted', fill: 'fill' }),
    marker: box3([0.4, 1.4, 0.4], [0.3, 1, 0], { role: 'accent', fill: 'fill' }),
  }),
};

const NECK = 'M 60 150 C 70 80 140 40 200 60 C 240 74 250 110 230 130';
const profiles: Family = {
  name: 'line profiles',
  look: (base, drawn) => lookWith(base, (l) => {
    lines(l)['neck'] = drawn
      ? {
        kind: 'exact', width: 6, opacity: 1, dry: 0.4, pressure: 0.7,
        profile: { taper_in: 0.3, taper_out: 0.4, swell: 0.5, flick: 8, overshoot: 4, breaks: { every: 40, gap: 5 }, double: { offset: 2, opacity: 0.5 }, dry_tail: 0.5, seed: 3 },
      }
      : { kind: 'exact', width: 6, opacity: 1 };
    if (drawn) l['strokes'] = { on: 'all', density: 0.004, size: [6, 14], palette: { accent: ['pink', 'pencil_blue'] }, layers: 2, dry: 0.4 };
  }),
  doc2d: () => doc2('profiles', 'A heron\'s neck in one ink line', {
    reeds: rect([0, 140, 320, 40], { role: 'accent' }),
    neck: path(NECK, { line: 'neck', role: 'ink' }),
  }, { channels: { wade: glide('items/neck/at/pos/0', 0, 50) } }),
  doc3d: () => doc3('profiles', 'A heron\'s neck drawn in the air', {
    reeds: box3([3, 0.2, 1], [0, 0.1, 0], { role: 'accent' }),
    neck: line3([[-1, 0.3, 0], [-0.6, 1.2, 0.1], [0.1, 1.6, 0], [0.7, 1.3, -0.1], [0.9, 0.9, 0]], { line: 'neck', role: 'ink' }),
  }),
};

const fillsFamily: Family = {
  name: 'drawn fills',
  look: (base, drawn) => lookWith(base, (l) => {
    const f = fills(l);
    f['plum_ink'] = drawn
      ? { kind: 'ink', coverage: 0.85, starve: { scale: 30, amount: 0.4 }, pinholes: 0.2, streaks: { angle: 20, density: 0.3 }, spread: 1.5, edge: 'ragged', offset: { dx: 3, dy: -2, oversize: 0.1, seed: 4 }, seed: 2 }
      : {};
    f['plum_wash'] = drawn
      ? { kind: 'wash', pool: 0.5, granulation: 0.4, blooms: { count: 2, size: 30 }, bleed: 3, wet_in_wet: true, oversize: 0.1, resist: { by: 'stems' }, seed: 6 }
      : {};
    f['plum_spatter'] = drawn ? { kind: 'spatter', dot: [1, 3], density: 0.3, angle: 30, where: 'all', seed: 8 } : {};
    f['bowl_hatch'] = drawn
      ? { kind: 'hatch', angle: 45, gap: 5, width: 1, follow: 'outline', by_tone: [{ below: 0.5, passes: 2, cross: true }], stipple: { dot: 1.5, density: 0.3 }, min_width: 0.5 }
      : {};
  }),
  doc2d: () => doc2('fills', 'Three plums in a bowl', {
    bowl: rect([60, 110, 200, 50], { role: 'muted', fill: 'bowl_hatch' }),
    inked: circle([110, 95], 22, { role: 'accent', fill: 'plum_ink' }),
    washed: circle([160, 90], 24, { role: 'accent', fill: 'plum_wash' }),
    spattered: circle([210, 95], 22, { role: 'accent', fill: 'plum_spatter' }),
    stem: path('M 160 66 L 166 50', { line: 'line', role: 'ink' }),
  }, {
    collections: { stems: { members: ['stem'] } },
    channels: { roll: glide('items/spattered/at/pos/0', 0, 40), sway: glide('items/inked/at/pos/0', 0, -30) },
  }),
  doc3d: () => doc3('fills', 'Three plums in a bowl', {
    bowl: box3([3, 0.4, 1.6], [0, 0.2, 0], { role: 'muted', fill: 'bowl_hatch' }),
    inked: sphere3([0.7, 0.7, 0.7], [-0.9, 0.75, 0], { role: 'accent', fill: 'plum_ink' }),
    washed: sphere3([0.8, 0.8, 0.8], [0, 0.8, 0], { role: 'accent', fill: 'plum_wash' }),
    spattered: sphere3([0.7, 0.7, 0.7], [0.9, 0.75, 0], { role: 'accent', fill: 'plum_spatter' }),
  }),
};

const FRAME_COLOR: JsonObject = { type: 'texture', from: { texture: { target: { op: 'core', output: 'color' } } } };
const RAYS_PRESSURE: JsonObject = { type: 'texture', from: { texture: { target: { collection: 'rays', output: 'pressure', resolution: 'full', mips: false } } } };
const pressureGlow = (more: JsonObject): JsonObject => ({
  kind: 'gpu.pass@1',
  params: {
    origin: 'composed', about: 'Warms the frame where the rays press hardest.', inputs: { src: FRAME_COLOR, pressure: RAYS_PRESSURE },
    steps: {
      uv: { op: 'screen_uv@1' }, c: { op: 'sample@1', args: { tex: 'src', uv: 'uv', lod: 0 } }, p: { op: 'sample@1', args: { tex: 'pressure', uv: 'uv', lod: 0 } },
      warm: { op: 'mul@1', args: { a: 'p', b: [0.5, 0.25, 0, 0] } }, out: { op: 'add@1', args: { a: 'c', b: 'warm' } },
    },
    outputs: { color: 'out', blend: 'replace' }, resolution: 'full', cost: { ns_per_px: 20 }, fallback: 'look', ...more,
  },
});
const targets: Family = {
  name: 'collection targets',
  look: (base) => lookWith(base, (l) => {
    lines(l)['ray'] = { kind: 'exact', width: 4, opacity: 1, pressure: 0.6 };
    fills(l)['pressed'] = { pressure: 0.6 };
  }),
  doc2d: (drawn) => {
    const items: Record<string, JsonObject> = {
      field: rect([0, 120, 320, 60], { role: 'accent' }),
      sky: { kind: 'group@1', params: drawn ? { passes: [{ op: 'glow', params: {} }] } : {} },
      sun: circle([160, 60], 20, { role: 'margin' }, { parent: 'sky' }),
      ray_a: path('M 130 60 L 80 30', { line: 'ray', role: 'ink' }, { parent: 'sky' }),
      ray_b: path('M 190 60 L 240 30', { line: 'ray', role: 'ink' }, { parent: 'sky' }),
    };
    if (drawn) items['glow'] = pressureGlow({});
    return doc2('targets', 'A crayon sun over a field', items, {
      collections: { rays: { members: ['sun', 'ray_a', 'ray_b'] } },
      channels: { rise: glide('items/sun/at/pos/0', -40, 40), left: glide('items/ray_a/at/pos/0', -40, 40), right: glide('items/ray_b/at/pos/0', -40, 40) },
    });
  },
  doc3d: (drawn) => {
    const items: Record<string, JsonObject> = {
      field: box3([4, 0.2, 4], [0, -0.1, 0], { role: 'accent' }),
      sun: sphere3([0.8, 0.8, 0.8], [0, 1.2, 0], { role: 'margin', fill: 'pressed' }),
      post: box3([0.3, 1, 0.3], [1, 0.5, 0.4], { role: 'rule' }),
    };
    if (drawn) items['glow'] = pressureGlow({ chain: 'effects', order: 'a0' });
    return doc3('targets', 'A crayon sun over a field', items, { collections: { rays: { members: ['sun', 'post'] } } });
  },
};

const noiseFill = (drawn: boolean, role: string): JsonObject => drawn
  ? { role, noise: { kind: 'turbulent', scale: 60, aspect: 1.2, octaves: 5, roughness: 0.55, contrast: 1.1, brightness: 0.05, offset: [10, 4], rotation: 15, evolution: 0, cycle: 4, stops: [{ at: 0, role: 'ground' }, { at: 0.5, role: 'accent' }, { at: 1, role: 'ink' }], anchor: 'world', seed: 9 } }
  : { role };
const noise: Family = {
  name: 'noise fill',
  look: (base) => clone(base),
  doc2d: (drawn) => doc2('noise', 'Smoke over a chimney', {
    smoke: rect([40, 20, 240, 110], noiseFill(drawn, 'accent')),
    chimney: rect([140, 120, 40, 60], { role: 'ink' }),
  }, {
    channels: {
      ...(drawn ? { swirl: glide('items/smoke/params/paint/fill/noise/evolution', 0, 720) } : {}),
      drift: glide('items/smoke/at/pos/0', 0, 30),
    },
  }),
  doc3d: (drawn) => doc3('noise', 'Smoke over a chimney', {
    smoke: box3([2.4, 1.2, 0.2], [0, 1.6, 0], noiseFill(drawn, 'accent')),
    chimney: box3([0.4, 1, 0.4], [0, 0.5, 0], { role: 'ink' }),
  }, { channels: drawn ? { swirl: glide('items/smoke/params/paint/fill/noise/evolution', 0, 720) } : {} }),
};

export const FAMILIES: readonly Family[] = [light, paper, profiles, fillsFamily, targets, noise];
