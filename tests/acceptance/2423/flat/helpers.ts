import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { TOOL, outputOf } from '../../125/jobs/helpers.ts';
import { hexOf } from '../../195/sprites/helpers.ts';
import {
  REPO, deliver, drawingWorld, evidencePngs, job, passesPixelGrid, pixelHash, png, sha256, shaOf, show, statusOf, stored, unpng,
  type Image, type Json, type Outcome, type World,
} from '../../2373/pixel/helpers.ts';
import { CLEAR, PALETTE, indexAt, type Design } from './fixtures.ts';

export { REPO, evidencePngs, passesPixelGrid, pixelHash, png, sha256, shaOf, show, statusOf, stored, unpng };
export type { Image, Json, Outcome, World };

export const TIMEOUT = 3_600_000;
export const AC = {
  1: 'AC1 #2423.7103f1a4', 2: 'AC2 #2423.09eaf8ee', 3: 'AC3 #2423.1a4ab4b8', 4: 'AC4 #2423.5eb352c2', 5: 'AC5 #2423.4702bb84', 7: 'AC7 #2423.1cadbf17',
} as const;
export const PLANTS = {
  mean: 'reduce_cell_mean', center: 'reduce_cell_center', everyLone: 'lone_changes_every_one', corners: 'outline_across_corners',
  gridKeptFlat: 'grid_refusal_kept_as_flat', noFloor: 'reduce_without_floor',
} as const;

export interface Pixel { cell: number; palette: string[]; from?: 'grid' | 'flat'; coverage?: number; outline?: number }
export const drawingArgs = (prompt: string, size: [number, number], pixel: Pixel): Json => ({
  op: 'run', kind: 'drawing', tool: TOOL, params: JSON.stringify({ prompt, frames: 1, size, pixel }), inputs: [],
});
export const flat = (cell: number, more: Partial<Pixel> = {}): Pixel => ({ cell, palette: PALETTE, from: 'flat', ...more });

export interface Ran { w: World; r: Outcome }
export async function drawn(source: Image, prompt: string, size: [number, number], pixel: Pixel, plant?: string): Promise<Ran> {
  const w = await drawingWorld(plant);
  deliver(w, { [prompt]: png(source) });
  return { w, r: await job(w, drawingArgs(prompt, size, pixel)) };
}

export function storedFrame(w: World, r: Outcome, what: string): { frame: Image | null; failures: string[] } {
  if (statusOf(r) !== 'done') return { frame: null, failures: [`${what} isn't done: ${r.text.slice(0, 1500)}`] };
  const bytes = stored(w, shaOf(r, 'frame.0'));
  if (!bytes) return { frame: null, failures: [`${what}'s frame.0 isn't in the evidence store: ${show(r.value['outputs'], 600)}`] };
  const frame = unpng(bytes);
  console.log(`${what}: frame.0 file ${shaOf(r, 'frame.0')}, pixels ${pixelHash(frame)}, ${process.arch}-${process.platform}`);
  return { frame, failures: [] };
}

const rgbaAt = (img: Image, x: number, y: number): Uint8Array => img.rgba.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4);
const shown = (p: Uint8Array): string => (p[3] === 0 ? 'transparent' : `${hexOf(p[0]!, p[1]!, p[2]!)} alpha ${p[3]}`);
export const holds = (img: Image, x: number, y: number, index: number): boolean => {
  const p = rgbaAt(img, x, y);
  return index === CLEAR ? p[3] === 0 : p[3] === 255 && hexOf(p[0]!, p[1]!, p[2]!) === PALETTE[index];
};
export const colorAt = (img: Image, x: number, y: number): string => shown(rgbaAt(img, x, y));
export const named = (d: Design, x: number, y: number): string => (indexAt(d, x, y) === CLEAR ? 'transparent' : `${PALETTE[indexAt(d, x, y)]} (index ${indexAt(d, x, y)})`);

export function firstOff(frame: Image, want: Design, what: string): string[] {
  if (frame.width !== want.width || frame.height !== want.height) return [`${what} is ${frame.width} × ${frame.height}, not the asked ${want.width} × ${want.height}`];
  for (let y = 0; y < want.height; y++) for (let x = 0; x < want.width; x++) {
    if (!holds(frame, x, y, indexAt(want, x, y))) return [`${what} differs from the expected frame first at (${x}, ${y}): it is ${colorAt(frame, x, y)}, the expected ${named(want, x, y)}`];
  }
  return [];
}

export const firstNamed = (failures: string[]): [number, number] | null => {
  const m = failures.map((f) => /first at \((\d+), (\d+)\)/.exec(f)).find(Boolean);
  return m ? [Number(m[1]), Number(m[2])] : null;
};

export function frameAgainst(ran: Ran, want: Design, what: string): { frame: Image | null; failures: string[] } {
  const { frame, failures } = storedFrame(ran.w, ran.r, what);
  return { frame, failures: frame ? firstOff(frame, want, what) : failures };
}

export async function lightness(hex: string): Promise<number> {
  const { oklab } = (await import(pathToFileURL(join(REPO, 'packages/jobs/meshgen/check/colour.mjs')).href)) as { oklab: (r: number, g: number, b: number) => number[] };
  return oklab(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16))[0]!;
}

export function refusedNaming(ran: Ran, before: Set<string>, code: string, parts: RegExp[], what: string): string[] {
  const found: string[] = [];
  const reason = String(ran.r.value['reason'] ?? ran.r.text);
  if (statusOf(ran.r) !== 'refused') found.push(`${what} isn't refused: it ended ${statusOf(ran.r)}: ${ran.r.text.slice(0, 1200)}`);
  else {
    if (!reason.includes(code)) found.push(`${what}'s refusal doesn't name ${code}: ${reason.slice(0, 1200)}`);
    for (const p of parts) if (!p.test(reason)) found.push(`${what}'s refusal doesn't name ${p.source}: ${reason.slice(0, 1200)}`);
    console.log(`${what}: refused: ${reason.slice(0, 600)}`);
  }
  const added = [...evidencePngs(ran.w)].filter((s) => !before.has(s));
  if (added.length) found.push(`${what} keeps PNG assets an item can name: ${added.join(', ')}`);
  const frame = shaOf(ran.r, 'frame.0');
  if (frame && stored(ran.w, frame)) found.push(`${what} stores frame.0 ${frame}: ${show(ran.r.value['outputs'], 600)}`);
  const reduce = (outputOf(ran.r, 'frame.0')?.['made_by'] as Json | undefined)?.['reduce'];
  if (reduce !== undefined) found.push(`${what} records made_by.reduce ${show(reduce)}, so a call made as grid is stored as flat`);
  return found;
}
