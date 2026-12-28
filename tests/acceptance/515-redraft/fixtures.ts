import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

export const FLIP_H = 0x80000000;
export const FLIP_V = 0x40000000;
export const FLIP_D = 0x20000000;
const COMBOS = [0, FLIP_H, FLIP_V, FLIP_D, FLIP_H | FLIP_V, FLIP_H | FLIP_D, FLIP_V | FLIP_D, FLIP_H | FLIP_V | FLIP_D];

export const WIDTH = 40;
export const HEIGHT = 30;
export const TILE = 16;
export const LAYERS = ['ground', 'top'] as const;
export type LayerName = (typeof LAYERS)[number];
export const FIRST_FLIPPED = { layer: 'ground' as LayerName, cx: 13, cy: 5 };
export const SCRIPT_PROPERTY = { name: 'onEnter', value: "tiled.trigger('door-515')" };

export interface Tileset { name: string; firstgid: number; count: number; columns: number; image: string; width: number; height: number }
export const TILESETS: Tileset[] = [
  { name: 'ground', firstgid: 1, count: 16, columns: 4, image: 'ground.png', width: 64, height: 64 },
  { name: 'props', firstgid: 17, count: 8, columns: 4, image: 'props.png', width: 64, height: 32 },
];

function groundCell(x: number, y: number): number {
  const gid = 1 + ((x * 7 + y * 3) % 16);
  const at = y * WIDTH + x;
  const first = FIRST_FLIPPED.cy * WIDTH + FIRST_FLIPPED.cx;
  if (at < first) return gid;
  if (at === first) return (gid | FLIP_H) >>> 0;
  return (gid | COMBOS[(x * 5 + y * 11) % 8]!) >>> 0;
}
function topCell(x: number, y: number): number {
  if ((x + 2 * y) % 5 !== 0) return 0;
  const gid = 17 + ((x + y + 5) % 8);
  if (y * WIDTH + x <= FIRST_FLIPPED.cy * WIDTH + FIRST_FLIPPED.cx) return gid;
  return (gid | COMBOS[(x * 3 + y + 1) % 8]!) >>> 0;
}

export function grid(layer: LayerName, w = WIDTH, h = HEIGHT): number[][] {
  const cell = layer === 'ground' ? groundCell : topCell;
  return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => cell(x, y)));
}
export const asI32 = (raw: number): number => raw | 0;
export function expectedTable(layer: LayerName): number[][] {
  return grid(layer).map((row) => row.map(asI32));
}

function tilesetXml(t: Tileset): string {
  return ` <tileset firstgid="${t.firstgid}" name="${t.name}" tilewidth="${TILE}" tileheight="${TILE}" tilecount="${t.count}" columns="${t.columns}">\n  <image source="${t.image}" width="${t.width}" height="${t.height}"/>\n </tileset>\n`;
}
function layerXml(id: number, name: string, cells: number[][]): string {
  const rows = cells.map((r, i) => `${r.join(',')}${i < cells.length - 1 ? ',' : ''}`).join('\n');
  return ` <layer id="${id}" name="${name}" width="${cells[0]!.length}" height="${cells.length}">\n  <data encoding="csv">\n${rows}\n</data>\n </layer>\n`;
}
function mapXml(w: number, h: number, tilesets: Tileset[], layers: [string, number[][]][], properties = ''): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<map version="1.10" tiledversion="1.10.2" orientation="orthogonal" renderorder="right-down" width="${w}" height="${h}" tilewidth="${TILE}" tileheight="${TILE}" infinite="0" nextlayerid="${layers.length + 1}" nextobjectid="1">\n${properties}${tilesets.map(tilesetXml).join('')}${layers.map(([n, c], i) => layerXml(i + 1, n, c)).join('')}</map>\n`;
}

export function flipsMap(): Buffer {
  return Buffer.from(mapXml(WIDTH, HEIGHT, TILESETS, LAYERS.map((l) => [l, grid(l)])), 'utf8');
}
export const SCRIPT_SIZE = { w: 8, h: 6 };
export function scriptMap(): Buffer {
  const props = ` <properties>\n  <property name="${SCRIPT_PROPERTY.name}" value="${SCRIPT_PROPERTY.value.replace(/'/g, '&apos;')}"/>\n </properties>\n`;
  return Buffer.from(mapXml(SCRIPT_SIZE.w, SCRIPT_SIZE.h, [TILESETS[0]!], [['ground', grid('ground', SCRIPT_SIZE.w, SCRIPT_SIZE.h)]], props), 'utf8');
}
export function expectedScriptTable(): number[][] {
  return grid('ground', SCRIPT_SIZE.w, SCRIPT_SIZE.h).map((row) => row.map(asI32));
}

export const MISSING_SIZE = { w: 6, h: 4 };
export const MISSING_IMAGE = 'gone.png';
export const FIRST_MISSING = { layer: 'floor', cx: 2, cy: 1, gid: 19 };
export function missingMap(): Buffer {
  const cells = Array.from({ length: MISSING_SIZE.h }, (_, y) => Array.from({ length: MISSING_SIZE.w }, (_, x) => (y * MISSING_SIZE.w + x === FIRST_MISSING.cy * MISSING_SIZE.w + FIRST_MISSING.cx ? FIRST_MISSING.gid : 1 + ((x + y) % 16))));
  cells[3]![5] = 23;
  const props = { ...TILESETS[1]!, image: MISSING_IMAGE };
  return Buffer.from(mapXml(MISSING_SIZE.w, MISSING_SIZE.h, [TILESETS[0]!, props], [[FIRST_MISSING.layer, cells]]), 'utf8');
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}
export function png(width: number, height: number, pixel: (x: number, y: number) => [number, number, number, number]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 4 + 1);
    for (let x = 0; x < width; x++) raw.set(pixel(x, y), row + 1 + x * 4);
  }
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
export function tilesetImage(t: Tileset, level: 'stored' | 'fresh' = 'stored'): Buffer {
  const shade = level === 'stored' ? 0 : 1;
  return png(t.width, t.height, (x, y) => {
    const tile = Math.floor(y / TILE) * t.columns + Math.floor(x / TILE);
    const edge = x % TILE === 0 || y % TILE === 0;
    return edge ? [shade, 0, 0, 255] : [(t.firstgid + tile) * 9 % 256, tile * 37 % 256, t.name === 'ground' ? 80 : 200, 255];
  });
}

export interface Fixtures { [file: string]: Buffer }
export function allFixtures(): Fixtures {
  return {
    'flips.tmx': flipsMap(),
    'script.tmx': scriptMap(),
    'missing.tmx': missingMap(),
    'ground.png': tilesetImage(TILESETS[0]!),
    'props.png': tilesetImage(TILESETS[1]!),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2];
  if (!dir) {
    process.stderr.write('usage: node tests/acceptance/515-redraft/fixtures.ts <folder>\n');
    process.exitCode = 2;
  } else {
    mkdirSync(dir, { recursive: true });
    for (const [name, bytes] of Object.entries(allFixtures())) {
      writeFileSync(join(dir, name), bytes);
      process.stdout.write(`${sha256(bytes)}  ${bytes.length}  ${name}\n`);
    }
  }
}
