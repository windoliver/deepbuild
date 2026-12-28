import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

export const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');

export const FLIP_H = 0x80000000;
export const FLIP_V = 0x40000000;
export const TURN = 0x20000000;
export const WIDTH = 40;
export const HEIGHT = 30;
export const TILE = 16;
export const COLUMNS = 8;
export const TILE_COUNT = 32;
export const TILES_SOURCE = 'tiles.png';
export const LAYERS = ['Ground', 'Top'] as const;
export type LayerName = (typeof LAYERS)[number];
export const FIRST_FLIPPED = { layer: 'Ground' as LayerName, cx: 13, cy: 2 };
export const SCRIPT_PROPERTY = 'on_enter';
export const SCRIPT_CALL = 'open_door';
export const SCRIPT_TEXT = `tiled.trigger('${SCRIPT_CALL}')`;

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
  return Buffer.concat([head, data, crc]);
}
export function rgbaPng(width: number, height: number, pixel: (x: number, y: number) => [number, number, number, number]): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 4);
    for (let x = 0; x < width; x++) raw.set(pixel(x, y), row + 1 + x * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 0 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
export const tileColor = (k: number): [number, number, number, number] => [(k * 37) % 256, (k * 91 + 40) % 256, (k * 53 + 90) % 256, 255];
export function tilesPng(): Buffer {
  return rgbaPng(COLUMNS * TILE, (TILE_COUNT / COLUMNS) * TILE, (x, y) => {
    const k = Math.floor(y / TILE) * COLUMNS + Math.floor(x / TILE);
    return x % TILE === 0 && y % TILE === 0 ? [255, 255, 255, 255] : tileColor(k);
  });
}

const BITS = [0, FLIP_H, FLIP_V, FLIP_H | FLIP_V, TURN, FLIP_H | TURN, FLIP_V | TURN, FLIP_H | FLIP_V | TURN];
function groundGid(x: number, y: number): number {
  const gid = 1 + ((x + 3 * y) % TILE_COUNT);
  const after = y > FIRST_FLIPPED.cy || (y === FIRST_FLIPPED.cy && x >= FIRST_FLIPPED.cx);
  const flips = (x + y) % 3 === 0 && after ? BITS[(x * 5 + y * 3) % 8]! : 0;
  return (gid | flips) >>> 0;
}
function topGid(x: number, y: number): number {
  if ((x * y) % 7 !== 1) return 0;
  return ((1 + ((x * 2 + y) % TILE_COUNT)) | BITS[(x + y * 2) % 8]!) >>> 0;
}
export const GID: Record<LayerName, (x: number, y: number) => number> = { Ground: groundGid, Top: topGid };

export type Cells = Map<string, number>;
export const at = (cx: number, cy: number): string => `${cx},${cy}`;
export function expectedCells(layer: LayerName): Cells {
  const cells: Cells = new Map();
  for (let cy = 0; cy < HEIGHT; cy++) for (let cx = 0; cx < WIDTH; cx++) cells.set(at(cx, cy), GID[layer](cx, cy) | 0);
  return cells;
}
export function expectedTable(layer: LayerName): Buffer {
  const lines = ['cx,cy,cell'];
  for (let cy = 0; cy < HEIGHT; cy++) for (let cx = 0; cx < WIDTH; cx++) lines.push(`${cx},${cy},${GID[layer](cx, cy) | 0}`);
  return Buffer.from(`${lines.join('\n')}\n`, 'utf8');
}

function csvData(layer: LayerName): string {
  const rows: string[] = [];
  for (let y = 0; y < HEIGHT; y++) rows.push(Array.from({ length: WIDTH }, (_, x) => String(GID[layer](x, y))).join(','));
  return rows.join(',\n');
}
function zlibData(layer: LayerName): string {
  const b = Buffer.alloc(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) b.writeUInt32LE(GID[layer](x, y), (y * WIDTH + x) * 4);
  return deflateSync(b, { level: 0 }).toString('base64');
}
function tmx(properties: string): Buffer {
  return Buffer.from([
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<map version="1.10" tiledversion="1.10.2" orientation="orthogonal" renderorder="right-down" width="${WIDTH}" height="${HEIGHT}" tilewidth="${TILE}" tileheight="${TILE}" infinite="0" nextlayerid="4" nextobjectid="3">`,
    ...(properties ? [properties] : []),
    ` <tileset firstgid="1" name="tiles" tilewidth="${TILE}" tileheight="${TILE}" tilecount="${TILE_COUNT}" columns="${COLUMNS}">`,
    `  <image source="${TILES_SOURCE}" width="${COLUMNS * TILE}" height="${(TILE_COUNT / COLUMNS) * TILE}"/>`,
    ' </tileset>',
    ` <layer id="1" name="Ground" width="${WIDTH}" height="${HEIGHT}">`,
    '  <data encoding="csv">',
    csvData('Ground'),
    '</data>',
    ' </layer>',
    ` <layer id="2" name="Top" width="${WIDTH}" height="${HEIGHT}">`,
    '  <data encoding="base64" compression="zlib">',
    `   ${zlibData('Top')}`,
    '  </data>',
    ' </layer>',
    ' <objectgroup id="3" name="Things">',
    '  <object id="1" name="door" x="64" y="32" width="16" height="16"/>',
    '  <object id="2" name="spawn" x="320" y="240"/>',
    ' </objectgroup>',
    '</map>',
    '',
  ].join('\n'), 'utf8');
}
export const mapTmx = (): Buffer => tmx('');
export const scriptTmx = (): Buffer => tmx(` <properties>\n  <property name="${SCRIPT_PROPERTY}" value="${SCRIPT_TEXT.replaceAll("'", '&apos;')}"/>\n </properties>`);

export const MISSING_IMAGE = '../../examples/isometric_grass_and_water_typo.png';
export const PRESENT_IMAGE = '../../examples/isometric_grass_and_water.png';
export const MISSING_TILE = { cx: 17, cy: 9, gid: 23, id: 22 };
export function missingImageTmx(): Buffer {
  const rows: string[] = [];
  for (let y = 0; y < 25; y++) rows.push(Array.from({ length: 25 }, (_, x) => (x === MISSING_TILE.cx && y === MISSING_TILE.cy ? String(MISSING_TILE.gid) : '0')).join(','));
  return Buffer.from([
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<map version="1.10" tiledversion="1.10.2" orientation="isometric" renderorder="right-down" width="25" height="25" tilewidth="64" tileheight="32" infinite="0" nextlayerid="2" nextobjectid="1">',
    ' <tileset firstgid="1" name="isometric_grass_and_water" tilewidth="64" tileheight="64" tilecount="24" columns="4">',
    `  <image source="${MISSING_IMAGE}" width="256" height="384"/>`,
    ' </tileset>',
    ' <layer id="1" name="Ground" width="25" height="25">',
    '  <data encoding="csv">',
    rows.join(',\n'),
    '</data>',
    ' </layer>',
    '</map>',
    '',
  ].join('\n'), 'utf8');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2];
  if (!dir) throw Error('give a folder: node tests/acceptance/515/fixtures.ts <folder>');
  mkdirSync(dir, { recursive: true });
  const files: Record<string, Buffer> = {
    'map.tmx': mapTmx(), [TILES_SOURCE]: tilesPng(), 'Ground.table.csv': expectedTable('Ground'), 'Top.table.csv': expectedTable('Top'),
    'script.tmx': scriptTmx(), 'missing-image.tmx': missingImageTmx(),
  };
  for (const [name, bytes] of Object.entries(files)) {
    writeFileSync(join(dir, name), bytes);
    process.stdout.write(`${sha256(bytes)}  ${name}\n`);
  }
}
