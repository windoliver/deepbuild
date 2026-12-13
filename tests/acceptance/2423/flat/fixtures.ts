export interface Image { width: number; height: number; rgba: Uint8Array }
export interface Design { width: number; height: number; at: Int8Array }

export const CLEAR = -1;
export const PALETTE = [
  '#0b0d14', '#262b44', '#3e4a6b', '#5b6ee1', '#8fb8de', '#e8eef2', '#7a3b2e', '#c46a3d',
  '#e9b66d', '#f4e3b5', '#2f5d3a', '#4f9a4a', '#9bd16b', '#6b2f5d', '#b5487a', '#7d7d7d',
];
export const SHIFT: [number, number] = [5, 3];
const TONE_OFFSETS: [number, number, number][] = [[3, -2, 4], [-3, 4, -2], [4, 3, -3], [-2, -4, 3]];

const rgbOf = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const clamp = (v: number): number => Math.min(255, Math.max(0, v));

export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const designOf = (width: number, height: number, fill = CLEAR): Design => ({ width, height, at: new Int8Array(width * height).fill(fill) });
export const indexAt = (d: Design, x: number, y: number): number => (x < 0 || y < 0 || x >= d.width || y >= d.height ? CLEAR : d.at[y * d.width + x]!);

type Shape = (x: number, y: number) => boolean;
const ellipse = (cx: number, cy: number, rx: number, ry: number): Shape => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
const box = (x0: number, y0: number, x1: number, y1: number): Shape => (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1;
function fill(d: Design, inside: Shape, index: number): void {
  for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) if (inside(x + 0.5, y + 0.5)) d.at[y * d.width + x] = index;
}

export function creature(): Design {
  const d = designOf(64, 64);
  fill(d, box(31, 4, 32, 10), 7);
  fill(d, box(30, 2, 33, 4), 12);
  fill(d, ellipse(32, 19, 11, 9), 4);
  fill(d, box(26, 16, 28, 18), 0);
  fill(d, box(36, 16, 38, 18), 0);
  fill(d, box(28, 22, 36, 23), 5);
  fill(d, ellipse(32, 41, 15, 12), 1);
  fill(d, ellipse(32, 43, 8, 6), 15);
  fill(d, box(14, 34, 18, 38), 1);
  fill(d, box(46, 34, 50, 38), 1);
  fill(d, box(13, 38, 18, 41), 5);
  fill(d, box(46, 38, 51, 41), 5);
  fill(d, box(23, 52, 27, 59), 1);
  fill(d, box(37, 52, 41, 59), 1);
  fill(d, box(21, 58, 28, 61), 6);
  fill(d, box(36, 58, 43, 61), 6);
  return d;
}

export const FACE = { eyes: [[12, 15], [20, 15]] as [number, number][], speck: [21, 19] as [number, number], skin: 9, eye: 0, speckIndex: 8 };
export function face(withSpeck: boolean): Design {
  const d = designOf(32, 32);
  fill(d, ellipse(16, 17, 10, 12), FACE.skin);
  fill(d, (x, y) => ellipse(16, 8, 11, 6)(x, y) && y < 9, 15);
  for (const [x, y] of FACE.eyes) d.at[y * 32 + x] = FACE.eye;
  fill(d, box(16, 17, 17, 20), 7);
  fill(d, box(13, 23, 20, 24), 13);
  fill(d, box(6, 28, 26, 32), 1);
  if (withSpeck) d.at[FACE.speck[1] * 32 + FACE.speck[0]] = FACE.speckIndex;
  return d;
}

export function cropped(d: Design, by: number): Design {
  const out = designOf(d.width - 2 * by, d.height - 2 * by);
  for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) out.at[y * out.width + x] = indexAt(d, x + by, y + by);
  return out;
}

export function outlined(d: Design, index: number): Design {
  const out: Design = { width: d.width, height: d.height, at: Int8Array.from(d.at) };
  for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) {
    if (indexAt(d, x, y) !== CLEAR) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => indexAt(d, x + dx!, y + dy!) !== CLEAR)) out.at[y * d.width + x] = index;
  }
  return out;
}

export function cornerCells(d: Design): [number, number][] {
  const out: [number, number][] = [];
  for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) {
    if (indexAt(d, x, y) !== CLEAR) continue;
    const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => indexAt(d, x + dx!, y + dy!) !== CLEAR);
    const corners = [[1, 1], [-1, 1], [1, -1], [-1, -1]].some(([dx, dy]) => indexAt(d, x + dx!, y + dy!) !== CLEAR);
    if (!sides && corners) out.push([x, y]);
  }
  return out;
}

export function loneCells(d: Design): [number, number][] {
  const out: [number, number][] = [];
  for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) {
    const i = indexAt(d, x, y);
    if (i !== CLEAR && ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => indexAt(d, x + dx!, y + dy!) === i)) out.push([x, y]);
  }
  return out;
}

export function frameOf(d: Design, palette: string[] = PALETTE): Image {
  const rgba = new Uint8Array(d.width * d.height * 4);
  d.at.forEach((i, p) => { if (i !== CLEAR) rgba.set([...rgbOf(palette[i]!), 255], p * 4); });
  return { width: d.width, height: d.height, rgba };
}

export function painted(d: Design, block: number, shift: [number, number], seed: number): Image {
  const [width, height] = [d.width * block, d.height * block];
  const rgba = new Uint8Array(width * height * 4);
  const next = seeded(seed);
  const tones = PALETTE.map((hex, i) => rgbOf(hex).map((c, ch) => c + TONE_OFFSETS[i % TONE_OFFSETS.length]![ch]!));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = indexAt(d, Math.floor((x - shift[0]) / block), Math.floor((y - shift[1]) / block));
    if (i === CLEAR) continue;
    rgba.set([...tones[i]!.map((c) => clamp(c + Math.floor(next() * 5) - 2)), 255], (y * width + x) * 4);
  }
  return { width, height, rgba };
}

export function sampled(d: Design, side: number): Image {
  const rgba = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const i = indexAt(d, Math.floor((x * d.width) / side), Math.floor((y * d.height) / side));
    if (i !== CLEAR) rgba.set([...rgbOf(PALETTE[i]!), 255], (y * side + x) * 4);
  }
  return { width: side, height: side, rgba };
}

export const TIE_CELL = 10;
export const TIE_BACKGROUND = 2;
export const COVER = { index: 11, at: [40, 56] as [number, number] };
export interface Ties { source: Image; expected: Design; ties: [number, number][]; covered: [number, number]; uncovered: [number, number] }

function tieCell(pattern: number, low: number, high: number): Int8Array {
  const out = new Int8Array(TIE_CELL * TIE_CELL);
  for (let v = 0; v < TIE_CELL; v++) for (let u = 0; u < TIE_CELL; u++) {
    const highHere = [v >= 3 && v < 8, u >= 3 && u < 8, (u + v) % 2 === 0, v >= 4 && v < 7][pattern]!;
    out[v * TIE_CELL + u] = pattern === 3 && v < 4 ? CLEAR : highHere ? high : low;
  }
  return out;
}

function coverCell(opaque: 44 | 46): Int8Array {
  const out = new Int8Array(TIE_CELL * TIE_CELL).fill(CLEAR);
  for (let v = 0; v < TIE_CELL; v++) for (let u = 0; u < TIE_CELL; u++) {
    const on = opaque === 46 ? v < 4 || (v === 9 && u >= 4) : (v >= 3 && v < 7) || (v === 7 && u < 4);
    if (on) out[v * TIE_CELL + u] = COVER.index;
  }
  return out;
}

export function ties(): Ties {
  const next = seeded(2423);
  const colors = PALETTE.map((_, i) => i).filter((i) => i !== TIE_BACKGROUND);
  const expected = designOf(64, 64, TIE_BACKGROUND);
  const cells = new Map<number, Int8Array>();
  const tied: [number, number][] = [];
  for (let k = 0; k < 16; k++) {
    const [x, y] = [4 + (k % 4) * 15, 5 + Math.floor(k / 4) * 14];
    const a = colors[Math.floor(next() * colors.length)]!;
    let b = a;
    while (b === a) b = colors[Math.floor(next() * colors.length)]!;
    const [low, high] = [Math.min(a, b), Math.max(a, b)];
    for (const cx of [x, x + 1]) {
      cells.set(y * 64 + cx, tieCell(k % 4, low, high));
      expected.at[y * 64 + cx] = low;
      tied.push([cx, y]);
    }
  }
  const [cx, cy] = COVER.at;
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) expected.at[(cy + dy!) * 64 + cx + dx!] = COVER.index;
  cells.set(cy * 64 + cx + 2, coverCell(46));
  cells.set((cy + 1) * 64 + cx + 2, coverCell(44));
  expected.at[cy * 64 + cx + 2] = COVER.index;
  expected.at[(cy + 1) * 64 + cx + 2] = CLEAR;
  const side = 64 * TIE_CELL;
  const rgba = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const [c, u, v] = [Math.floor(y / TIE_CELL) * 64 + Math.floor(x / TIE_CELL), x % TIE_CELL, y % TIE_CELL];
    const own = cells.get(c);
    const i = own ? own[v * TIE_CELL + u]! : expected.at[c]!;
    if (i !== CLEAR) rgba.set([...rgbOf(PALETTE[i]!), 255], (y * side + x) * 4);
  }
  return { source: { width: side, height: side, rgba }, expected, ties: tied, covered: [cx + 2, cy], uncovered: [cx + 2, cy + 1] };
}
