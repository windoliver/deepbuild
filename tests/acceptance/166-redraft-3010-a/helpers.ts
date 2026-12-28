import { DAY_SKY, STEEP_WAVES, material, plate, sun, waterMaterial, type Water } from '../166/helpers.ts';
import {
  camera, isObject, logicItem, moved, pathProgram, putPrograms, sceneDoc, view3d, writeJson,
  type Fixture, type JsonObject, type JsonValue, type Quadratic,
} from '../265/helpers.ts';

export { TIMEOUT, requireGpu, run, show, useBins, useDir, type JsonObject } from '../265/helpers.ts';

export const CRITERION = '#166.59c5001c';
export const SIZE: [number, number] = [320, 180];
export const FPS = 30;
export const AT_20_S = 600;
export const AT_3_S = 90;
export const WAKE_SPAN = 8;

export const TOW = { x: { a: -10, b: 0.012, c: 0 }, z: { a: 3, b: -0.008, c: 0.0000055 } } as const satisfies Record<string, Quadratic>;
export const TOW_STEPS = 1440;

export type BoatMover = 'logic' | 'channels' | 'drag';

const boatAt = { kind: 'mark.box@1', params: { size: [0.6, 0.35, 1.2] }, at: { pos: [-10, 0.1, 3] }, material: 'hull' };

const steerControl: JsonObject = {
  steer: {
    kind: 'drag_along', class: 'document', label: 'Steer the boat', role: 'slider', range: [0, 1], default: 0,
    handle: { item: 'boat', along: { polyline: [[-10, 0.1], [4, 0.1]] }, drag: 'along' },
  },
};

export function boatDoc(mover: BoatMover, wake = true): Fixture {
  const tow = pathProgram('tow', [TOW.x, TOW.z]);
  const water: Water = { waves: STEEP_WAVES, foam: { threshold: 0.6 }, wake: wake ? { item: 'boat', span: WAKE_SPAN } : 'none' };
  const items: Record<string, JsonObject> = {
    cam: camera([-2, 10, 14], [-2, 0, 0.5], 50), sky: DAY_SKY, sun: sun(3, [-35, 30, 0]),
    'lake-water': waterMaterial(water, { roughness: 0.05 }), hull: material({ base_color: [0.85, 0.2, 0.15, 1], roughness: 0.5 }),
    lake: plate([30, 20], [192, 128], [0, 0, 0], 'lake-water'),
    boat: boatAt,
  };
  if (mover === 'drag') return { programs: [], doc: sceneDoc('Boat', items, { transport: { span: '24s', frame_rate: [60, 1] }, controls: steerControl }) };
  items['tow'] = logicItem(tow, { x: 'hold', z: 'hold' });
  const axes = { 0: { array: 'x', path: TOW.x }, 2: { array: 'z', path: TOW.z } };
  return { programs: [tow], doc: sceneDoc('Boat', items, { transport: { span: '24s', frame_rate: [60, 1] }, ...moved(mover, 'boat', 'tow', axes, TOW_STEPS) }) };
}

export function boatView(dir: string, name: string, fixture: Fixture, from: number, frames: number): JsonObject {
  return view3d({ doc: writeJson(dir, `${name}.json`, fixture.doc), assets: putPrograms(dir, fixture.programs), size: SIZE, fps: FPS, from, frames });
}

export const seconds = (frame: number): number => frame / FPS;

export function pixelHashes(reply: JsonObject): Map<number, string> {
  const frames = Array.isArray(reply['frames']) ? reply['frames'] : [];
  return new Map(frames.filter(isObject).filter((f) => typeof f['pixel_hash'] === 'string').map((f) => [f['frame'] as number, f['pixel_hash'] as string]));
}

export const refused = (reply: JsonObject): boolean => reply['code'] !== undefined && reply['code'] !== null;

function strings(v: JsonValue | undefined): string[] {
  if (typeof v === 'string') return [v];
  if (Array.isArray(v)) return v.flatMap(strings);
  if (isObject(v)) return Object.values(v).flatMap(strings);
  return [];
}

export const namesItem = (reply: JsonObject, item: string): boolean =>
  strings(reply).some((s) => new RegExp(`(^|[/#\\s'\`"])${item}($|[/#\\s'\`".,:;])`).test(s));
