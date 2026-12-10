import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as zlib from 'node:zlib';

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

export const FLIP_H = 0x80000000;
export const FLIP_V = 0x40000000;
export const FLIP_D = 0x20000000;
export const TURN_120 = 0x10000000;
const COMBOS = [0, FLIP_H, FLIP_V, FLIP_D, FLIP_H | FLIP_V, FLIP_H | FLIP_D, FLIP_V | FLIP_D, FLIP_H | FLIP_V | FLIP_D];

export interface Sheet { image: string; tileW: number; tileH: number; columns: number; count: number; key?: string }
export const SHEETS = {
  tiles: { image: 'tiles.png', tileW: 16, tileH: 16, columns: 4, count: 16 },
  grass: { image: 'grass.png', tileW: 16, tileH: 16, columns: 4, count: 4 },
  stone: { image: 'stone.png', tileW: 16, tileH: 16, columns: 6, count: 6, key: 'ff00ff' },
  iso: { image: 'iso.png', tileW: 64, tileH: 32, columns: 2, count: 2 },
  hex60: { image: 'hex60.png', tileW: 60, tileH: 60, columns: 2, count: 2 },
  hex18: { image: 'hex18.png', tileW: 18, tileH: 12, columns: 2, count: 2 },
  wall: { image: 'wall.png', tileW: 64, tileH: 64, columns: 2, count: 2 },
  tree: { image: 'tree.png', tileW: 16, tileH: 32, columns: 4, count: 4 },
  rock: { image: 'rock.png', tileW: 32, tileH: 32, columns: 2, count: 2 },
} satisfies Record<string, Sheet>;
export type SheetName = keyof typeof SHEETS;

const seedOf = (s: string): number => [...s].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 251;
export const isKeyTexel = (u: number, v: number): boolean => u < 4 && v < 4;
export function texel(sheet: SheetName, t: number, u: number, v: number): [number, number, number, number] {
  const s: Sheet = SHEETS[sheet];
  if (s.key && isKeyTexel(u, v)) return [255, 0, 255, 255];
  const seed = seedOf(s.image);
  const stripe = (u + 2 * v + t) % 5 === 0 ? 60 : 0;
  return [(seed + t * 53 + stripe) % 256, 1 + ((t * 97 + seed * 3 + u) % 250), (seed * 7 + t * 13 + v * 3) % 256, 255];
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}
export function png(width: number, height: number, pixel: (x: number, y: number) => [number, number, number, number]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw.set(pixel(x, y), y * (width * 4 + 1) + 1 + x * 4);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
export function sheetPng(name: SheetName): Buffer {
  const s: Sheet = SHEETS[name];
  const rows = Math.ceil(s.count / s.columns);
  return png(s.columns * s.tileW, rows * s.tileH, (x, y) => {
    const t = Math.floor(y / s.tileH) * s.columns + Math.floor(x / s.tileW);
    return texel(name, t, x % s.tileW, y % s.tileH);
  });
}

export interface Tileset { name: string; sheet: SheetName; firstgid: number; offset?: [number, number]; animations?: { id: number; frames: [number, number][] }[] }
function tilesetXml(t: Tileset): string {
  const s: Sheet = SHEETS[t.sheet];
  const rows = Math.ceil(s.count / s.columns);
  const offset = t.offset ? `  <tileoffset x="${t.offset[0]}" y="${t.offset[1]}"/>\n` : '';
  const key = s.key ? ` trans="${s.key}"` : '';
  const anims = (t.animations ?? []).map((a) => `  <tile id="${a.id}">\n   <animation>\n${a.frames.map(([id, ms]) => `    <frame tileid="${id}" duration="${ms}"/>\n`).join('')}   </animation>\n  </tile>\n`).join('');
  return ` <tileset firstgid="${t.firstgid}" name="${t.name}" tilewidth="${s.tileW}" tileheight="${s.tileH}" tilecount="${s.count}" columns="${s.columns}">\n${offset}  <image source="${s.image}"${key} width="${s.columns * s.tileW}" height="${rows * s.tileH}"/>\n${anims} </tileset>\n`;
}

const le32 = (cells: number[]): Buffer => { const b = Buffer.alloc(cells.length * 4); cells.forEach((c, i) => b.writeUInt32LE(c >>> 0, i * 4)); return b; };
export type Form = 'elements' | 'csv' | 'base64' | 'gzip' | 'zlib' | 'zstd';
const zstd = (b: Buffer): Buffer => (zlib as unknown as { zstdCompressSync(b: Buffer): Buffer }).zstdCompressSync(b);
function dataXml(cells: number[], width: number, form: Form): string {
  if (form === 'elements') return `  <data>\n${cells.map((c) => (c === 0 ? '   <tile/>\n' : `   <tile gid="${c >>> 0}"/>\n`)).join('')}  </data>\n`;
  if (form === 'csv') {
    const rows: string[] = [];
    for (let i = 0; i < cells.length; i += width) rows.push(cells.slice(i, i + width).map((c) => c >>> 0).join(','));
    return `  <data encoding="csv">\n${rows.join(',\n')}\n</data>\n`;
  }
  const raw = le32(cells);
  const packed = form === 'base64' ? raw : form === 'gzip' ? zlib.gzipSync(raw, { level: 9 }) : form === 'zlib' ? zlib.deflateSync(raw, { level: 9 }) : zstd(raw);
  const compression = form === 'base64' ? '' : ` compression="${form}"`;
  return `  <data encoding="base64"${compression}>\n   ${packed.toString('base64')}\n  </data>\n`;
}
interface Layer { name: string; xml: string }
const layerXml = (id: number, l: Layer, w: number, h: number): string => ` <layer id="${id}" name="${l.name}" width="${w}" height="${h}">\n${l.xml} </layer>\n`;
interface MapSpec { orientation: string; width: number; height: number; tileW: number; tileH: number; attrs?: string; infinite?: boolean; tilesets: Tileset[]; layers: Layer[] }
function mapXml(m: MapSpec): Buffer {
  const head = `<?xml version="1.0" encoding="UTF-8"?>\n<map version="1.10" orientation="${m.orientation}" renderorder="right-down" width="${m.width}" height="${m.height}" tilewidth="${m.tileW}" tileheight="${m.tileH}"${m.attrs ?? ''} infinite="${m.infinite ? 1 : 0}" nextlayerid="${m.layers.length + 1}" nextobjectid="1">\n`;
  return Buffer.from(`${head}${m.tilesets.map(tilesetXml).join('')}${m.layers.map((l, i) => layerXml(i + 1, l, m.width, m.height)).join('')}</map>\n`, 'utf8');
}
const layer = (name: string, cells: number[], width: number, form: Form = 'csv'): Layer => ({ name, xml: dataXml(cells, width, form) });
const fill = (w: number, h: number, cell: (x: number, y: number) => number): number[] => Array.from({ length: w * h }, (_, i) => cell(i % w, Math.floor(i / w)));

export interface Want { src: string; flips: number }
export type Cells = Map<string, Want>;
export const at = (cx: number, cy: number): string => `${cx},${cy}`;

export const FORMS: Form[] = ['elements', 'csv', 'base64', 'gzip', 'zlib', 'zstd'];
export const FORMS_SIZE = { w: 40, h: 30 };
export const FORMS_FIRST = { cx: 17, cy: 3 };
function formsCell(x: number, y: number): number {
  const i = y * FORMS_SIZE.w + x;
  const first = FORMS_FIRST.cy * FORMS_SIZE.w + FORMS_FIRST.cx;
  if (i < first) return 0;
  const gid = 1 + ((x * 7 + y * 3) % 16);
  if (i === first) return gid;
  if ((x + y) % 9 === 0) return 0;
  return (gid | COMBOS[(x * 5 + y * 11) % 8]!) >>> 0;
}
export function formsCells(): Cells {
  const out: Cells = new Map();
  fill(FORMS_SIZE.w, FORMS_SIZE.h, formsCell).forEach((c, i) => { if (c) out.set(at(i % FORMS_SIZE.w, Math.floor(i / FORMS_SIZE.w)), { src: `tiles:${(c & 0x0fffffff) - 1}`, flips: c >>> 28 }); });
  return out;
}
export function formsMap(): Buffer {
  const cells = fill(FORMS_SIZE.w, FORMS_SIZE.h, formsCell);
  return mapXml({ orientation: 'orthogonal', width: FORMS_SIZE.w, height: FORMS_SIZE.h, tileW: 16, tileH: 16, tilesets: [{ name: 'tiles', sheet: 'tiles', firstgid: 1 }], layers: FORMS.map((f) => layer(f, cells, FORMS_SIZE.w, f)) });
}
export function lz4Map(): Buffer {
  const m = mapXml({ orientation: 'orthogonal', width: 4, height: 4, tileW: 16, tileH: 16, tilesets: [{ name: 'tiles', sheet: 'tiles', firstgid: 1 }], layers: [layer('packed', fill(4, 4, () => 1), 4, 'zlib')] });
  return Buffer.from(m.toString('utf8').replace('compression="zlib"', 'compression="lz4"'), 'utf8');
}

export const ORDER_SIZE = { w: 8, h: 6 };
export const ORDER_FIRST = { cx: 3, cy: 1 };
export const KEYED = { name: 'stone', key: 'ff00ff' };
function orderSource(x: number, y: number): [SheetName, number] | null {
  const i = y * ORDER_SIZE.w + x;
  if (i < ORDER_FIRST.cy * ORDER_SIZE.w + ORDER_FIRST.cx || (x * y) % 5 === 4) return null;
  return (x + y) % 2 === 0 ? ['grass', (x + 2 * y) % 4] : ['stone', (3 * x + y) % 6];
}
export function orderCells(): Cells {
  const out: Cells = new Map();
  for (let y = 0; y < ORDER_SIZE.h; y++) for (let x = 0; x < ORDER_SIZE.w; x++) { const s = orderSource(x, y); if (s) out.set(at(x, y), { src: `${s[0]}:${s[1]}`, flips: 0 }); }
  return out;
}
export function orderMap(stoneFirst: boolean): Buffer {
  const grass: Tileset = { name: 'grass', sheet: 'grass', firstgid: stoneFirst ? 7 : 1 };
  const stone: Tileset = { name: 'stone', sheet: 'stone', firstgid: stoneFirst ? 1 : 5 };
  const cells = fill(ORDER_SIZE.w, ORDER_SIZE.h, (x, y) => { const s = orderSource(x, y); return s ? (s[0] === 'grass' ? grass : stone).firstgid + s[1] : 0; });
  return mapXml({ orientation: 'orthogonal', width: ORDER_SIZE.w, height: ORDER_SIZE.h, tileW: 16, tileH: 16, tilesets: stoneFirst ? [stone, grass] : [grass, stone], layers: [layer('floor', cells, ORDER_SIZE.w)] });
}

export const CORNER = { cx: -1, cy: -1, gid: 6 };
export function chunkCells(): Cells {
  const out: Cells = new Map([[at(CORNER.cx, CORNER.cy), { src: `tiles:${CORNER.gid - 1}`, flips: 0 }]]);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x + y) % 3 === 0) out.set(at(x, y), { src: `tiles:${(x * 5 + y) % 16}`, flips: 0 });
  return out;
}
export function chunksMap(): Buffer {
  const csv = (cells: number[]): string => { const rows: string[] = []; for (let i = 0; i < 256; i += 16) rows.push(cells.slice(i, i + 16).join(',')); return rows.join(',\n'); };
  const corner = fill(16, 16, (x, y) => (x === 15 && y === 15 ? CORNER.gid : 0));
  const home = fill(16, 16, (x, y) => ((x + y) % 3 === 0 ? 1 + ((x * 5 + y) % 16) : 0));
  const xml = `  <data encoding="csv">\n   <chunk x="-16" y="-16" width="16" height="16">\n${csv(corner)}\n</chunk>\n   <chunk x="0" y="0" width="16" height="16">\n${csv(home)}\n</chunk>\n  </data>\n`;
  return mapXml({ orientation: 'orthogonal', width: 32, height: 32, tileW: 16, tileH: 16, infinite: true, tilesets: [{ name: 'tiles', sheet: 'tiles', firstgid: 1 }], layers: [{ name: 'field', xml }] });
}

export const STAGGER_ODD = [
  { file: [0, 0], flips: 0, cell: [0, 0], center: [0, 0] },
  { file: [0, 1], flips: FLIP_H, cell: [1, 0], center: [32, 16] },
  { file: [1, 1], flips: FLIP_V, cell: [2, -1], center: [96, 16] },
  { file: [0, 2], flips: FLIP_H | FLIP_V, cell: [1, 1], center: [0, 32] },
] as const;
export const STAGGER_EVEN = [
  { file: [0, 0], flips: 0, cell: [0, 0], center: [0, 0] },
  { file: [0, 1], flips: FLIP_H, cell: [0, 1], center: [-32, 16] },
] as const;
export function staggerMap(index: 'odd' | 'even'): Buffer {
  const list: readonly { file: readonly number[]; flips: number }[] = index === 'odd' ? STAGGER_ODD : STAGGER_EVEN;
  const cells = fill(4, 3, (x, y) => { const c = list.find((s) => s.file[0] === x && s.file[1] === y); return c ? (1 | c.flips) >>> 0 : 0; });
  return mapXml({ orientation: 'staggered', width: 4, height: 3, tileW: 64, tileH: 32, attrs: ` staggeraxis="y" staggerindex="${index}"`, tilesets: [{ name: 'iso', sheet: 'iso', firstgid: 1 }], layers: [layer('ground', cells, 4)] });
}

export const HEX_POINTY = { tile: [60, 60], side: 30, orient: 'pointy', offset: 'odd', cell: [60, 60], file: [1, 1], center: [90, 45] } as const;
export const HEX_FLAT = { tile: [18, 12], side: 6, orient: 'flat', offset: 'odd', cell: [16, 12], draw: [18, 12], file: [1, 0], center: [12, 6] } as const;
export const SWAPPED_FIRST = { cx: 1, cy: 0 };
export const TURNED = [{ cx: 2, cy: 1 }, { cx: 0, cy: 2 }];
function hexMap(axis: 'x' | 'y', tile: readonly [number, number], side: number, sheet: SheetName, turned = false): Buffer {
  const cells = fill(3, 3, (x, y) => (turned && TURNED.some((t) => t.cx === x && t.cy === y) ? (1 | TURN_120) >>> 0 : 1 + ((x + y) % 2)));
  return mapXml({ orientation: 'hexagonal', width: 3, height: 3, tileW: tile[0], tileH: tile[1], attrs: ` hexsidelength="${side}" staggeraxis="${axis}" staggerindex="odd"`, tilesets: [{ name: 'hex', sheet, firstgid: 1 }], layers: [layer('board', cells, 3)] });
}
export const hexPointyMap = (): Buffer => hexMap('y', HEX_POINTY.tile, HEX_POINTY.side, 'hex60');
export const hexFlatMap = (): Buffer => hexMap('x', HEX_FLAT.tile, HEX_FLAT.side, 'hex18');
export const hexTurnedMap = (): Buffer => hexMap('y', HEX_POINTY.tile, HEX_POINTY.side, 'hex60', true);
export const SKEWED = 'oblique';
export function skewedMap(): Buffer {
  return mapXml({ orientation: SKEWED, width: 4, height: 4, tileW: 16, tileH: 16, attrs: ' skewx="8" skewy="0"', tilesets: [{ name: 'tiles', sheet: 'tiles', firstgid: 1 }], layers: [layer('ground', fill(4, 4, () => 1), 4)] });
}

export const TALL_ISO = { set: 'walls', draw: [64, 64], anchor: [0.5, 0.75], grid: [64, 32], cell: [1, 2] } as const;
export const TALL_SQUARE = { set: 'trees', draw: [16, 32], anchor: [0.5, 0.75], grid: [16, 16], cell: [2, 3] } as const;
export const TALL_OFFSET = { set: 'posts', draw: [16, 32], anchor: [0.5, 0.5], offset: [0, 8], grid: [16, 16], cell: [4, 1] } as const;
export const MIXED = { layer: 'mixed', sizes: [[16, 32], [32, 32]] } as const;
export function tallIsoMap(): Buffer {
  const cells = fill(4, 4, (x, y) => ((x + y) % 2 === 1 || (x === TALL_ISO.cell[0] && y === TALL_ISO.cell[1]) ? 1 + (x % 2) : 0));
  return mapXml({ orientation: 'isometric', width: 4, height: 4, tileW: 64, tileH: 32, tilesets: [{ name: 'wall', sheet: 'wall', firstgid: 1 }], layers: [layer(TALL_ISO.set, cells, 4)] });
}
export function tallSquareMap(): Buffer {
  const trees = fill(6, 4, (x, y) => (x === TALL_SQUARE.cell[0] && y === TALL_SQUARE.cell[1]) || (x + y) % 4 === 0 ? 1 + (x % 4) : 0);
  const posts = fill(6, 4, (x, y) => (x === TALL_OFFSET.cell[0] && y === TALL_OFFSET.cell[1]) || (x + 2 * y) % 5 === 0 ? 5 + (y % 4) : 0);
  return mapXml({
    orientation: 'orthogonal', width: 6, height: 4, tileW: 16, tileH: 16,
    tilesets: [{ name: 'tree', sheet: 'tree', firstgid: 1 }, { name: 'post', sheet: 'tree', firstgid: 5, offset: [TALL_OFFSET.offset[0], TALL_OFFSET.offset[1]] }],
    layers: [layer(TALL_SQUARE.set, trees, 6), layer(TALL_OFFSET.set, posts, 6)],
  });
}
export function mixedMap(): Buffer {
  const cells = fill(6, 4, (x, y) => ((x + y) % 3 === 0 ? 1 + (x % 4) : (x + y) % 3 === 1 ? 5 + (y % 2) : 0));
  return mapXml({ orientation: 'orthogonal', width: 6, height: 4, tileW: 16, tileH: 16, tilesets: [{ name: 'tree', sheet: 'tree', firstgid: 1 }, { name: 'rock', sheet: 'rock', firstgid: 5 }], layers: [layer(MIXED.layer, cells, 6)] });
}

export const FLAME = { set: 'flame', layer: 'hearth', tile: 11, gid: 12, cell: [2, 1], frames: [[5, 200], [2, 100], [7, 100], [0, 400]] as [number, number][], cells: [5, 5, 2, 7, 0, 0, 0, 0], rate: 10, times: [[0, 5], [250, 2], [350, 7], [750, 0]] as [number, number][] };
export const TOO_MANY = { frames: [[5, 1], [2, 999]] as [number, number][], count: 1000 };
function flameMap(frames: [number, number][]): Buffer {
  const cells = fill(4, 4, (x, y) => (x === FLAME.cell[0] && y === FLAME.cell[1] ? FLAME.gid : x === 0 && y === 0 ? 4 : 0));
  return mapXml({ orientation: 'orthogonal', width: 4, height: 4, tileW: 16, tileH: 16, tilesets: [{ name: FLAME.set, sheet: 'tiles', firstgid: 1, animations: [{ id: FLAME.tile, frames }] }], layers: [layer(FLAME.layer, cells, 4)] });
}
export const flameMapOf = (): Buffer => flameMap(FLAME.frames);
export const tooManyMap = (): Buffer => flameMap(TOO_MANY.frames);

export interface Fixture { file: string; bytes: () => Buffer; images: SheetName[]; ends: 'done' | 'refused' }
export const FIXTURES: Fixture[] = [
  { file: 'forms.tmx', bytes: formsMap, images: ['tiles'], ends: 'done' },
  { file: 'lz4.tmx', bytes: lz4Map, images: ['tiles'], ends: 'refused' },
  { file: 'order-grass-first.tmx', bytes: () => orderMap(false), images: ['grass', 'stone'], ends: 'done' },
  { file: 'order-stone-first.tmx', bytes: () => orderMap(true), images: ['grass', 'stone'], ends: 'done' },
  { file: 'chunks.tmx', bytes: chunksMap, images: ['tiles'], ends: 'done' },
  { file: 'stagger-odd.tmx', bytes: () => staggerMap('odd'), images: ['iso'], ends: 'done' },
  { file: 'stagger-even.tmx', bytes: () => staggerMap('even'), images: ['iso'], ends: 'done' },
  { file: 'hex-pointy.tmx', bytes: hexPointyMap, images: ['hex60'], ends: 'done' },
  { file: 'hex-flat.tmx', bytes: hexFlatMap, images: ['hex18'], ends: 'done' },
  { file: 'hex-turned.tmx', bytes: hexTurnedMap, images: ['hex60'], ends: 'refused' },
  { file: 'skewed.tmx', bytes: skewedMap, images: ['tiles'], ends: 'refused' },
  { file: 'tall-iso.tmx', bytes: tallIsoMap, images: ['wall'], ends: 'done' },
  { file: 'tall-square.tmx', bytes: tallSquareMap, images: ['tree'], ends: 'done' },
  { file: 'mixed.tmx', bytes: mixedMap, images: ['tree', 'rock'], ends: 'refused' },
  { file: 'flame.tmx', bytes: flameMapOf, images: ['tiles'], ends: 'done' },
  { file: 'flame-1000.tmx', bytes: tooManyMap, images: ['tiles'], ends: 'refused' },
];
export const fixture = (file: string): Fixture => FIXTURES.find((f) => f.file === file)!;

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2];
  if (!dir) {
    process.stderr.write('usage: node tests/acceptance/2388/fixtures.ts <folder>\n');
    process.exitCode = 2;
  } else {
    mkdirSync(dir, { recursive: true });
    const files: [string, Buffer][] = [...FIXTURES.map((f): [string, Buffer] => [f.file, f.bytes()]), ...(Object.keys(SHEETS) as SheetName[]).map((s): [string, Buffer] => [SHEETS[s].image, sheetPng(s)])];
    for (const [name, bytes] of files) {
      writeFileSync(join(dir, name), bytes);
      process.stdout.write(`${sha256(bytes)}  ${bytes.length}  ${name}\n`);
    }
  }
}
