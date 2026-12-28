export interface Image { width: number; height: number; rgba: Uint8Array }
export interface Art { w: number; h: number; cells: Int32Array }
export type Xy = [number, number];
interface Part { inside: (x: number, y: number) => boolean; noise: number[] }

export const CLEAR = -1;
export const CELL = 8;
export const KEY = '#ff00ff';
export const PALETTE = ['#222222', '#333c57', '#566c86', '#94b0c2', '#f4f4f4', '#ef7d57', '#3b5dc9', '#41a6f6', '#73eff7', '#257179'];

const intOf = (hex: string): number => parseInt(hex.slice(1), 16);
export const hexOf = (c: number): string => (c === CLEAR ? 'transparent' : `#${c.toString(16).padStart(6, '0')}`);
const [OUTLINE, DARK, MID, LIGHT, WHITE, SKIN, BLUE, SKY, CYAN, TEAL] = PALETTE.map(intOf) as [number, number, number, number, number, number, number, number, number, number];
const GREYS = [DARK, MID, LIGHT];
const NEXT = new Map([[DARK, MID], [MID, LIGHT], [LIGHT, DARK], [BLUE, TEAL]]);

export const at = (a: Art, x: number, y: number): number => (x < 0 || y < 0 || x >= a.w || y >= a.h ? CLEAR : a.cells[y * a.w + x]!);
const set = (a: Art, x: number, y: number, c: number): void => { a.cells[y * a.w + x] = c; };
const copy = (a: Art): Art => ({ w: a.w, h: a.h, cells: Int32Array.from(a.cells) });
const blankArt = (w: number, h: number): Art => ({ w, h, cells: new Int32Array(w * h).fill(CLEAR) });
const box = (x0: number, x1: number, y0: number, y1: number) => (x: number, y: number): boolean => x >= x0 && x <= x1 && y >= y0 && y <= y1;
const either = (...fs: ((x: number, y: number) => boolean)[]) => (x: number, y: number): boolean => fs.some((f) => f(x, y));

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

function figure(w: number, h: number, parts: Part[], seed: number): Art {
  const next = seeded(seed);
  const a = blankArt(w, h);
  const owner = (x: number, y: number): Part | undefined => (x < 0 || y < 0 || x >= w || y >= h ? undefined : parts.find((p) => p.inside(x, y)));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const part = owner(x, y);
    if (!part) continue;
    let edge = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!owner(x + dx, y + dy)) edge = true;
    set(a, x, y, edge ? OUTLINE : part.noise[Math.floor(next() * part.noise.length)]!);
  }
  return a;
}

export function hero55(): Art {
  const a = figure(50, 64, [
    { inside: box(18, 31, 9, 20), noise: [SKIN] },
    { inside: either(box(13, 36, 21, 46), box(9, 12, 23, 40), box(37, 40, 23, 40)), noise: GREYS },
    { inside: either(box(15, 22, 47, 63), box(27, 34, 47, 63)), noise: [BLUE] },
  ], 2428);
  for (const [x, y] of [[21, 14], [22, 14], [27, 14], [28, 14]] as Xy[]) set(a, x, y, WHITE);
  return a;
}

const hatHalf = (y: number): number => Math.floor((y - 16) / 2);
const robeHalf = (y: number): number => Math.floor((y - 38) / 12);

export function mage56(): Art {
  return figure(64, 72, [
    { inside: (x, y) => y >= 16 && y <= 27 && x >= 23 - hatHalf(y) && x <= 24 + hatHalf(y), noise: [BLUE] },
    { inside: box(18, 29, 28, 37), noise: [SKIN] },
    { inside: (x, y) => y >= 38 && y <= 71 && x >= 16 - robeHalf(y) && x <= 31 + robeHalf(y), noise: [BLUE] },
    { inside: either(box(12, 15, 40, 55), box(32, 35, 40, 55)), noise: GREYS },
    { inside: either(box(43, 46, 18, 21), box(44, 45, 22, 62)), noise: [LIGHT] },
  ], 24280);
}

const SPECKS: Xy[][] = [[[54, 30]], [[52, 50], [53, 50], [53, 51]]];

function withSpecks(a: Art): Art {
  const out = copy(a);
  SPECKS.forEach((speck, i) => { for (const [x, y] of speck) set(out, x, y, i ? DARK : LIGHT); });
  return out;
}

interface Layout { cols: number; rows: number; k: number; heroTop: number; roomLeft: number; roomTop: number }

function layoutOf(hero: Art, size: Xy): Layout {
  const cols = hero.w + size[0];
  const rows = Math.max(hero.h, size[1]);
  return { cols, rows, k: Math.max(1, Math.floor(1024 / Math.max(cols, rows))), heroTop: rows - hero.h, roomLeft: hero.w, roomTop: rows - size[1] };
}

function fill(img: Image, x0: number, y0: number, w: number, h: number, c: number): void {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) img.rgba.set([(c >> 16) & 255, (c >> 8) & 255, c & 255, 255], (y * img.width + x) * 4);
}

function canvasOf(hero: Art, l: Layout): Image {
  const img: Image = { width: l.cols * l.k, height: l.rows * l.k, rgba: new Uint8Array(l.cols * l.k * l.rows * l.k * 4) };
  fill(img, 0, 0, img.width, img.height, intOf(KEY));
  for (let y = 0; y < hero.h; y++) for (let x = 0; x < hero.w; x++) {
    const c = at(hero, x, y);
    if (c !== CLEAR) fill(img, x * l.k, (l.heroTop + y) * l.k, l.k, l.k, c);
  }
  return img;
}

const requestPicture = (hero: Art, size: Xy): Image => canvasOf(hero, layoutOf(hero, size));

function drawnBeside(returned: Art, figure: Art, size: Xy, shift: Xy): Image {
  const l = layoutOf(returned, size);
  const img = canvasOf(returned, l);
  for (let y = 0; y < figure.h; y++) for (let x = 0; x < figure.w; x++) {
    const c = at(figure, x, y);
    if (c !== CLEAR) fill(img, (l.roomLeft + x - 1) * l.k + shift[0], (l.roomTop + y) * l.k + shift[1], l.k, l.k, c);
  }
  return img;
}

export interface Beside { hero: Art; returned: Art; size: Xy; changed: number; expected: Art; result: Image; request: Image; layout: Layout; shift: Xy }

const MAGE_SIZE: Xy = [64, 72];

export function found96(): Beside {
  const hero = hero55();
  const candidates: Xy[] = [];
  for (let y = 0; y < hero.h; y++) for (let x = 0; x < hero.w; x++) if (NEXT.has(at(hero, x, y))) candidates.push([x, y]);
  const next = seeded(9600);
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j]!, candidates[i]!];
  }
  const returned = copy(hero);
  for (const [x, y] of candidates.slice(0, 128)) set(returned, x, y, NEXT.get(at(hero, x, y))!);
  const layout = layoutOf(hero, MAGE_SIZE);
  const shift: Xy = [layout.k / 2, 0];
  return { hero, returned, size: MAGE_SIZE, changed: 128, expected: mage56(), result: drawnBeside(returned, withSpecks(mage56()), MAGE_SIZE, shift), request: requestPicture(hero, MAGE_SIZE), layout, shift };
}

export function found70(): Beside {
  const hero = hero55();
  const returned = copy(hero);
  const next = seeded(7000);
  const others = [SKY, CYAN, TEAL];
  let changed = 0;
  for (let i = 0; i < returned.cells.length && changed < 960; i++) {
    if (returned.cells[i] === CLEAR) continue;
    returned.cells[i] = others[Math.floor(next() * others.length)]!;
    changed++;
  }
  const layout = layoutOf(hero, MAGE_SIZE);
  const shift: Xy = [layout.k / 2, 0];
  return { hero, returned, size: MAGE_SIZE, changed, expected: mage56(), result: drawnBeside(returned, mage56(), MAGE_SIZE, shift), request: requestPicture(hero, MAGE_SIZE), layout, shift };
}

export function imageOf(a: Art): Image {
  const img: Image = { width: a.w, height: a.h, rgba: new Uint8Array(a.w * a.h * 4) };
  for (let i = 0; i < a.cells.length; i++) {
    const c = a.cells[i]!;
    if (c !== CLEAR) img.rgba.set([(c >> 16) & 255, (c >> 8) & 255, c & 255, 255], i * 4);
  }
  return img;
}

export function bestShare(b: Beside): number {
  const { hero, result, layout: l } = b;
  const key = intOf(KEY);
  const read = new Int32Array(result.width * result.height);
  for (let i = 0; i < read.length; i++) {
    const o = i * 4;
    const c = (result.rgba[o]! << 16) | (result.rgba[o + 1]! << 8) | result.rgba[o + 2]!;
    read[i] = result.rgba[o + 3]! < 128 || c === key ? CLEAR : c;
  }
  const maps = (own: number, cells: number, from: number, size: number): Int32Array[] => {
    const seen = new Map<string, Int32Array>();
    for (let s = -6; s <= 6; s++) {
      const block = own * (1 + s * 0.005);
      const half = Math.floor(block / 2);
      for (let o = -half; o <= half; o++) {
        const m = Int32Array.from({ length: cells }, (_, i) => {
          const p = Math.floor(o + (from + i + 0.5) * block);
          return p < 0 || p >= size ? -1 : p;
        });
        seen.set(m.join(','), m);
      }
    }
    return [...seen.values()];
  };
  const xs = maps(result.width / l.cols, hero.w, 0, result.width);
  const ys = maps(result.height / l.rows, hero.h, l.heroTop, result.height);
  let best = 0;
  for (const my of ys) for (const mx of xs) {
    let n = 0;
    for (let y = 0; y < hero.h; y++) for (let x = 0; x < hero.w; x++) {
      const [px, py] = [mx[x]!, my[y]!];
      if ((px < 0 || py < 0 ? CLEAR : read[py * result.width + px]!) === hero.cells[y * hero.w + x]) n++;
    }
    best = Math.max(best, n);
  }
  return best / (hero.w * hero.h);
}

interface Stance { ground: number; height: number; feet: Xy }

function bipedParts(s: Stance): Part[] {
  const [x0, x1] = s.feet;
  const top = s.ground - s.height + 1;
  const head = Math.max(3, Math.round(s.height * 0.25));
  const legs = Math.max(4, Math.round(s.height * 0.3));
  const leg = Math.max(2, Math.floor((x1 - x0 + 1) / 3));
  const mid = Math.floor((x0 + x1) / 2);
  const half = Math.max(2, Math.floor((x1 - x0) / 3));
  const arms = Math.max(2, Math.round(s.height * 0.3));
  return [
    { inside: box(mid - half, mid + half, top, top + head - 1), noise: [SKIN] },
    { inside: either(box(x0, x1, top + head, s.ground - legs), box(x0 - 2, x0 - 1, top + head + 1, top + head + arms), box(x1 + 1, x1 + 2, top + head + 1, top + head + arms)), noise: GREYS },
    { inside: either(box(x0, x0 + leg - 1, s.ground - legs + 1, s.ground), box(x1 - leg + 1, x1, s.ground - legs + 1, s.ground)), noise: [BLUE] },
  ];
}

const biped = (w: number, h: number, s: Stance, seed: number): Art => figure(w, h, bipedParts(s), seed);

export const hero50 = (): Art => biped(48, 56, { ground: 55, height: 50, feet: [16, 31] }, 50);
export const mage62 = (): Art => biped(48, 64, { ground: 63, height: 62, feet: [15, 32] }, 62);
export const imp50 = (): Art => biped(48, 56, { ground: 55, height: 50, feet: [18, 29] }, 51);
export const dragonOf = (height: 100 | 75): Art => biped(120, height + 4, { ground: height + 3, height, feet: [30, 89] }, height);

const STAFF = { x: [50, 51] as Xy, above: 12 };
export function wizard(): Art {
  const s: Stance = { ground: 63, height: 50, feet: [24, 37] };
  const top = s.ground - s.height + 1;
  return figure(64, 64, [...bipedParts(s), { inside: box(STAFF.x[0], STAFF.x[1], top - STAFF.above, s.ground - 5), noise: [LIGHT] }], 53);
}

const POSE: Stance = { ground: 35, height: 34, feet: [3, 8] };
const WIDE: Stance = { ground: 35, height: 34, feet: [2, 9] };
const EYES: Xy[] = [[4, 3], [6, 3]];

function pose(stance: Stance, eyes: number): Art {
  const a = biped(16, 36, stance, 3406);
  for (const [x, y] of EYES) set(a, x, y, eyes);
  return a;
}

function strip(side: number, frames: Art[], place: Xy): Art {
  const a = blankArt(side * frames.length, side);
  frames.forEach((f, i) => {
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
      const c = at(f, x, y);
      if (c !== CLEAR) set(a, i * side + place[0] + x, place[1] + y, c);
    }
  });
  return a;
}

interface Sets { idle: Art; walk: Art; idleSide: number; walkSide: number }
export function characterSets(): Sets {
  const open = pose(POSE, WHITE);
  return {
    idle: strip(48, [open, pose(POSE, SKIN)], [10, 8]),
    walk: strip(64, [open, pose(WIDE, WHITE), open], [21, 20]),
    idleSide: 48,
    walkSide: 64,
  };
}

export function frameOf(a: Art, side: number, index: number): Art {
  const f = blankArt(side, side);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) set(f, x, y, at(a, index * side + x, y));
  return f;
}
