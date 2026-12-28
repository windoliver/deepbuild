import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { JsonObject, JsonValue } from './helpers.ts';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const FAMILIES = ['light', 'paper', 'line profiles', 'drawn fills', 'collection targets', 'noise fill'] as const;
export type Family = (typeof FAMILIES)[number];

export const FPS = 24;
export const PLAYED = 10;
export const SEEKS = [4, 7] as const;
export const STILL_FRAMES = 4;
export const SIZE: [number, number] = [192, 108];
const MOVE_SECONDS = '0.5s';

export function shippedLook(name: string): JsonObject {
  return JSON.parse(readFileSync(join(REPO, 'crates', 'deep-canvas-marks', 'looks', `${name}.json`), 'utf8')) as JsonObject;
}

const NAMED_FILLS = ['body', 'ink_f', 'wash_f', 'spat_f', 'hatch_f'] as const;

export function plainLook(): JsonObject {
  const look = shippedLook('clean');
  look['id'] = 'ac5c-plain';
  look['lines'] = { ...(look['lines'] as JsonObject), nib: { kind: 'exact', width: 3 } };
  const fills: JsonObject = { ...(look['fills'] as JsonObject) };
  for (const name of NAMED_FILLS) fills[name] = { kind: 'flat' };
  look['fills'] = fills;
  return look;
}

const TOOTHED_PAPER: JsonObject = { kind: 'paper', params: { role: 'ground', tooth: { kind: 'cold_press', scale: 4, depth: 0.6, seed: 3 } } };

const AGED_PAPER: JsonObject = {
  kind: 'paper',
  params: {
    role: 'ground',
    tooth: { kind: 'laid', scale: 5, depth: 0.7, seed: 11 },
    age: {
      folds: 2, creases: 1, stains: { count: 3, size: 24, role: 'muted' }, foxing: 0.4, plate_mark: { inset: 6, depth: 0.4 },
      craquelure: { scale: 12, amount: 0.3 }, tarnish: { ramp: ['raised', 'muted'], width: 6 }, tape: [[12, 6, 30, 8]], seed: 'document',
    },
    anchor: 'world',
    zoom: 'crossfade_octaves',
  },
};

export function supportLook(family: Family): JsonObject {
  const look = plainLook();
  if (family === 'light' || family === 'line profiles' || family === 'drawn fills') look['ground'] = TOOTHED_PAPER;
  return look;
}

export function familyLook(family: Family): JsonObject {
  const look = supportLook(family);
  look['id'] = `ac5c-${family.replace(' ', '-')}`;
  const lines = look['lines'] as JsonObject;
  const fills = look['fills'] as JsonObject;
  if (family === 'light') {
    look['light'] = {
      dir: 135, elevation: 45,
      rim: [{ role: 'session_readout', width: 3, toward: 'light' }, { role: 'session_line', width: 2, dir: 20, toward: 'light', on: 'puppets' }],
      cast: { role: 'muted', length: 10, softness: 3 },
      weight: 0.6,
      relief: { from: 'tooth', strength: 0.6 },
      back: { lamps: ['lamp'], transmission: { puppets: 0.5 } },
    };
  }
  if (family === 'paper') {
    look['ground'] = AGED_PAPER;
    lines['nib'] = { kind: 'exact', width: 3, pressure: 0.6 };
    fills['body'] = { kind: 'flat', pressure: 0.5 };
    fills['wash_f'] = { kind: 'flat', pressure: 0.3 };
  }
  if (family === 'line profiles') {
    lines['nib'] = {
      kind: 'exact', width: 4, dry: 0.3, pressure: 0.8,
      profile: { taper_in: 0.3, taper_out: 0.4, swell: 0.5, flick: 6, overshoot: 4, breaks: { every: 40, gap: 5 }, double: { offset: 2, opacity: 0.5 }, dry_tail: 0.4, seed: 5 },
    };
    look['strokes'] = { on: 'puppets', density: 0.01, size: [4, 10], palette: { muted: ['orchid', 'indigo'], ink: ['indigo'] }, layers: 2, dry: 0.4 };
  }
  if (family === 'drawn fills') {
    fills['ink_f'] = { kind: 'ink', coverage: 0.9, starve: { scale: 20, amount: 0.4 }, pinholes: 0.3, streaks: { angle: 30, density: 0.4 }, spread: 1, edge: 'ragged', offset: { dx: 2, dy: 1, oversize: 0.1, seed: 4 }, seed: 6 };
    fills['wash_f'] = { kind: 'wash', pool: 0.4, granulation: 0.5, blooms: { count: 2, size: 20 }, bleed: 3, wet_in_wet: true, oversize: 0.1, resist: { by: 'puppets' }, seed: 2 };
    fills['spat_f'] = { kind: 'spatter', dot: [1, 3], density: 0.3, angle: 20, where: 'all', seed: 8 };
    fills['hatch_f'] = {
      kind: 'hatch', angle: 45, gap: 4, width: 1, follow: 'outline',
      by_tone: [{ below: 0.5, passes: 2, cross: true }, { below: 1, passes: 1, cross: false }], stipple: { dot: 1, density: 0.3 }, min_width: 0.5, seed: 9,
    };
  }
  return look;
}

const WRITER = 'agent-ac5c';

function item(id: string, kind: string, order: string, params: JsonObject, extra: JsonObject = {}): JsonObject {
  return { id, kind, layer: 'main', name: id, order, params, ...extra };
}

function channel(target: string, from: number, to: number): JsonObject {
  return { target, type: 'f32', keys: { k0: { t: '0s', value: from, interp: 'linear' }, k1: { t: MOVE_SECONDS, value: to, interp: 'linear' } } };
}

const NOISE: JsonObject = {
  kind: 'fractal', scale: 40, aspect: 1, octaves: 4, roughness: 0.5, contrast: 1, brightness: 0, offset: [0, 0], rotation: 0, evolution: 0, cycle: 4,
  stops: [{ at: 0, role: 'raised' }, { at: 0.5, role: 'session_line' }, { at: 1, role: 'muted' }], anchor: 'world', seed: 9,
};

function cloudPaint(family: Family, drawn: boolean): JsonObject {
  return family === 'noise fill' && drawn ? { fill: { noise: NOISE } } : { fill: { role: 'raised' } };
}

function pressurePass(id: string, chain: JsonObject): JsonObject {
  return item(id, 'gpu.pass@1', 'z0', {
    origin: 'composed', about: 'Tints the frame by the puppets collection\'s pressure target.',
    inputs: {
      src: { type: 'texture', from: { texture: { target: { op: 'core', output: 'color' } } } },
      pr: { type: 'texture', from: { texture: { target: { collection: 'puppets', output: 'pressure' } } } },
    },
    steps: {
      uv: { op: 'screen_uv@1' },
      c: { op: 'sample@1', args: { tex: 'src', uv: 'uv', lod: 0 } },
      p: { op: 'sample@1', args: { tex: 'pr', uv: 'uv', lod: 0 } },
      k: { op: 'mul@1', args: { a: 'p', b: [0.3, -0.2, 0.3, 0] } },
      out: { op: 'add@1', args: { a: 'c', b: 'k' } },
    },
    outputs: { color: 'out', blend: 'replace' },
    resolution: 'full', cost: { ns_per_px: 1 }, fallback: 'look', ...chain,
  });
}

function base(id: string, profile: string, items: JsonObject, extra: JsonObject): JsonObject {
  return {
    format: 1, id, profile, title: id, description: `${id}: a #149 criterion 5 fixture.`, size: [...SIZE], seed: 149,
    transport: { span: '2s' }, layers: { main: { writer: WRITER, title: 'Main', order: 'a1' } },
    collections: { puppets: { members: ['puppet', 'disc'] } }, ...extra, items,
  };
}

export function doc2d(family: Family, moving: boolean, drawn = true): JsonObject {
  const targets = family === 'collection targets';
  const items: JsonObject = {
    cam: item('cam', 'camera@1', 'a0', { projection: 'orthographic', target: [96, 54, 0], view_width: 192 }),
    cloud: item('cloud', 'rect@1', 'a1', { box: [4, 4, 60, 34], paint: cloudPaint(family, drawn) }),
    washed: item('washed', 'rect@1', 'a2', { box: [10, 50, 50, 30], paint: { fill: { fill: 'wash_f', role: 'session_readout' } } }),
    medium: item('medium', 'group@1', 'a3', { passes: targets && drawn ? [{ op: 'readp', params: {} }] : [], isolate: true }),
    puppet: item('puppet', 'rect@1', 'a4', { box: [70, 30, 40, 44], paint: { fill: { fill: 'body', role: 'muted' }, stroke: { line: 'nib', role: 'ink' } } }, { parent: 'medium' }),
    disc: item('disc', 'circle@1', 'a5', { center: [150, 30], r: 18, paint: { fill: { fill: 'hatch_f', role: 'ink' }, stroke: { line: 'nib', role: 'ink' } } }),
    inked: item('inked', 'rect@1', 'a6', { box: [118, 60, 30, 24], paint: { fill: { fill: 'ink_f', role: 'session_line' } } }),
    spat: item('spat', 'rect@1', 'a7', { box: [154, 60, 30, 24], paint: { fill: { fill: 'spat_f', role: 'ink' } } }),
    line: item('line', 'path@1', 'a8', { d: 'M 8 100 C 60 86 130 106 186 92', paint: { stroke: { line: 'nib', role: 'ink' } } }),
    lamp: item('lamp', 'rect@1', 'a9', { box: [172, 4, 10, 10], paint: { fill: { role: 'session_readout' } } }),
  };
  if (targets && drawn) items['readp'] = pressurePass('readp', {});
  const channels: JsonObject = {};
  if (moving) {
    channels['pan'] = channel('items/cam/params/target/0', 96, 116);
    channels['zoom'] = channel('items/cam/params/view_width', 192, 150);
    channels['walk'] = channel('items/puppet/at/pos/0', 0, 16);
    channels['lamp'] = channel('items/lamp/at/pos/0', 0, -30);
    if (family === 'noise fill') channels['evolve'] = channel('items/cloud/params/paint/fill/noise/evolution', 0, 180);
  }
  return base(`ac5c-2d-${family.replace(' ', '-')}-${moving ? 'moving' : 'still'}`, 'figure', items, {
    camera: 'cam', requires: { modules: { effects: '^1' } }, budget: { class: 'figure' }, ...(moving ? { channels } : {}),
  });
}

export function doc3d(family: Family, moving: boolean, drawn = true): JsonObject {
  const targets = family === 'collection targets';
  const solid = (id: string, kind: string, order: string, size: JsonValue, pos: JsonValue, paint: JsonObject): JsonObject =>
    item(id, kind, order, { size, paint }, { at: { pos } });
  const items: JsonObject = {
    cam: item('cam', 'camera@1', 'a0', { projection: 'perspective', target: [0, 0, 0], orbit: { azimuth: 20, elevation: 25, distance: 8 }, fov: 40, near: 0.1 }),
    floor: solid('floor', 'mark.box@1', 'a1', [8, 0.1, 6], [0, -2.1, 0], { fill: { role: 'divider' } }),
    cloud: solid('cloud', 'mark.box@1', 'a2', [2, 1.2, 0.1], [-2, 1.3, -1], cloudPaint(family, drawn)),
    washed: solid('washed', 'mark.box@1', 'a3', [1, 0.6, 1], [-2, -1, 0.5], { fill: { fill: 'wash_f', role: 'session_readout' } }),
    puppet: solid('puppet', 'mark.box@1', 'a4', [1.2, 1.2, 1.2], [-0.6, 0, 0], { fill: { fill: 'body', role: 'muted' } }),
    disc: solid('disc', 'mark.sphere@1', 'a5', [1.2, 1.2, 1.2], [1.4, 0.4, 0], { fill: { fill: 'hatch_f', role: 'ink' } }),
    inked: solid('inked', 'mark.box@1', 'a6', [0.8, 0.8, 0.8], [1.8, -1, 0.5], { fill: { fill: 'ink_f', role: 'session_line' } }),
    spat: solid('spat', 'mark.box@1', 'a7', [0.8, 0.8, 0.8], [0.3, -1.2, 1], { fill: { fill: 'spat_f', role: 'ink' } }),
    line: item('line', 'mark.line@1', 'a8', { points: [[-3, -1.8, 0], [0, -1.4, 0.6], [3, -1.8, 0]], paint: { stroke: { line: 'nib', role: 'ink' } } }),
    lamp: solid('lamp', 'mark.box@1', 'a9', [0.2, 0.2, 0.2], [2.5, 1.6, 0], { fill: { role: 'session_readout' } }),
  };
  if (targets && drawn) items['readp'] = pressurePass('readp', { chain: 'effects', order: 'a0' });
  const channels: JsonObject = {};
  if (moving) {
    channels['orbit'] = channel('items/cam/params/orbit/azimuth', 20, 50);
    channels['walk'] = channel('items/puppet/at/pos/0', -0.6, 0);
    channels['lamp'] = channel('items/lamp/at/pos/0', 2.5, 1.5);
    if (family === 'noise fill') channels['evolve'] = channel('items/cloud/params/paint/fill/noise/evolution', 0, 180);
  }
  return base(`ac5c-3d-${family.replace(' ', '-')}-${moving ? 'moving' : 'still'}`, 'scene', items, {
    camera: 'cam', requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' }, ...(moving ? { channels } : {}),
  });
}
