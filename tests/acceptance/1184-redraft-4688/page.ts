export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };
type V3 = [number, number, number];

export interface BookOptions {
  id: string;
  reading: 'none' | 'lens';
  lens?: { zoom: number; radius: number; card_size: number };
  pencilRolls?: boolean;
  span?: number;
  fps?: number;
}

export interface Block {
  id: string;
  text: string;
  centre: [number, number];
}

export const VIEW: [number, number] = [1920, 1080];
export const TILT_DEG = 35;
export const DISTANCE_M = 1.2;
export const FOV_DEG = 40;
export const PAGE_ITEM = 'page-text';
export const PAGE_M: [number, number] = [0.3, 0.21];
export const PX_PER_M = 2000;
export const PAGE_TEXELS: [number, number] = [PAGE_M[0] * PX_PER_M, PAGE_M[1] * PX_PER_M];
export const TEXT_SIZE = 24;
export const TEXT_ORIGIN: [number, number] = [24, 24];

const BOOK_SIZE: V3 = [0.34, 0.24, 0.03];
const BOOK_AT: V3 = [0, 0, BOOK_SIZE[2] / 2];
const PAGE_Z = BOOK_AT[2] + BOOK_SIZE[2] / 2;
const WINDOW_PROUD = 1e-4;

export const LINES = [
  'Why do ships float?',
  'Water pushes up on all it holds.',
  'Key words: buoyancy, weight',
  'Push up = weight of water moved',
  'Will a steel bowl float? Predict.',
  'Write your guess, then test it.',
];

const ROW_GUESS = 1.25 * TEXT_SIZE;
export const BLOCKS: Block[] = LINES.map((text, k): Block => ({
  id: `${PAGE_ITEM}#line:${k + 1}`,
  text,
  centre: [TEXT_ORIGIN[0] + 2.5 * TEXT_SIZE, TEXT_ORIGIN[1] + (k + 0.5) * ROW_GUESS],
}));

const rad = (d: number): number => (d * Math.PI) / 180;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};

export const CAMERA_TARGET: V3 = [0, 0, PAGE_Z];
export const CAMERA_AT: V3 = [0, -DISTANCE_M * Math.cos(rad(TILT_DEG)), PAGE_Z + DISTANCE_M * Math.sin(rad(TILT_DEG))];

export function frameOfTexel(texel: [number, number]): [number, number] {
  const world: V3 = [
    BOOK_AT[0] + (texel[0] / PAGE_TEXELS[0] - 0.5) * PAGE_M[0],
    BOOK_AT[1] + (0.5 - texel[1] / PAGE_TEXELS[1]) * PAGE_M[1],
    PAGE_Z + WINDOW_PROUD,
  ];
  const forward = unit(sub(CAMERA_TARGET, CAMERA_AT));
  const right = unit(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const d = sub(world, CAMERA_AT);
  const depth = dot(d, forward);
  const scale = Math.max(VIEW[0], VIEW[1]) / 2 / Math.tan(rad(FOV_DEG) / 2);
  return [VIEW[0] / 2 + (scale * dot(d, right)) / depth, VIEW[1] / 2 - (scale * dot(d, up)) / depth];
}

const lit = (color: [number, number, number]): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness: 0.7 } });
const keyed = (target: string, from: number, to: number, span: number): JsonObject => ({
  target, type: 'f32', keys: { k0: { t: '0s', value: from, interp: 'linear' }, k1: { t: `${span}s`, value: to, interp: 'linear' } },
});

export function bookDocument(options: BookOptions): JsonObject {
  const span = options.span ?? 12;
  const fps = options.fps ?? 30;
  const textParams: JsonObject = { text: LINES.join('\n'), font: 'body', size: TEXT_SIZE, paint: { fill: { role: 'ink' } }, reading: options.reading };
  if (options.reading === 'lens' && options.lens) textParams['lens'] = { ...options.lens };
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [...CAMERA_AT], target: [...CAMERA_TARGET], fov: FOV_DEG, near: 0.05, far: 50 } },
    sky: { kind: 'sky@1', params: { top: [0.55, 0.65, 0.8, 1], low: [0.8, 0.82, 0.85, 1], ambient_top: [0.5, 0.5, 0.5], ambient_low: [0.35, 0.35, 0.35] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 35, 0] } },
    wood: lit([0.45, 0.3, 0.18]),
    paper: lit([0.92, 0.9, 0.84]),
    graphite: lit([0.2, 0.2, 0.22]),
    desk: { kind: 'mark.box@1', params: { size: [1.2, 0.8, 0.02] }, at: { pos: [0, 0, -0.01] }, material: 'wood' },
    book: {
      kind: 'mark.box@1', params: { size: [...BOOK_SIZE] }, at: { pos: [...BOOK_AT] }, material: 'paper',
      anchors: { page: { pos: [0, 0, BOOK_SIZE[2] / 2], rot: [0, 0, 0] } },
    },
    pencil: { kind: 'mark.box@1', params: { size: [0.008, 0.17, 0.008] }, at: { pos: [-0.25, -0.22, 0.004], rot: [0, 0, 0] }, material: 'graphite' },
    page: {
      kind: 'inset@1',
      params: {
        face: 'book#page', size: [...PAGE_M], px_per_unit: PX_PER_M, overflow: 'mask',
        content: {
          sheet: { kind: 'rect@1', order: 'a0', params: { box: [0, 0, PAGE_TEXELS[0], PAGE_TEXELS[1]], paint: { fill: { role: 'ground' } } } },
          [PAGE_ITEM]: { kind: 'text@1', order: 'a1', params: textParams, at: { pos: [TEXT_ORIGIN[0], TEXT_ORIGIN[1], 0] } },
        },
      },
    },
  };
  const channels: JsonObject = options.pencilRolls
    ? { roll: keyed('items/pencil/at/pos/0', -0.25, 0.25, span), turn: keyed('items/pencil/at/rot/1', 0, 1440, span) }
    : {};
  return {
    format: 1, id: options.id, profile: 'scene', title: 'An open book on a desk',
    description: 'A page of six blocks on a book lying open at 35 degrees to the view, 1.2 m from the camera.',
    size: [...VIEW], camera: 'cam', seed: 1184,
    transport: { span: `${span}s`, frame_rate: [fps, 1] },
    requires: { modules: { scene3d: '^1', marks2d: '^1', effects: '^1' } },
    budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(3, '0')}`, layer: 'main', ...item }])),
    channels,
  };
}
