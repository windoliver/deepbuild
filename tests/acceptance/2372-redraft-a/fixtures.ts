import { join } from 'node:path';
import { REPO, encodeRgbaPng, type JsonObject } from '../2386/helpers.ts';

export const AC6 = 'AC6 #2372.844a7868';
export const ROWS_TOOL = join(REPO, 'packages', 'jobs', 'asset-tools', 'pixel', 'run-rows.mjs');

export const PALETTE = ['#1a1c2c', '#f4d6b0', '#3b5dc9', '#b13e53', '#5d275d'];
export const LEGEND: Record<string, number | 'none'> = { '.': 'none', k: 0, s: 1, b: 2, r: 3, p: 4 };
export const POSE: [number, number] = [16, 16];

const STRIDES: [number, number, number][] = [[6, 9, 4], [5, 10, 11], [6, 8, 4], [7, 9, 11]];
export const POSES = STRIDES.length;

function poseRows([left, right, arm]: [number, number, number]): string[] {
  const row = (paint: (x: number) => string): string => Array.from({ length: POSE[0] }, (_, x) => paint(x)).join('');
  const inside = (x: number, from: number, to: number): boolean => x >= from && x <= to;
  return Array.from({ length: POSE[1] }, (_, y) => row((x) => {
    if (y === 2) return inside(x, 6, 9) ? 'k' : '.';
    if (y >= 3 && y <= 5) return y === 4 && x === 8 ? 'k' : inside(x, 6, 9) ? 's' : '.';
    if (y >= 6 && y <= 9) return inside(x, 5, 10) ? 'b' : y === 8 && x === arm ? 's' : '.';
    if (y === 10) return inside(x, 5, 10) ? 'r' : '.';
    if (y >= 11 && y <= 13) return x === left || x === right ? 'p' : '.';
    if (y === 14) return x === left || x === right ? 'k' : '.';
    return '.';
  }));
}

const poses = STRIDES.map(poseRows);
export const WALK_STRIP: string[] = Array.from({ length: POSE[1] }, (_, y) => poses.map((p) => p[y]).join(''));
export const STRIP_CELL: [number, number] = [POSE[0] * POSES, POSE[1]];

function rgbaOf(ch: string): [number, number, number, number] {
  const ink = LEGEND[ch];
  if (ink === undefined || ink === 'none') return [0, 0, 0, 0];
  const hex = PALETTE[ink]!;
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).concat(255) as [number, number, number, number];
}

export const filePngOf = (rows: string[]): Buffer => encodeRgbaPng(rows[0]!.length, rows.length, (x, y) => rgbaOf(rows[y]![x]!));

export const PIECE_FRAMES = 60;
export const POSE_RATE = 10;
export const LOOP_FRAMES = (PIECE_FRAMES / POSE_RATE) * POSES;
const PAGE: [number, number] = [32, 32];
const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #2372 redraft a acceptance tests.' };
const zeroColumn = (dtype: 'i32' | 'u16'): JsonObject => ({ dtype, len: 1, data: Buffer.alloc(dtype === 'i32' ? 4 : 2).toString('base64') });

export function flipbookPiece(id: string, strip: string): JsonObject {
  const cam = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } };
  const walk = {
    id: 'walk', kind: 'marks@1', name: 'Walk', order: 'a1', at: { pos: [PAGE[0] / 2, PAGE[1] / 2, 0] },
    params: {
      mark: 'image', n: 1, atlas: { asset: strip, cell: POSE, margin: [0, 0], separation: [0, 0] }, grid: { shape: 'square', cell: POSE },
      columns: { cx: zeroColumn('i32'), cy: zeroColumn('i32'), tile: zeroColumn('u16'), frames: { const: POSES }, frame_rate: { const: POSE_RATE } },
    },
  };
  return {
    format: 1, id, profile: 'film', title: `#2372 ${id}`, description: `The #2372 redraft a acceptance piece ${id}: a four-pose walk played at ${POSE_RATE} poses a second.`, size: PAGE, seed: 2372, camera: 'cam',
    transport: { span: '1s', frame_rate: [60, 1] },
    items: { cam, walk },
    assets: { walk: { sha256: strip, license: LICENSE } },
  } as unknown as JsonObject;
}
