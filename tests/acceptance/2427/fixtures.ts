export interface Image { width: number; height: number; rgba: Uint8Array }
export interface Art { w: number; h: number; cells: Int32Array }
type Room = [number, number, number, number];
export type Cell = [number, number];

export const CLEAR = -1;
export const CELL = 8;
const KEYS = ['#ff00ff', '#00ff00', '#0000ff'] as const;
export const PALETTE = ['#101418', '#2b2f3a', '#4f5563', '#8a919e', '#e8e6df', '#ff00ff', '#181c22', '#333744', '#575d6b', '#9299a6'];

const GREYS = ['#2b2f3a', '#4f5563', '#8a919e'];
const OTHER_GREYS = ['#333744', '#575d6b', '#9299a6'];
export const intOf = (hex: string): number => parseInt(hex.slice(1), 16);
const [DARK, LIGHT_GREY, WHITE, MAGENTA, OTHER_DARK] = [0, 3, 4, 5, 6].map((i) => intOf(PALETTE[i]!)) as [number, number, number, number, number];
export const hexOf = (c: number): string => (c === CLEAR ? 'transparent' : `#${c.toString(16).padStart(6, '0')}`);
export const at = (a: Art, x: number, y: number): number => (x < 0 || y < 0 || x >= a.w || y >= a.h ? CLEAR : a.cells[y * a.w + x]!);
const copy = (a: Art): Art => ({ w: a.w, h: a.h, cells: Int32Array.from(a.cells) });
const set = (a: Art, x: number, y: number, c: number): void => { a.cells[y * a.w + x] = c; };

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function figure(w: number, h: number, inside: (x: number, y: number) => boolean, seed: number, noise: string[], outline: number): Art {
  const next = seeded(seed);
  const a: Art = { w, h, cells: new Int32Array(w * h).fill(CLEAR) };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!inside(x, y)) continue;
    let edge = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const [nx, ny] = [x + dx, y + dy];
      if (nx >= 0 && ny >= 0 && nx < w && ny < h && !inside(nx, ny)) edge = true;
    }
    set(a, x, y, edge ? outline : intOf(noise[Math.floor(next() * noise.length)]!));
  }
  return a;
}

const within = (x: number, y: number, x0: number, x1: number, y0: number, y1: number): boolean => x >= x0 && x <= x1 && y >= y0 && y <= y1;

export const EYES: [number, number, number, number] = [17, 5, 6, 3];
export const BELT = { y: 23, x0: 10, x1: 28, to: 25 };
const HAND: Cell[] = [17, 18].flatMap((y) => [37, 38, 39].map((x): Cell => [x, y]));
const BLADE: Cell[] = [17, 18].flatMap((y) => [40, 41, 42, 43, 44, 45].map((x): Cell => [x, y]));
const SWORD_ROOM: Room = [0, 0, 6, 0];
export const NO_ROOM: Room = [0, 0, 0, 0];

function knight(): Art {
  const a = figure(40, 40, (x, y) => within(x, y, 14, 25, 2, 11) || within(x, y, 10, 29, 12, 27) || within(x, y, 12, 18, 28, 37) || within(x, y, 21, 27, 28, 37)
    || within(x, y, 30, 39, 16, 19) || within(x, y, 6, 9, 14, 25), 2427, GREYS, DARK);
  for (const [x, y] of [[17, 5], [18, 5], [17, 6], [17, 7], [18, 7], [21, 5], [22, 5], [22, 6], [21, 7], [22, 7]] as Cell[]) set(a, x, y, WHITE);
  for (const [x, y] of [[18, 6], [21, 6]] as Cell[]) set(a, x, y, DARK);
  for (let x = BELT.x0; x <= BELT.x1; x++) set(a, x, BELT.y, WHITE);
  for (let y = 16; y <= 19; y++) for (let x = 30; x <= 39; x++) set(a, x, y, y === 16 || y === 19 ? [DARK, intOf(GREYS[0]!), intOf(GREYS[1]!)][x % 3]! : intOf(GREYS[(x + y) % 3]!));
  for (let y = 15; y <= 16; y++) for (let x = 18; x <= 20; x++) set(a, x, y, MAGENTA);
  return a;
}

const nextGrey = (c: number): number => {
  const i = GREYS.map(intOf).indexOf(c);
  return i < 0 ? c : intOf(GREYS[(i + 1) % GREYS.length]!);
};

function drift(source: Art, count: number, seed: number): Cell[] {
  const next = seeded(seed);
  const greys = new Set(GREYS.map(intOf));
  const picked: Cell[] = [];
  for (let tries = 0; picked.length < count && tries < 100_000; tries++) {
    const [x, y] = [Math.floor(next() * 30), Math.floor(next() * source.h)];
    if (!greys.has(at(source, x, y)) || picked.some(([px, py]) => Math.max(Math.abs(px - x), Math.abs(py - y)) < 2)) continue;
    picked.push([x, y]);
  }
  return picked;
}

export interface Edit { source: Art; room: Room; key: string; drawn: Art; taken: Cell[]; stored: Art; outside: Cell[] }

function canvasOf(source: Art, room: Room, cell: number): Art {
  const [l, t, r, b] = room;
  const round = (n: number): number => Math.ceil(n / cell) * cell;
  const c: Art = { w: round(l + source.w + r), h: round(t + source.h + b), cells: new Int32Array(round(l + source.w + r) * round(t + source.h + b)).fill(CLEAR) };
  for (let y = 0; y < source.h; y++) for (let x = 0; x < source.w; x++) set(c, l + x, t + y, at(source, x, y));
  return c;
}

function keyFor(source: Art): string {
  const held = new Set(source.cells);
  return KEYS.find((k) => !held.has(intOf(k))) ?? KEYS[0];
}

export function sword(): Edit {
  const source = knight();
  const drawn: Art = { w: source.w + 6, h: source.h, cells: new Int32Array((source.w + 6) * source.h).fill(CLEAR) };
  for (let y = 0; y < source.h; y++) for (let x = 0; x < source.w; x++) set(drawn, x, y, at(source, x, y));
  for (const [x, y] of HAND) set(drawn, x, y, DARK);
  for (const [x, y] of BLADE) set(drawn, x, y, LIGHT_GREY);
  const outside = drift(source, 42, 24270);
  for (const [x, y] of outside) set(drawn, x, y, nextGrey(at(source, x, y)));
  const stored = canvasOf(source, SWORD_ROOM, CELL);
  const taken = [...HAND, ...BLADE];
  for (const [x, y] of taken) set(stored, x, y, at(drawn, x, y));
  return { source, room: SWORD_ROOM, key: keyFor(source), drawn, taken, stored, outside };
}

export function eyesShut(): Edit {
  const source = knight();
  const drawn = copy(source);
  const [ex, ey, ew, eh] = EYES;
  for (let y = ey; y < ey + eh; y++) for (let x = ex; x < ex + ew; x++) set(drawn, x, y, y === ey + 1 ? DARK : LIGHT_GREY);
  for (let x = BELT.x0; x <= BELT.x1; x++) {
    set(drawn, x, BELT.y, at(source, x, BELT.to));
    set(drawn, x, BELT.to, WHITE);
  }
  const stored = canvasOf(source, NO_ROOM, CELL);
  const taken: Cell[] = [];
  for (let y = ey; y < ey + eh; y++) for (let x = ex; x < ex + ew; x++) { taken.push([x, y]); set(stored, x, y, at(drawn, x, y)); }
  const outside: Cell[] = [];
  for (let x = BELT.x0; x <= BELT.x1; x++) outside.push([x, BELT.y], [x, BELT.to]);
  return { source, room: NO_ROOM, key: keyFor(source), drawn, taken, stored, outside };
}

const HEM = (x: number): number => (x % 3 === 0 ? 25 : 24);

function robed(): Art {
  return figure(40, 40, (x, y) => x >= 8 && x <= 31 && y <= HEM(x), 2428, GREYS, DARK);
}

const shaded = new Map([...GREYS.map((g, i): [number, number] => [intOf(g), intOf(OTHER_GREYS[i]!)]), [DARK, OTHER_DARK]]);

export function tenthTaller(): Edit {
  const source = robed();
  const feet = 26;
  const drawn: Art = { w: source.w, h: source.h, cells: new Int32Array(source.w * source.h).fill(CLEAR) };
  for (let y = 0; y < source.h; y++) for (let x = 0; x < source.w; x++) {
    const c = at(source, x, Math.floor(feet - (feet - (y + 0.5)) / 1.1));
    set(drawn, x, y, c === CLEAR ? CLEAR : shaded.get(c)!);
  }
  return { source, room: NO_ROOM, key: keyFor(source), drawn, taken: [], stored: canvasOf(source, NO_ROOM, CELL), outside: [] };
}

export const SMALL_BOX: [number, number, number, number] = [16, 15, 8, 10];

function smallFigure(): Art {
  const [x0, y0, w, h] = SMALL_BOX;
  return figure(40, 40, (x, y) => within(x, y, x0, x0 + w - 1, y0, y0 + h - 1), 2429, GREYS, DARK);
}

export function mostlyChanged(): Edit {
  const source = smallFigure();
  const drawn = copy(source);
  for (let i = 0; i < drawn.cells.length; i++) if (source.cells[i] !== DARK) drawn.cells[i] = shaded.get(source.cells[i]!) ?? CLEAR;
  return { source, room: NO_ROOM, key: keyFor(source), drawn, taken: [], stored: canvasOf(source, NO_ROOM, CELL), outside: [] };
}

export const opaqueCount = (a: Art): number => a.cells.reduce((n, c) => n + (c === CLEAR ? 0 : 1), 0);

export function imageOf(a: Art, k = 1, ground?: string): Image {
  const width = a.w * k;
  const img: Image = { width, height: a.h * k, rgba: new Uint8Array(width * a.h * k * 4) };
  const flat = ground === undefined ? CLEAR : intOf(ground);
  for (let y = 0; y < img.height; y++) for (let x = 0; x < width; x++) {
    const c = at(a, Math.floor(x / k), Math.floor(y / k));
    const shown = c === CLEAR ? flat : c;
    if (shown === CLEAR) continue;
    img.rgba.set([(shown >> 16) & 255, (shown >> 8) & 255, shown & 255, 255], (y * width + x) * 4);
  }
  return img;
}

const scaleOf = (cols: number, rows: number): number => Math.max(1, Math.floor(1024 / Math.max(cols, rows)));

export function resultOf(e: Edit): Image {
  return imageOf(e.drawn, scaleOf(e.drawn.w, e.drawn.h), e.key);
}

export function artOf(img: Image): Art {
  const a: Art = { w: img.width, h: img.height, cells: new Int32Array(img.width * img.height) };
  for (let i = 0; i < a.cells.length; i++) {
    const o = i * 4;
    a.cells[i] = img.rgba[o + 3]! < 128 ? CLEAR : (img.rgba[o]! << 16) | (img.rgba[o + 1]! << 8) | img.rgba[o + 2]!;
  }
  return a;
}

export function bestShare(source: Art, result: Image, room: Room, key: string): number {
  const [l, t, r, b] = room;
  const [cols, rows] = [l + source.w + r, t + source.h + b];
  const k = intOf(key);
  const read = new Int32Array(result.width * result.height);
  for (let i = 0; i < read.length; i++) {
    const o = i * 4;
    const c = (result.rgba[o]! << 16) | (result.rgba[o + 1]! << 8) | result.rgba[o + 2]!;
    read[i] = result.rgba[o + 3]! < 128 || c === k ? CLEAR : c;
  }
  const maps = (own: number, cells: number, from: number, size: number): Int32Array[] => {
    const seen = new Map<string, Int32Array>();
    const half = Math.floor(own / 2);
    for (let s = -6; s <= 6; s++) for (let o = -half; o <= half; o++) {
      const block = own * (1 + s * 0.005);
      const m = Int32Array.from({ length: cells }, (_, i) => {
        const p = Math.floor(o + (from + i + 0.5) * block);
        return p < 0 || p >= size ? -1 : p;
      });
      seen.set(m.join(','), m);
    }
    return [...seen.values()];
  };
  const xs = maps(result.width / cols, source.w, l, result.width);
  const ys = maps(result.height / rows, source.h, t, result.height);
  let best = 0;
  for (const my of ys) for (const mx of xs) {
    let n = 0;
    for (let y = 0; y < source.h; y++) {
      const py = my[y]!;
      for (let x = 0; x < source.w; x++) {
        const px = mx[x]!;
        if ((py < 0 || px < 0 ? CLEAR : read[py * result.width + px]!) === source.cells[y * source.w + x]) n++;
      }
    }
    if (n > best) best = n;
  }
  return best / (source.w * source.h);
}
