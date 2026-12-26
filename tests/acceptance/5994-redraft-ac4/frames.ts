import { decodePng } from '../419/helpers.ts';
import { SHOW_LOOK } from '../428/helpers.ts';
import { str } from '../284/helpers.ts';
import { arr, num, obj, type JsonObject, type JsonValue } from '../5994/helpers.ts';
import { FPS, FRAMES, SIZE, TRACKS } from './scene.ts';
import { JOINTS, type Shown } from './seen.ts';

const CAMERA = 'items/cam/params';
const CAR = 'items/car/at';
const joint = (name: string): string => `items/hero#${name}/world`;
const READ = [`${CAMERA}/position`, `${CAMERA}/target`, `${CAMERA}/fov`, `${CAR}/pos`, `${CAR}/rot`, ...JOINTS.map(joint)];

export const drawCall = (doc: string, files: { sha: string; path: string }[]): JsonObject => ({
  call: 'view3d', doc, look: SHOW_LOOK, size: SIZE, fps: FPS, from: 0, frames: FRAMES, capture: 'every', targets: ['final', 'ids'],
  assets: Object.fromEntries(files.map((f) => [f.sha, f.path])), evaluate: READ, tracks: TRACKS,
});

export function shownOf(f: JsonObject, png: (hash: JsonValue | undefined, what: string) => Buffer): Shown {
  const frame = num(f['frame'], 'a frame\'s number');
  const values = obj(f['values'], `frame ${frame}: values`);
  const numbers = (path: string, count: number): number[] => {
    const list = arr(values[path], `frame ${frame}: ${path}`).map((v, k) => num(v, `frame ${frame}: ${path}[${k}]`));
    if (list.length !== count) throw Error(`frame ${frame}: ${path} holds ${list.length} numbers, not ${count}`);
    return list;
  };
  const point = (path: string): [number, number, number] => numbers(path, 3) as [number, number, number];
  const ids = decodePng(png(f['ids'], `frame ${frame}'s object IDs`));
  const picks = new Map(Object.entries(obj(f['picks'], `frame ${frame}: picks`)).map(([pick, id]) => [Number(pick), str(id, `frame ${frame}: picks.${pick}`).split('#')[0]!]));
  const partAt = (x: number, y: number): string | null => {
    if (!(x >= 0 && y >= 0 && x < ids.width && y < ids.height)) return null;
    const o = (y * ids.width + x) * 4;
    return picks.get((ids.rgba[o]! + ids.rgba[o + 1]! * 256 + ids.rgba[o + 2]! * 65_536 + ids.rgba[o + 3]! * 16_777_216) >>> 0) ?? 'nothing';
  };
  return {
    frame, partAt, final: decodePng(png(f['final'], `frame ${frame}`)),
    camera: { position: point(`${CAMERA}/position`), target: point(`${CAMERA}/target`), fov: num(values[`${CAMERA}/fov`], `frame ${frame}: ${CAMERA}/fov`) },
    car: { pos: point(`${CAR}/pos`), rot: arr(values[`${CAR}/rot`], `frame ${frame}: ${CAR}/rot`).map((v) => num(v, `frame ${frame}: ${CAR}/rot`)) },
    joints: Object.fromEntries(JOINTS.map((j) => [j, numbers(joint(j), 16).slice(12, 15) as [number, number, number]])),
  };
}
