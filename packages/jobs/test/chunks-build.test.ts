import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { paramsOf } from '@deepbuild/extension-host';
import { afterAll, expect, it } from 'vitest';
import engine from '../engine/index.ts';

const ENGINE = join(import.meta.dirname, '..', 'engine');
const RANGE: [number, number] = [-100, 300];
const SPACING = 2;
const MOST = 257;
const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const metres = (v: number): number => RANGE[0] + (v / 65535) * (RANGE[1] - RANGE[0]);
const hills = (c: number, r: number): number => Math.round(32768 + 20000 * Math.sin(c / 37) * Math.cos(r / 29) + 3000 * Math.sin(c / 3.1) * Math.cos(r / 2.3));
const dir = mkdtempSync(join(tmpdir(), 'deep-chunks-build-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function pngChunk(kind: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(kind, 4, 'latin1');
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function png(width: number, height: number, at: (c: number, r: number) => number, depth = 16): Buffer {
  const wide = width * (depth / 8);
  const raw = Buffer.alloc(height * (1 + wide));
  const plain = Buffer.alloc((height + 1) * wide);
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) depth === 16 ? plain.writeUInt16BE(at(c, r), (r + 1) * wide + c * 2) : plain.writeUInt8(at(c, r) >> 8, (r + 1) * wide + c);
    raw[r * (1 + wide)] = r % 5;
    for (let i = 0; i < wide; i++) {
      const [a, b, d] = [i >= 2 ? plain[(r + 1) * wide + i - 2]! : 0, plain[r * wide + i]!, i >= 2 ? plain[r * wide + i - 2]! : 0];
      const p = a + b - d;
      const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - d) ? a : Math.abs(p - b) <= Math.abs(p - d) ? b : d;
      raw[r * (1 + wide) + 1 + i] = (plain[(r + 1) * wide + i]! - [0, a, b, (a + b) >> 1, paeth][r % 5]!) & 255;
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = depth;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', head), ...[deflateSync(raw)].flatMap((packed) => [pngChunk('IDAT', packed.subarray(0, 4000)), pngChunk('IDAT', packed.subarray(4000))]), pngChunk('IEND', Buffer.alloc(0))]);
}

interface Chunk { id: number; bounds: [number[], number[]]; error: number; payload: string; children: Chunk[] }
interface Tile { across: number; rows: number; low: number; high: number; at: (c: number, r: number) => number }
interface Built { refused?: string; names: string[]; bytes: Buffer[]; root: Chunk; tree: string; tile: (chunk: Chunk) => Tile }
let builds = 0;
function build(heightmap: Buffer, params: Record<string, unknown> = { source: 'heightmap', range: RANGE, spacing: SPACING }): Built {
  const out = mkdtempSync(join(dir, 'out-'));
  const file = join(dir, `heightmap-${builds++}.png`);
  writeFileSync(file, heightmap);
  const ran = spawnSync(process.execPath, [join(ENGINE, 'chunks', 'run.mjs')], { input: JSON.stringify({ params, inputs: { heightmap: { file, sha256: sha256(heightmap) } }, out }), encoding: 'utf8' });
  expect(ran.status, ran.stderr).toBe(0);
  const answer = JSON.parse(ran.stdout) as { files?: string[]; refused?: string };
  const names = answer.files ?? [];
  const bytes = names.map((name) => readFileSync(join(out, name)));
  const tree = bytes[0]?.toString('utf8') ?? '{}';
  const stored = new Map(bytes.map((b) => [sha256(b), b]));
  const tile = (chunk: Chunk): Tile => {
    const b = stored.get(chunk.payload)!;
    const across = b.readUInt32LE(4);
    return { across, rows: b.readUInt32LE(8), low: b.readDoubleLE(12), high: b.readDoubleLE(20), at: (c, r) => b.readUInt16LE(28 + (r * across + c) * 2) };
  };
  return { ...(answer.refused !== undefined && { refused: answer.refused }), names, bytes, tree, root: (JSON.parse(tree) as { root: Chunk }).root, tile };
}
const each = (chunk: Chunk): Chunk[] => [chunk, ...chunk.children.flatMap(each)];
const column = (chunk: Chunk, tile: Tile, axis: 0 | 2, cells: number, i: number): number => (chunk.bounds[0][axis]! + (i * (chunk.bounds[1][axis]! - chunk.bounds[0][axis]!)) / ((axis === 0 ? tile.across : tile.rows) - 1)) / SPACING + cells / 2;

function apart(built: Built, parent: Chunk): number {
  const own = built.tile(parent);
  const [x0, z0] = [parent.bounds[0][0]!, parent.bounds[0][2]!];
  const [dx, dz] = [(parent.bounds[1][0]! - x0) / (own.across - 1), (parent.bounds[1][2]! - z0) / (own.rows - 1)];
  let worst = 0;
  for (const child of parent.children) {
    const tile = built.tile(child);
    for (let r = 0; r < tile.rows; r++) {
      for (let c = 0; c < tile.across; c++) {
        const [u, v] = [(child.bounds[0][0]! + (c * (child.bounds[1][0]! - child.bounds[0][0]!)) / (tile.across - 1) - x0) / dx, (child.bounds[0][2]! + (r * (child.bounds[1][2]! - child.bounds[0][2]!)) / (tile.rows - 1) - z0) / dz];
        const [cu, cv] = [Math.min(Math.floor(u), own.across - 2), Math.min(Math.floor(v), own.rows - 2)];
        const [fu, fv] = [u - cu, v - cv];
        const [h00, h10, h01, h11] = [own.at(cu, cv), own.at(cu + 1, cv), own.at(cu, cv + 1), own.at(cu + 1, cv + 1)].map(metres) as [number, number, number, number];
        const surface = fu >= fv ? h00 + fu * (h10 - h00) + fv * (h11 - h10) : h00 + fv * (h01 - h00) + fu * (h11 - h01);
        worst = Math.max(worst, Math.abs(metres(tile.at(c, r)) - surface));
      }
    }
  }
  return worst;
}

it('builds a 9 × 9 heightmap into one height tile of its samples, its bounds over its ground at the spacing and its heights in the range', () => {
  const built = build(png(9, 9, (c, r) => 1000 * c + 7 * r));
  expect(built.names).toEqual(['tree', 'chunk.0.0.0']);
  expect(JSON.parse(built.tree)).toEqual({ layout: 'chunks@1', payload: 'height_tile', origin: [0, 0, 0], root: { id: 0, bounds: [[-8, metres(0), -8], [8, metres(8056), 8]], error: 0, payload: sha256(built.bytes[1]!), children: [] } });
  const tile = built.tile(built.root);
  expect(built.bytes[1]!.toString('latin1', 0, 4)).toBe('DHT1');
  expect([tile.across, tile.rows, tile.low, tile.high, built.bytes[1]!.length]).toEqual([9, 9, ...RANGE, 28 + 81 * 2]);
  expect(Array.from({ length: 81 }, (_, i) => tile.at(i % 9, Math.floor(i / 9)))).toEqual(Array.from({ length: 81 }, (_, i) => 1000 * (i % 9) + 7 * Math.floor(i / 9)));
});

const land = build(png(769, 513, hills));
it('splits a 769 × 513 heightmap into tiles of at most 257 samples a side, each the heightmap\'s own samples at its level\'s spacing, the leaves covering every cell once', () => {
  const chunks = each(land.root);
  expect(chunks.map((c) => c.id)).toEqual([0, 1, 3, 4, 5, 6, 2, 7, 8]);
  expect([land.root.children.length, ...land.root.children.map((c) => c.children.length)]).toEqual([2, 4, 2]);
  expect(land.names.length).toBe(1 + chunks.length);
  let cells = 0;
  for (const chunk of chunks) {
    const tile = land.tile(chunk);
    expect(Math.max(tile.across, tile.rows), `chunk ${chunk.id}'s samples a side`).toBeLessThanOrEqual(MOST);
    const wrong = [[0, 0], [tile.across - 1, 0], [1, 1], [tile.across - 2, tile.rows - 1], [tile.across >> 1, tile.rows >> 1]].filter(([c, r]) => tile.at(c!, r!) !== hills(column(chunk, tile, 0, 768, c!), column(chunk, tile, 2, 512, r!)));
    expect(wrong, `chunk ${chunk.id}'s samples that aren't the heightmap's there`).toEqual([]);
    if (chunk.children.length === 0) cells += (tile.across - 1) * (tile.rows - 1) * ((chunk.bounds[1][0]! - chunk.bounds[0][0]!) / (tile.across - 1) === SPACING ? 1 : NaN);
  }
  expect(cells).toBe(768 * 512);
  expect(land.root.bounds.map(([x, , z]) => [x, z])).toEqual([[-768, -512], [768, 512]]);
});

it('gives each parent bounds that hold its children\'s and its own heights lowered by its error, and an error above each child\'s', () => {
  const loose = each(land.root).flatMap((parent) => {
    const tile = land.tile(parent);
    const heights = Array.from({ length: tile.across * tile.rows }, (_, i) => metres(tile.at(i % tile.across, Math.floor(i / tile.across))));
    const own = Math.min(...heights) - parent.error < parent.bounds[0][1]! || Math.max(...heights) > parent.bounds[1][1]! ? [`chunk ${parent.id} leaves its own heights or skirt`] : [];
    return [...own, ...parent.children.filter((child) => child.error >= parent.error || [0, 1, 2].some((k) => child.bounds[0][k]! < parent.bounds[0][k]! || child.bounds[1][k]! > parent.bounds[1][k]!)).map((child) => `chunk ${parent.id} over chunk ${child.id}`)];
  });
  expect(loose).toEqual([]);
});

it('declares for each parent the largest height difference between its surface and its children\'s plus their largest error, rounded up to an f32, and none for a leaf', () => {
  for (const chunk of each(land.root)) {
    const exact = chunk.children.length ? apart(land, chunk) + Math.max(...chunk.children.map((c) => c.error)) : 0;
    expect(chunk.error, `chunk ${chunk.id}'s error`).toBeGreaterThanOrEqual(exact * (1 - 1e-12));
    expect(chunk.error, `chunk ${chunk.id}'s error`).toBeLessThanOrEqual(exact * (1 + 2 ** -22));
    expect(Math.fround(chunk.error)).toBe(chunk.error);
  }
  expect(land.root.error).toBeGreaterThan(land.root.children[0]!.error * 2);
});

it('keeps a flat heightmap\'s parent a hair above its leaves\' error of none, so the probe\'s order holds', () => {
  const flat = build(png(513, 513, () => 4096)).root;
  expect(flat.children.map((c) => c.error)).toEqual([0, 0, 0, 0]);
  expect(flat.error).toBeGreaterThan(0);
  expect(flat.error).toBeLessThan(1e-40);
});

it('writes the same bytes for the same heightmap', () => {
  const again = build(png(769, 513, hills));
  expect(again.names).toEqual(land.names);
  expect(again.bytes.map(sha256)).toEqual(land.bytes.map(sha256));
});

it('refuses a heightmap that isn\'t 16-bit, and one whose sides don\'t halve down to one tile', () => {
  expect(build(png(9, 9, hills, 8)).refused).toBe('chunks.build: a heightmap is a 16-bit greyscale PNG, not interlaced');
  expect(build(png(771, 513, hills)).refused).toBe('chunks.build: a heightmap of 771 × 513 samples takes 3 levels of tiles, so each side is a multiple of 4 samples and one more');
  expect(build(png(9, 9, hills), { source: 'heightmap', range: [5, 5], spacing: 1 }).refused).toBe('chunks.build: a heightmap\'s range is [low, high] in metres, and [5, 5] isn\'t');
});

it('registers chunks.build with a qualification fixture whose tree is the one its tool writes', async () => {
  interface Kind { schema: { params: Parameters<typeof paramsOf>[0]; inputs: Record<string, { by_file?: boolean }> }; outputs: Record<string, unknown>; qualification: { fixtures: { params: unknown; inputs: Record<string, { base64: string }>; expect: Record<string, string> }[] } }
  const held: { kind?: Kind; tool?: { tool: string; run: unknown; timeout_s: number; out_mb: number } } = {};
  const deep = new Proxy({}, { get: (_t, name) => async (kind: string, descriptor: never) => { if (kind === 'chunks.build') held[name === 'registerJob' ? 'kind' : 'tool'] = descriptor; } });
  await engine(deep);
  const [kind, tool] = [held.kind!, held.tool!];
  const [fixture] = kind.qualification.fixtures;
  const built = build(Buffer.from(fixture!.inputs['heightmap']!.base64, 'base64'), paramsOf(kind.schema.params, fixture!.params));
  expect(built.tree).toBe(fixture!.expect['tree']);
  expect([kind.schema.inputs['heightmap']!.by_file, Object.keys(kind.outputs), tool]).toEqual([true, ['tree', 'chunk.*'], { tool: 'deep-chunks@1.0.0', params: kind.schema.params, run: { dir: 'chunks', entry: 'run.mjs' }, qualification: { same_bytes: false }, timeout_s: 3600, out_mb: 4096 }]);
});
