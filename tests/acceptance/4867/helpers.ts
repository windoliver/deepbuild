import { expect } from 'vitest';
import { arr, isObject, runGpu, show, type JsonObject, type JsonValue, type Startup, type V3 } from '../449/helpers.ts';
import { look3, pixel, type Image, type Rgb } from '../382/helpers.ts';

export { TIMEOUT, failsNaming, none, requireGpu, useBins, useDir, writeJson } from '../449/helpers.ts';
export { readPng, type Image } from '../382/helpers.ts';
export { frameAt, framesOf } from '../462/helpers.ts';

export const AC1 = '#4867.61dcc013';
export const AC2 = '#4867.cebc6575';

export type Planted = 'ink_ignores_depth' | 'ink_ignores_normal' | 'ink_ignores_ids' | 'ink_reads_previous_frame' | 'ink_over_regions';
export function run(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  return runGpu(bin, out, calls, (planted ? { planted } : {}) as unknown as Startup);
}

const SIZE: [number, number] = [320, 200];
const VIEW = { width: 8, target: [0, 1.25, 0] as V3 };
const PX = SIZE[0] / VIEW.width;
const screenX = (x: number): number => SIZE[0] / 2 + (x - VIEW.target[0]) * PX;
const screenY = (y: number): number => SIZE[1] / 2 - (y - VIEW.target[1]) * PX;
const TOP = Math.ceil(screenY(2));
const BOTTOM = Math.floor(screenY(0));

const BODY: Rgb = [232, 206, 160];
const INK: Rgb = [40, 90, 230];
const isInk = (c: Rgb): boolean => c.every((v, k) => Math.abs(v - INK[k]!) <= 24);

export type Seam = 'fold' | 'id' | 'depth';
interface Panel { name: Seam | 'flat'; x: [number, number]; seam: number | null }
export const PANELS: readonly Panel[] = [
  { name: 'fold', x: [-3.8, -2.2], seam: -3.0 },
  { name: 'id', x: [-1.8, -0.2], seam: -1.0 },
  { name: 'depth', x: [0.2, 1.8], seam: 1.0 },
  { name: 'flat', x: [2.2, 3.8], seam: null },
];

const RIDGE = 0.8 * Math.tan((25 * Math.PI) / 180);
const slab = (outline: [number, number][], thickness = 2, extra: JsonObject = {}): JsonObject =>
  ({ kind: 'slab@1', params: { outline, thickness, shade: 'flat', paint: { fill: { role: 'body' } } }, ...extra });
const rect = (x0: number, x1: number, z0: number, z1: number): [number, number][] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

export const FPS = 15;
export function sceneDoc(opts: { mover?: boolean; region?: boolean } = {}): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', target: VIEW.target, orbit: { azimuth: 0, elevation: 0, distance: 10 }, view_width: VIEW.width, near: 0.1 } },
    sun: { kind: 'light.sun@1', params: { illuminance: Math.PI, shadow: false, angle: 0.53 }, at: { rot: [0, 0, 0] } },
    fold: slab([[-3.8, -0.4], [-2.2, -0.4], [-2.2, 0], [-3.0, RIDGE], [-3.8, 0]]),
    'left-panel': slab(rect(-1.8, -1.0, -0.4, 0.4)),
    'right-panel': slab(rect(-1.0, -0.2, -0.4, 0.4)),
    step: slab([[0.2, -0.4], [1.8, -0.4], [1.8, 0.2], [1.0, 0.2], [1.0, 0.6], [0.2, 0.6]]),
    patch: slab(rect(2.2, 3.8, -0.4, 0.4)),
  };
  const extra: JsonObject = { transport: { span: '2s' } };
  if (opts.mover) {
    items['mover'] = slab(rect(-0.3, 0.3, -0.2, 0.2), 0.5, { at: { pos: [-3.4, 2.6, 0] } });
    extra['channels'] = { slide: { target: 'items/mover/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: -3.4, interp: 'linear' }, k1: { t: '2s', value: 3.4, interp: 'linear' } } } };
  }
  if (opts.region) {
    items['zone'] = { kind: 'mark.box@1', params: { size: [4.5, 6, 6], paint: { fill: { role: 'body' } } }, at: { pos: [-2.25, 1.25, 0] }, visible: false };
    extra['shots'] = { one: { start: '0s', end: '2s', camera: 'cam', move: 'hold', look: 'inked', regions: [{ mask: 'zone', look: 'physical', edge: 'straight', width: 4, seed: 1 }] } };
  }
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([id, item], i) => { withIds[id] = { id, name: id, order: `a${String(i).padStart(3, '0')}`, layer: 'main', ...item }; });
  return {
    format: 1, id: `doc-4867-${opts.region ? 'region' : 'seams'}`, profile: 'scene', title: 'Three seams and a flat patch', description: 'A #4867 acceptance fixture.',
    size: SIZE, seed: 4867, camera: 'cam', requires: { modules: { scene3d: '^1', effects: '^1' } },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, ...extra, items: withIds,
  };
}

export function inkLook(id: string, edges: JsonObject | null): JsonObject {
  const look = look3(`${id}-4867`, { body: BODY, ink: INK });
  return edges ? { ...look, edges } : look;
}
export const view3d = (c: { doc: string; look: JsonObject; looks?: Record<string, JsonObject>; from: number; frames: number; capture: number[] }): JsonObject =>
  ({ call: 'view3d', size: SIZE, fps: FPS, targets: ['final'], ...(c as unknown as JsonObject) });

const span = (a: number, b: number): number[] => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);
const ROWS = span(TOP + 16, BOTTOM - 16).filter((y) => (y - TOP) % 4 === 0);

function inkPixels(image: Image, x0: number, x1: number, y0: number, y1: number, skip: (x: number) => boolean = () => false): string[] {
  return span(y0, y1).flatMap((y) => span(x0, x1).filter((x) => !skip(x) && isInk(pixel(image, x, y))).map((x) => `(${x}, ${y})`));
}

export function seamProblems(image: Image, panels: readonly Panel[] = PANELS): string[] {
  const out: string[] = [];
  for (const p of panels) {
    const cx = p.seam === null ? null : Math.floor(screenX(p.seam));
    if (cx !== null) {
      const bare = ROWS.filter((y) => !span(cx - 3, cx + 3).some((x) => isInk(pixel(image, x, y))));
      if (bare.length) out.push(`${p.name} seam: no ink within 3 px of column ${cx} on ${bare.length} of ${ROWS.length} sampled rows (${bare.join(', ')})`);
    }
    const stray = inkPixels(image, Math.ceil(screenX(p.x[0])) + 4, Math.floor(screenX(p.x[1])) - 4, TOP + 4, BOTTOM - 4, (x) => cx !== null && Math.abs(x - cx) <= 5);
    if (stray.length) out.push(`${p.name} panel away from its seam: ink on ${stray.length} pixels, a flat face drawing a line: ${stray.slice(0, 6).join(', ')}`);
  }
  return out;
}

export function onlySeamGone(problems: readonly string[], seam: Seam, what: string): void {
  expect(problems.some((p) => p.startsWith(`${seam} seam:`)), `${what}: the ${seam} seam disappears; the problems were:\n  ${problems.join('\n  ')}`).toBe(true);
  expect(problems.filter((p) => !p.startsWith(`${seam} seam:`)), `${what}: every other seam still draws and no flat face draws a line`).toEqual([]);
}

export function maskedInk(image: Image, masked: readonly Seam[]): string[] {
  return PANELS.filter((p) => (masked as readonly string[]).includes(p.name)).flatMap((p) => {
    const ink = inkPixels(image, Math.floor(screenX(p.x[0])) - 2, Math.ceil(screenX(p.x[1])) + 2, TOP - 2, BOTTOM + 2);
    return ink.length ? [`${p.name} panel, masked into the look without edges: ink on ${ink.length} pixels: ${ink.slice(0, 6).join(', ')}`] : [];
  });
}

export function inkPassReads(reply: JsonObject): string[] {
  const pass = arr(reply['passes'], 'the reply\'s passes').find((p: JsonValue) => isObject(p) && p['operator'] === 'ink.edges@1');
  if (!isObject(pass)) return [`no pass runs ink.edges@1: ${show(reply['passes'])}`];
  const reads = Array.isArray(pass['reads']) ? pass['reads'] : [];
  const missing = [['depth'], ['normal'], ['ids', 'object_id']].filter((names) => !names.some((n) => reads.includes(n)));
  return missing.length ? [`ink.edges@1 reads ${show(reads)}, missing ${missing.map((n) => n.join(' or ')).join(', ')}`] : [];
}
