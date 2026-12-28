import { expect } from 'vitest';
import {
  LOOK, arr, isObject, num, obj, readNamed, runGpu, show, str, valueAt,
  type Frame, type JsonObject, type JsonValue, type Planted as Planted537,
} from '../537/helpers.ts';

export {
  REPO, TIMEOUT, assemble, binOf, encodeApng, encodeRgbaPng, failsNaming, finalOf, frameAt, framesOf, inconclusive, median, none,
  pngBytes, prebuild, putAsset, requireMetal, sha256, show, useTemp, writeJson, type JsonObject, type JsonValue, type Program,
} from '../537/helpers.ts';

export const CRITERION = {
  1: '#960.8a7feccc',
  2: '#960.91380b90',
  3: '#960.e5e5901e',
  4: '#960.d85790c1',
  5: '#960.31c47fa0',
} as const;
export const AC = {
  1: `AC1 ${CRITERION[1]}`,
  2: `AC2 ${CRITERION[2]}`,
  3: `AC3 ${CRITERION[3]}`,
  4: `AC4 ${CRITERION[4]}`,
  5: `AC5 ${CRITERION[5]}`,
} as const;

export type Planted = 'band_by_camera_distance' | 'bar_reads_previous_step';
export function runView(bin: string, out: string, calls: JsonObject[], what: string, planted?: Planted): JsonObject[] {
  return planted ? runGpu(bin, out, calls, what, planted as unknown as Planted537) : runGpu(bin, out, calls, what);
}

export const VIEW: [number, number] = [1920, 1080];
export const SWITCH_PX = 12;
export const ICON_PX = 16;
export const MARGIN = 0.1;

export const LOOK_960: JsonObject = {
  ...LOOK,
  id: 'look-960-plain',
  description: 'A #960 acceptance look.',
  palette: { ...(LOOK['palette'] as JsonObject), ember: '#d9483b', tide: '#3b7dd9', leaf: '#4cc76a' },
  roles: { ...(LOOK['roles'] as JsonObject), side_one: 'ember', side_two: 'tide', health: 'leaf' },
};

export interface ViewCall {
  doc: string; assets: Record<string, string>; size?: [number, number]; pixel_scale?: number; frames?: number; from?: number;
  evaluate?: string[]; clicks?: { frame: number; at: [number, number] }[]; selection?: string[]; capture?: number[];
  targets?: 'final'[]; timings?: boolean;
}
export const viewCall = (c: ViewCall): JsonObject => ({ call: 'view3d', look: LOOK_960, fps: 60, frames: 1, size: VIEW, ...(c as unknown as JsonObject) });

const rad = (d: number): number => (d * Math.PI) / 180;
const deg = (r: number): number => (r * 180) / Math.PI;
export const verticalOf = (fov: number, size: [number, number] = VIEW): number => 2 * deg(Math.atan((size[1] / size[0]) * Math.tan(rad(fov) / 2)));
export const fovForVertical = (v: number, size: [number, number] = VIEW): number => 2 * deg(Math.atan((size[0] / size[1]) * Math.tan(rad(v) / 2)));
export const focalPx = (fov: number, size: [number, number] = VIEW): number => Math.max(...size) / 2 / Math.tan(rad(fov) / 2);

export function topCentre(x: number, y: number, z: number, height: number, fov: number, size: [number, number] = VIEW): [number, number] {
  const f = focalPx(fov, size);
  return [size[0] / 2 + (x * f) / (height - y), size[1] / 2 + (z * f) / (height - y)];
}

export interface Band { slot: number; id: string; bands: string[]; px: number; centre: [number, number]; icon: { at: [number, number]; size: number } | null }
const pair = (v: JsonValue | undefined, what: string): [number, number] => {
  const a = arr(v, what);
  return [num(a[0], `${what}[0]`), num(a[1], `${what}[1]`)];
};
export function bandsOf(f: Frame, item: string, what: string): (Band | null)[] {
  const path = `items/${item}/bands`;
  return arr(valueAt(f, path, what), `${what}: frame ${f.frame}'s ${path}`).map((v, j) => {
    if (v === null) return null;
    const e = obj(v, `${what}: ${path}[${j}]`);
    const w = `${what}: ${path}[${j}]`;
    const icon = e['icon'] === null || e['icon'] === undefined ? null : obj(e['icon'], `${w}.icon`);
    return {
      slot: num(e['slot'], `${w}.slot`), id: str(e['id'], `${w}.id`), bands: arr(e['bands'], `${w}.bands`).map((b) => str(b, `${w}.bands[]`)),
      px: num(e['px'], `${w}.px`), centre: pair(e['centre'], `${w}.centre`),
      icon: icon ? { at: pair(icon['at'], `${w}.icon.at`), size: num(icon['size'], `${w}.icon.size`) } : null,
    };
  });
}
export interface Bar { slot: number; id: string; shown: boolean; rect: [number, number, number, number]; fillPx: number }
export function barsOf(f: Frame, item: string, what: string): (Bar | null)[] {
  const path = `items/${item}/bars`;
  return arr(valueAt(f, path, what), `${what}: frame ${f.frame}'s ${path}`).map((v, j) => {
    if (v === null) return null;
    const e = obj(v, `${what}: ${path}[${j}]`);
    const w = `${what}: ${path}[${j}]`;
    expect(typeof e['shown'], `${w}.shown is a bool: ${show(e)}`).toBe('boolean');
    const r = arr(e['rect'], `${w}.rect`).map((x, k) => num(x, `${w}.rect[${k}]`));
    expect(r.length, `${w}.rect is [x, y, w, h]`).toBe(4);
    return { slot: num(e['slot'], `${w}.slot`), id: str(e['id'], `${w}.id`), shown: e['shown'] as boolean, rect: r as [number, number, number, number], fillPx: num(e['fill_px'], `${w}.fill_px`) };
  });
}
export const clickPicks = (f: Frame): (string | null)[] => arr(f.raw['clicks'] ?? [], `frame ${f.frame}'s clicks`).map((c) => {
  const o = isObject(c) ? c : {};
  return o['pick'] === null || o['pick'] === undefined ? null : str(o['pick'], 'a click\'s pick');
});
export function pngSize(out: string, f: Frame, what: string): [number, number] {
  const file = readNamed(out, f.final, 'png', `${what}: frame ${f.frame}'s final target`);
  return [file.readUInt32BE(16), file.readUInt32BE(20)];
}
export const iconOnly = (b: Band): boolean => b.bands.length === 1 && b.bands[0] === 'icon' && b.icon !== null;
export const fullOnly = (b: Band): boolean => b.bands.length === 1 && b.bands[0] === 'full' && b.icon === null;
