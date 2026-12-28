import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { TOOL } from '../125/jobs/helpers.ts';
import { PALETTE, REPO, deliver, drawingWorld, job, png, shaOf, show, statusOf, stored, unpng, type Image, type Json } from '../2373/pixel/helpers.ts';

export const ID = '#2423.1cadbf17';
export const AC7 = `AC7 ${ID}`;
export const TIMEOUT = 3_600_000; // deadline: a first hub start may build the checkout's binaries, many minutes on a shared Mac
export const SCALE = 8;
export const GAP = 16;
export const SIZE: [number, number] = [64, 64];
export const NAMES = { plain: 'flat-beside-reduced-8x.png', outlined: 'flat-beside-outlined-8x.png' } as const;
export type Side = keyof typeof NAMES;
export const TASTE = join(REPO, 'tests', 'acceptance', '2423', 'flat', 'TASTE.json');
export const MEDIA = join(REPO, 'docs', 'evidence', '2423', 'media.json');
export const SHOWN = join(REPO, 'target', 'evidence', '2423-redraft-ac7');
export { PALETTE, REPO, deliver, drawingWorld, job, png, shaOf, show, statusOf, stored, unpng, type Image };

export const flatArgs = (prompt: string, pixel: Json = {}): Json => ({
  op: 'run', kind: 'drawing', tool: TOOL, params: JSON.stringify({ prompt, frames: 1, size: SIZE, pixel: { cell: 16, palette: PALETTE, from: 'flat', ...pixel } }), inputs: [],
});

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

export interface Attached { name: string; sha256: string; bytes: number; commit: string; image: Image }

function blobAt(commit: string, name: string): Buffer | null {
  const ran = spawnSync('git', ['-C', REPO, 'cat-file', 'blob', `${commit}:docs/evidence/2423/${name}`], { maxBuffer: 1 << 27, timeout: 60_000 }); // deadline: one local object read, a minute is ample
  return ran.status === 0 ? ran.stdout : null;
}

function fetchEvidence(): string {
  const ran = spawnSync('git', ['-C', REPO, 'fetch', '-q', 'origin', '+refs/evidence/2423:refs/evidence/2423'], { encoding: 'utf8', timeout: 300_000 }); // deadline: one ref of two pictures over the network
  return ran.status === 0 ? '' : `git fetch origin refs/evidence/2423 exited ${String(ran.status ?? ran.signal)}: ${String(ran.stderr).trim().slice(0, 400)}`;
}

export function attachedPictures(): Record<Side, Attached> | string {
  if (!existsSync(MEDIA)) return 'docs/evidence/2423/media.json is missing, so no picture is attached';
  let rows: unknown;
  try { rows = JSON.parse(readFileSync(MEDIA, 'utf8')); } catch (e) { return `docs/evidence/2423/media.json is not JSON: ${(e as Error).message}`; }
  if (!Array.isArray(rows)) return 'docs/evidence/2423/media.json is no list of rows';
  const out: Partial<Record<Side, Attached>> = {};
  let fetched = '';
  for (const side of Object.keys(NAMES) as Side[]) {
    const name = NAMES[side];
    const row = rows.find((r) => typeof r === 'object' && r !== null && (r as Record<string, unknown>)['name'] === name) as Record<string, unknown> | undefined;
    if (!row) return `docs/evidence/2423/media.json lists no ${name}`;
    const [hash, commit, bytes] = [String(row['sha256']), String(row['commit']), Number(row['bytes'])];
    let blob = blobAt(commit, name);
    if (!blob && !fetched) { fetched = fetchEvidence() || 'fetched'; blob = blobAt(commit, name); }
    if (!blob) return `the evidence commit ${commit} holding ${name} is not in this checkout${fetched && fetched !== 'fetched' ? ` (${fetched})` : ''}; fetch it with git fetch origin refs/evidence/2423:refs/evidence/2423`;
    if (sha256(blob) !== hash || blob.length !== bytes) return `${name} at ${commit} is ${blob.length} bytes with SHA-256 ${sha256(blob)}, and media.json lists ${bytes} bytes with ${hash}`;
    let image: Image;
    try { image = unpng(blob); } catch (e) { return `${name} at ${commit} doesn't read as a PNG: ${(e as Error).message}`; }
    out[side] = { name, sha256: hash, bytes, commit, image };
  }
  return out as Record<Side, Attached>;
}

export function cleared(img: Image): Image {
  const rgba = Uint8Array.from(img.rgba);
  for (let i = 0; i < rgba.length; i += 4) if (rgba[i + 3] === 0) rgba.fill(0, i, i + 4);
  return { width: img.width, height: img.height, rgba };
}

export function recordedResult(picture: Image, side: number): Image {
  const rgba = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) rgba.set(picture.rgba.subarray(y * picture.width * 4, (y * picture.width + side) * 4), y * side * 4);
  return cleared({ width: side, height: side, rgba });
}

export function besideAt8(source: Image, frame: Image): Image {
  const left = cleared(source);
  const right = cleared(frame);
  const at = { x: left.width + GAP, y: Math.floor((left.height - right.height * SCALE) / 2) };
  const width = at.x + right.width * SCALE;
  const height = Math.max(left.height, right.height * SCALE);
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < left.height; y++) rgba.set(left.rgba.subarray(y * left.width * 4, (y + 1) * left.width * 4), y * width * 4);
  for (let y = 0; y < right.height * SCALE; y++) for (let x = 0; x < right.width * SCALE; x++) {
    const s = (Math.floor(y / SCALE) * right.width + Math.floor(x / SCALE)) * 4;
    rgba.set(right.rgba.subarray(s, s + 4), ((at.y + y) * width + at.x + x) * 4);
  }
  return { width, height, rgba };
}

const hex = (img: Image, o: number): string => `#${[0, 1, 2].map((c) => img.rgba[o + c]!.toString(16).padStart(2, '0')).join('')} alpha ${img.rgba[o + 3]}`;

export function firstOff(drawn: Image, recorded: Image, source: Image): string | null {
  if (drawn.width !== recorded.width || drawn.height !== recorded.height) return `this run's picture is ${drawn.width} × ${drawn.height} px, the recorded one ${recorded.width} × ${recorded.height}`;
  const want = cleared(recorded);
  const at = { x: source.width + GAP, y: Math.floor((source.height - SIZE[1] * SCALE) / 2) };
  for (let y = 0; y < drawn.height; y++) for (let x = 0; x < drawn.width; x++) {
    const o = (y * drawn.width + x) * 4;
    if ([0, 1, 2, 3].every((c) => drawn.rgba[o + c] === want.rgba[o + c])) continue;
    const cell = x >= at.x && y >= at.y && y < at.y + SIZE[1] * SCALE ? `, the frame's cell (${Math.floor((x - at.x) / SCALE)}, ${Math.floor((y - at.y) / SCALE)})` : '';
    return `this run's picture differs from the recorded one first at (${x}, ${y})${cell}: it is ${hex(drawn, o)}, the recorded ${hex(want, o)}`;
  }
  return null;
}
