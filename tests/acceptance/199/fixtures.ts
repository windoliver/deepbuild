import { once } from 'node:events';
import { closeSync, openSync, writeSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { crc32, createDeflate } from 'node:zlib';
import { encodePng } from '../2017/helpers.ts';
import type { V3 } from './formula.ts';
import { gridMesh, meshGlb } from './glb.ts';

export const LAND = { side: 16_385, spacing: 4, half: 32_768, range: [-700, 700] as [number, number] };
const WAVES = [{ a: 600, px: 3000, pz: 2500 }, { a: 40, px: 180, pz: 150 }, { a: 3, px: 23, pz: 19 }];
const quantized = (h: number): number => Math.round(((h - LAND.range[0]) / (LAND.range[1] - LAND.range[0])) * 65535);
const metres = (v: number): number => LAND.range[0] + (v / 65535) * (LAND.range[1] - LAND.range[0]);
const field = (x: number, z: number): number => WAVES.reduce((sum, w) => sum + Math.sin(x / w.px) * (w.a * Math.cos(z / w.pz)), 0);
export const landHeight = (x: number, z: number): number => metres(quantized(field(x, z)));

function pngChunk(kind: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(kind, 4, 'latin1');
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

export async function writeHeightmap(path: string): Promise<void> {
  const n = LAND.side;
  const along = (period: number, wave: (v: number) => number): Float64Array => Float64Array.from({ length: n }, (_, i) => wave((-LAND.half + i * LAND.spacing) / period));
  const xs = WAVES.map((w) => along(w.px, Math.sin));
  const zs = WAVES.map((w) => along(w.pz, Math.cos));
  const fd = openSync(path, 'w');
  try {
    const head = Buffer.alloc(13);
    head.writeUInt32BE(n, 0);
    head.writeUInt32BE(n, 4);
    head.set([16, 0, 0, 0, 0], 8);
    writeSync(fd, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    writeSync(fd, pngChunk('IHDR', head));
    const deflate = createDeflate({ level: 1 });
    const written = (async (): Promise<void> => { for await (const part of deflate) writeSync(fd, pngChunk('IDAT', part as Buffer)); })();
    let above = new Uint8Array(n * 2);
    for (let r = 0; r < n; r++) {
      const raw = new Uint8Array(n * 2);
      const [z0, z1, z2] = [WAVES[0]!.a * zs[0]![r]!, WAVES[1]!.a * zs[1]![r]!, WAVES[2]!.a * zs[2]![r]!];
      for (let c = 0; c < n; c++) {
        const v = quantized(xs[0]![c]! * z0 + xs[1]![c]! * z1 + xs[2]![c]! * z2);
        raw[c * 2] = v >> 8;
        raw[c * 2 + 1] = v & 255;
      }
      const row = Buffer.alloc(1 + n * 2);
      row[0] = 2;
      for (let i = 0; i < raw.length; i++) row[i + 1] = (raw[i]! - above[i]!) & 255;
      above = raw;
      if (!deflate.write(row)) await once(deflate, 'drain');
    }
    deflate.end();
    await written;
    writeSync(fd, pngChunk('IEND', new Uint8Array(0)));
  } finally { closeSync(fd); }
}

export const SCAN = { points: 50_000_000, across: 7072, step: 0.05 };
export const scanAt = (i: number): V3 => {
  const [x, z] = [(i % SCAN.across) * SCAN.step, Math.floor(i / SCAN.across) * SCAN.step];
  return [x, 3 * Math.sin(x / 7) * Math.cos(z / 5), z];
};
export const SCAN_SPAN = { x: (SCAN.across - 1) * SCAN.step, z: Math.floor((SCAN.points - 1) / SCAN.across) * SCAN.step };
export function writeScan(path: string): void {
  const fd = openSync(path, 'w');
  try {
    writeSync(fd, `ply\nformat binary_little_endian 1.0\nelement vertex ${SCAN.points}\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n`);
    const block = 1_000_000;
    const bytes = Buffer.alloc(block * 15);
    for (let from = 0; from < SCAN.points; from += block) {
      for (let k = 0; k < block; k++) {
        const [x, y, z] = scanAt(from + k);
        const o = k * 15;
        bytes.writeFloatLE(x, o);
        bytes.writeFloatLE(y, o + 4);
        bytes.writeFloatLE(z, o + 8);
        bytes[o + 12] = 96 + Math.round(y * 20);
        bytes[o + 13] = 150;
        bytes[o + 14] = (from + k) % 251;
      }
      writeSync(fd, bytes);
    }
  } finally { closeSync(fd); }
}

export const FOOT = 1200 / 3937;
export const SURVEY = { easting: 1_968_500, northing: 13_779_500, points: 101, apart: 0.01, eastingM: 600_000, northingM: 4_200_000, endToEnd: 0.3048006 };
const WKT = 'PROJCS["NAD83 / Texas South Central (ftUS)",GEOGCS["NAD83",DATUM["North_American_Datum_1983",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],'
  + 'PROJECTION["Lambert_Conformal_Conic_2SP"],PARAMETER["latitude_of_origin",27.8333333333333],PARAMETER["central_meridian",-99],PARAMETER["standard_parallel_1",30.2833333333333],PARAMETER["standard_parallel_2",28.3833333333333],'
  + 'PARAMETER["false_easting",1968500],PARAMETER["false_northing",13123333.333],UNIT["US survey foot",0.304800609601219,AUTHORITY["EPSG","9003"]],AXIS["Easting",EAST],AXIS["Northing",NORTH],AUTHORITY["EPSG","2278"]]';
export function surveyLas(): Buffer {
  const wkt = Buffer.from(`${WKT}\0`, 'latin1');
  const [headerSize, vlrHead, record] = [375, 54, 30];
  const offset = headerSize + vlrHead + wkt.length;
  const out = Buffer.alloc(offset + SURVEY.points * record);
  out.write('LASF', 0, 'latin1');
  out.writeUInt16LE(17, 6);
  out[24] = 1;
  out[25] = 4;
  out.write('deepbuild acceptance 199', 58, 'latin1');
  out.writeUInt16LE(1, 90);
  out.writeUInt16LE(2026, 92);
  out.writeUInt16LE(headerSize, 94);
  out.writeUInt32LE(offset, 96);
  out.writeUInt32LE(1, 100);
  out[104] = 6;
  out.writeUInt16LE(record, 105);
  [SURVEY.apart, SURVEY.apart, SURVEY.apart, SURVEY.easting, SURVEY.northing, 0].forEach((v, i) => out.writeDoubleLE(v, 131 + i * 8));
  [SURVEY.easting + SURVEY.apart * (SURVEY.points - 1), SURVEY.easting, SURVEY.northing, SURVEY.northing, 0, 0].forEach((v, i) => out.writeDoubleLE(v, 179 + i * 8));
  out.writeBigUInt64LE(BigInt(SURVEY.points), 247);
  out.writeBigUInt64LE(BigInt(SURVEY.points), 255);
  out.write('LASF_Projection', headerSize + 2, 'latin1');
  out.writeUInt16LE(2112, headerSize + 18);
  out.writeUInt16LE(wkt.length, headerSize + 20);
  wkt.copy(out, headerSize + vlrHead);
  for (let i = 0; i < SURVEY.points; i++) {
    const o = offset + i * record;
    out.writeInt32LE(i, o);
    out.writeUInt16LE(1000, o + 12);
    out[o + 14] = 0x11;
    out[o + 16] = 2;
    out.writeDoubleLE(i, o + 22);
  }
  return out;
}

export const PACKED = { bits: 0x00ff8000, color: [255, 128, 0] as [number, number, number], point: 2, at: [2, 0, 0] as V3 };
export function packedPcd(): Buffer {
  const rows = 4;
  const head = Buffer.from(`# .PCD v0.7 - Point Cloud Data file format\nVERSION 0.7\nFIELDS x y z rgb\nSIZE 4 4 4 4\nTYPE F F F F\nCOUNT 1 1 1 1\nWIDTH ${rows}\nHEIGHT 1\nVIEWPOINT 0 0 0 1 0 0 0\nPOINTS ${rows}\nDATA binary\n`, 'latin1');
  const body = Buffer.alloc(rows * 16);
  for (let i = 0; i < rows; i++) {
    body.writeFloatLE(i, i * 16);
    body.writeUInt32LE(i === PACKED.point ? PACKED.bits : 0x00ffffff, i * 16 + 12);
  }
  return Buffer.concat([head, body]);
}

export const REGION = { center: [40, -105] as [number, number], radius: 500 };
export const MAP_COLOR: [number, number, number] = [230, 20, 200];
const A = 6378137;
const E2 = 6.69437999014e-3;
function enuToEcef([lat, lon]: [number, number]): number[] {
  const [phi, lam] = [(lat * Math.PI) / 180, (lon * Math.PI) / 180];
  const n = A / Math.sqrt(1 - E2 * Math.sin(phi) ** 2);
  return [
    -Math.sin(lam), Math.cos(lam), 0, 0,
    -Math.sin(phi) * Math.cos(lam), -Math.sin(phi) * Math.sin(lam), Math.cos(phi), 0,
    Math.cos(phi) * Math.cos(lam), Math.cos(phi) * Math.sin(lam), Math.sin(phi), 0,
    n * Math.cos(phi) * Math.cos(lam), n * Math.cos(phi) * Math.sin(lam), n * (1 - E2) * Math.sin(phi), 1,
  ];
}
function b3dm(glb: Buffer): Buffer {
  const table = Buffer.from('{"BATCH_LENGTH":0}      ', 'latin1');
  const body = Buffer.alloc(Math.ceil(glb.length / 8) * 8);
  glb.copy(body);
  const head = Buffer.alloc(28);
  head.write('b3dm', 0, 'latin1');
  head.writeUInt32LE(1, 4);
  head.writeUInt32LE(28 + table.length + body.length, 8);
  head.writeUInt32LE(table.length, 12);
  return Buffer.concat([head, table, body]);
}
interface Patch { east: [number, number]; north: [number, number]; up: number; mapped?: boolean }
function patchTile(p: Patch): Buffer {
  const mesh = gridMesh([p.east[0], -p.north[1]], [p.east[1], -p.north[0]], 4, () => p.up);
  const texture = p.mapped ? encodePng({ width: 2, height: 2, rgba: Uint8Array.from([0, 1, 2, 3].flatMap(() => [...MAP_COLOR, 255])) }) : undefined;
  return b3dm(meshGlb({ ...mesh, ...(texture ? { texturePng: texture } : {}) }));
}
const box = (p: Patch, more = 0): { box: number[] } => ({
  box: [(p.east[0] + p.east[1]) / 2, (p.north[0] + p.north[1]) / 2, p.up, (p.east[1] - p.east[0]) / 2 + more, 0, 0, 0, (p.north[1] - p.north[0]) / 2 + more, 0, 0, 0, 10],
});

export const TILES = { half: 200, errors: [64, 16, 4] as const, inside: 4, level1Up: 2, outside: 'l1_outside.b3dm', fine: 'l2_', added: 'l1_1.b3dm', stated: 1, measured: 8 };
export interface Tileset { files: Record<string, Buffer>; kept: string[] }
const quarters = (): Patch[] => [0, 1, 2, 3].map((q) => {
  const [e, n] = [(q % 2) * TILES.half - TILES.half, (q >> 1) * TILES.half - TILES.half];
  return { east: [e, e + TILES.half], north: [n, n + TILES.half], up: TILES.level1Up };
});
export function threeLevelTileset(refineAdd = false): Tileset {
  const rootPatch: Patch = { east: [-TILES.half, TILES.half], north: [-TILES.half, TILES.half], up: 0, mapped: true };
  const far: Patch = { east: [5000, 5200], north: [-100, 100], up: TILES.level1Up };
  const files: Record<string, Buffer> = { 'root.b3dm': patchTile(rootPatch), [TILES.outside]: patchTile(far) };
  const level1 = quarters().map((patch, q) => {
    files[`l1_${q}.b3dm`] = patchTile(patch);
    files[`${TILES.fine}${q}.b3dm`] = patchTile({ ...patch, up: TILES.level1Up + 1 });
    return {
      boundingVolume: box(patch), geometricError: TILES.errors[1], content: { uri: `l1_${q}.b3dm` }, ...(refineAdd && q === 1 ? { refine: 'ADD' } : {}),
      children: [{ boundingVolume: box(patch), geometricError: TILES.errors[2], content: { uri: `${TILES.fine}${q}.b3dm` } }],
    };
  });
  const tileset = {
    asset: { version: '1.0' }, geometricError: TILES.errors[0],
    root: {
      transform: enuToEcef(REGION.center), boundingVolume: { box: [2500, 0, 0, 2700, 0, 0, 0, TILES.half, 0, 0, 0, 10] }, geometricError: TILES.errors[0], refine: 'REPLACE', content: { uri: 'root.b3dm' },
      children: [...level1, { boundingVolume: box(far), geometricError: TILES.errors[1], content: { uri: TILES.outside } }],
    },
  };
  files['tileset.json'] = Buffer.from(JSON.stringify(tileset), 'utf8');
  return { files, kept: ['root.b3dm', 'l1_0.b3dm', 'l1_1.b3dm', 'l1_2.b3dm', 'l1_3.b3dm'] };
}
export function understatedTileset(): Tileset {
  const whole: Patch = { east: [-TILES.half, TILES.half], north: [-TILES.half, TILES.half], up: 0 };
  const files: Record<string, Buffer> = { 'root.b3dm': patchTile({ ...whole, up: TILES.measured }), 'leaf.b3dm': patchTile(whole) };
  const tileset = {
    asset: { version: '1.0' }, geometricError: TILES.stated,
    root: {
      transform: enuToEcef(REGION.center), boundingVolume: box(whole, 0), geometricError: TILES.stated, refine: 'REPLACE', content: { uri: 'root.b3dm' },
      children: [{ boundingVolume: box(whole), geometricError: 0, content: { uri: 'leaf.b3dm' } }],
    },
  };
  files['tileset.json'] = Buffer.from(JSON.stringify(tileset), 'utf8');
  return { files, kept: ['root.b3dm', 'leaf.b3dm'] };
}

export interface Served { url: string; fetched: Map<string, number>; server: Server }
export async function serve(set: Tileset): Promise<Served> {
  const fetched = new Map<string, number>();
  const server = createServer((req, res) => {
    const name = (req.url ?? '/').split('?')[0]!.slice(1);
    const file = set.files[name];
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    if (req.method === 'GET' && (!range || Number(range[1]) === 0)) fetched.set(name, (fetched.get(name) ?? 0) + 1);
    if (!file) { res.writeHead(404).end(); return; }
    if (range) {
      const [from, to] = [Number(range[1]), range[2] ? Math.min(Number(range[2]), file.length - 1) : file.length - 1];
      res.writeHead(206, { 'Content-Range': `bytes ${from}-${to}/${file.length}`, 'Content-Length': to - from + 1, 'Accept-Ranges': 'bytes' }).end(req.method === 'HEAD' ? undefined : file.subarray(from, to + 1));
      return;
    }
    res.writeHead(200, { 'Content-Length': file.length, 'Accept-Ranges': 'bytes', 'Content-Type': name.endsWith('.json') ? 'application/json' : 'application/octet-stream' }).end(req.method === 'HEAD' ? undefined : file);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/tileset.json`, fetched, server };
}
