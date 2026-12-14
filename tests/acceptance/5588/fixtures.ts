import { CLEAR, HOLD, LEGS, OUTLINE, PALETTE, SHEEN, SHIRT, SHIRT_DEEP, flipsOf, framesOf, heldIndices, noised, png, rgbOf, type Frame } from '../2425/fixtures.ts';

export { HOLD, PALETTE };

export const FLAT = { frames: 12, cells: 32, per: 8, cell: 8, seed: 5588, noise: 3, soft: 127 } as const;
const SIDE = FLAT.cells * FLAT.per;
const SWING = [0, 1, 0, -1];
const COVERAGE = 0.45;

interface Paint { hex: string; alpha: number }

function cellPaint(cx: number, cy: number, f: number): Paint | null {
  const s = SWING[f % SWING.length]!;
  if (cy >= 6 && cy < 22) {
    if (cx === 5) return { hex: OUTLINE, alpha: FLAT.soft };
    if (cx >= 8 && cx < 16) return { hex: SHIRT, alpha: 255 };
    if (cx === 16) return { hex: SHEEN, alpha: 255 };
    if (cx >= 17 && cx < 24) return { hex: SHIRT_DEEP, alpha: 255 };
  }
  if (cx >= 6 && cx < 26 && cy >= 4 && cy < 24) return { hex: OUTLINE, alpha: 255 };
  if (cy >= 24 && cy < 30 && ((cx >= 11 + s && cx < 13 + s) || (cx >= 19 - s && cx < 21 - s))) return { hex: LEGS, alpha: 255 };
  return null;
}

export function flatSource(f: number): Frame {
  const out: Frame = { width: SIDE, height: SIDE, rgba: new Uint8Array(SIDE * SIDE * 4) };
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const paint = cellPaint(Math.floor(x / FLAT.per), Math.floor(y / FLAT.per), f);
    if (paint) out.rgba.set([...rgbOf(paint.hex), paint.alpha], (y * SIDE + x) * 4);
  }
  return out;
}

export interface Recorded { source: Frame[]; bytes: Buffer[] }
export function recordedFlat(): Recorded {
  const source = noised(Array.from({ length: FLAT.frames }, (_, f) => flatSource(f)), FLAT.seed, FLAT.noise);
  return { source, bytes: source.map(png) };
}

const ownerOf = (v: number): number => Math.floor(((2 * v + 1) * FLAT.cells) / (2 * SIDE));

export function majorityOf(indices: Int8Array): Int8Array {
  const n = FLAT.cells * FLAT.cells;
  const votes = new Int32Array(n * PALETTE.length);
  const [opaque, total] = [new Int32Array(n), new Int32Array(n)];
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const cell = ownerOf(y) * FLAT.cells + ownerOf(x);
    const i = indices[y * SIDE + x]!;
    total[cell] = total[cell]! + 1;
    if (i !== CLEAR) { opaque[cell] = opaque[cell]! + 1; votes[cell * PALETTE.length + i] = votes[cell * PALETTE.length + i]! + 1; }
  }
  const out = new Int8Array(n).fill(CLEAR);
  for (let cell = 0; cell < n; cell++) {
    if (!opaque[cell] || opaque[cell]! / total[cell]! < COVERAGE) continue;
    let pick = 0;
    for (let i = 1; i < PALETTE.length; i++) if (votes[cell * PALETTE.length + i]! > votes[cell * PALETTE.length + pick]!) pick = i;
    out[cell] = pick;
  }
  return out;
}

export function loneCells(cells: Int8Array): number {
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= FLAT.cells || y >= FLAT.cells ? CLEAR : cells[y * FLAT.cells + x]!);
  let lone = 0;
  for (let y = 0; y < FLAT.cells; y++) for (let x = 0; x < FLAT.cells; x++) {
    const own = at(x, y);
    const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => at(x + dx!, y + dy!)).filter((c) => c !== CLEAR);
    if (own !== CLEAR && beside.length && !beside.includes(own)) lone++;
  }
  return lone;
}

export interface Reduced { cells: Int8Array[]; frames: Frame[]; tie: number; edge: number }
export function heldFlat(): Reduced {
  const { indices, tie, edge } = heldIndices(recordedFlat().source, PALETTE, HOLD);
  const cells = indices.map(majorityOf);
  return { cells, frames: framesOf(cells, PALETTE, FLAT.cells, FLAT.cells), tie, edge };
}

export function aloneFlat(): Reduced {
  const cells = recordedFlat().source.map((f) => majorityOf(heldIndices([f], PALETTE, 0).indices[0]!));
  return { cells, frames: framesOf(cells, PALETTE, FLAT.cells, FLAT.cells), tie: Infinity, edge: Infinity };
}

export const flipsAmong = (frames: Frame[]): number => flipsOf(frames, false);
