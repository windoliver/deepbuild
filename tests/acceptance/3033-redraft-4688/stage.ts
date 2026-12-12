import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..');
export const SIZE: [number, number] = [1920, 1080];
export const FRAMES = 300;
export const FPS = 30;
export const WIND = 10;
export const SEA: JsonObject = { sea: { wind: WIND, direction: 90, spread: 30, seed: 3033 } };
export const FOUR: JsonObject = { wind: { speed: WIND, direction: 90 } };

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const shown = (v: unknown): string => JSON.stringify(v)?.slice(0, 1500) ?? String(v);

export function look(): JsonObject {
  const parsed = JSON.parse(readFileSync(join(HERE, 'look.json'), 'utf8')) as JsonValue;
  if (!isObject(parsed)) throw Error('look.json is not one object');
  return parsed;
}

export function plateDoc(name: string, waves: JsonObject): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 12, 440], target: [0, 12, -500], fov: 60, near: 0.1, far: 5000 } },
    sky: { kind: 'sky@1', params: { top: [0.15, 0.3, 0.75, 1], low: [0.6, 0.7, 0.85, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.1, 0.1, 0.1] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-35, 30, 0] } },
    water: { kind: 'material@1', params: { roughness: 0.05, water: { waves } } },
    bay: { kind: 'plate@1', params: { grid: [256, 256], size: [1000, 1000] }, at: { pos: [0, 0, 0] }, material: 'water' },
  };
  const named: JsonObject = {};
  let order = 0;
  for (const [id, item] of Object.entries(items)) named[id] = { ...item, id, name: id, order: `a${String(order++).padStart(3, '0')}`, layer: 'main' };
  return {
    format: 1, id: `redraft-3033-${name}`, profile: 'scene', title: 'Open water', size: SIZE, camera: 'cam', seed: 3033, transport: { span: '30s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: 'agent:bench', title: 'main', order: 'a0' } }, items: named,
  };
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
