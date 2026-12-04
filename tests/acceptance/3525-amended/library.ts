import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import { crc32, deflateSync } from 'node:zlib';

export const MODEL = 'oak-stool';
export const MODEL_NAME = 'Oak Stool';
export const MODEL_SIZE = 0.6;
const CC0 = { key: 'cc0', spdx: 'CC0-1.0', name: 'CC0 1.0 Universal', url: 'https://creativecommons.org/publicdomain/zero/1.0/', attribution: null };

export const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

function png(width: number, height: number, rgb: [number, number, number]): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])) >>> 0);
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  const rows = Buffer.concat(Array.from({ length: height }, () => Buffer.from([0, ...Array.from({ length: width }, () => rgb).flat()])));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

function box(id: string, size: number): { gltf: Buffer; bin: Buffer } {
  const w = size / 4;
  const p = [[-w, 0, -w], [w, 0, -w], [w, 0, w], [-w, 0, w], [-w, size, -w], [w, size, -w], [w, size, w], [-w, size, w]];
  const idx = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  const positions = Buffer.alloc(p.length * 12);
  p.flat().forEach((v, i) => positions.writeFloatLE(v, i * 4));
  const indices = Buffer.alloc(idx.length * 2);
  idx.forEach((v, i) => indices.writeUInt16LE(v, i * 2));
  const bin = Buffer.concat([positions, indices]);
  const gltf = {
    asset: { version: '2.0', generator: 'dh3525 fixture' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: id }],
    meshes: [{ name: id, primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [-w, 0, -w], max: [w, size, w] },
      { bufferView: 1, componentType: 5123, count: idx.length, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.length, target: 34962 }, { buffer: 0, byteOffset: positions.length, byteLength: indices.length, target: 34963 }],
    buffers: [{ uri: `${id}.bin`, byteLength: bin.length }],
  };
  return { gltf: Buffer.from(`${JSON.stringify(gltf, null, 2)}\n`), bin };
}

const built = box(MODEL, MODEL_SIZE);
export const FILES: ReadonlyMap<string, Buffer> = new Map([[`/files/${MODEL}.gltf`, built.gltf], [`/files/${MODEL}.bin`, built.bin]]);
export const THUMBNAIL = png(2, 2, [180, 120, 60]);
export const THUMB_HASH = sha256(THUMBNAIL);
export const MODEL_FILE_HASHES: ReadonlyMap<string, string> = new Map([...FILES].map(([path, bytes]) => [sha256(bytes), path]));

const RECORD = {
  id: MODEL, name: MODEL_NAME, type: 'model', tags: ['stool', 'seat', 'wood'], size_m: MODEL_SIZE, triangles: 12,
  license: CC0, url: `https://shelf.example/a/${MODEL}`, version: '1', modified: '2026-11-01T10:00:00Z', thumbnail: `/thumbs/${MODEL}.png`,
  files: [...FILES].map(([path, bytes]) => ({ path, bytes: bytes.length, sha256: sha256(bytes) })),
};

export interface Library { host: string; log: string[]; close(): Promise<void> }

export async function openLibrary(tls: { key: string; cert: string }): Promise<Library> {
  const log: string[] = [];
  const server: Server = createServer({ key: tls.key, cert: tls.cert }, (req, res) => {
    const url = new URL(req.url ?? '/', 'https://library.invalid');
    log.push(`${req.method ?? ''} ${url.pathname}${url.search}`);
    req.resume();
    const send = (status: number, type: string, body: Buffer | string) => res.writeHead(status, { 'content-type': type, 'content-length': Buffer.byteLength(body) }).end(body);
    if (req.method !== 'GET') return send(405, 'text/plain', 'GET only');
    if (url.pathname === '/api/search') {
      const words = (url.searchParams.get('q') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
      const type = url.searchParams.get('type');
      const own = new Set([...MODEL_NAME.toLowerCase().split(/[^a-z0-9]+/), ...RECORD.tags]);
      const hit = (!type || type === 'model') && words.every((w) => own.has(w));
      const { files: _files, ...entry } = RECORD;
      return send(200, 'application/json', JSON.stringify({ total: hit ? 1 : 0, results: hit ? [entry] : [] }));
    }
    if (url.pathname === `/api/assets/${MODEL}`) return send(200, 'application/json', JSON.stringify(RECORD));
    if (url.pathname.startsWith('/api/assets/')) return send(404, 'application/json', '{"error":"no such asset"}');
    if (url.pathname === `/thumbs/${MODEL}.png`) return send(200, 'image/png', THUMBNAIL);
    const bytes = FILES.get(url.pathname);
    if (bytes) return send(200, url.pathname.endsWith('.gltf') ? 'model/gltf+json' : 'application/octet-stream', bytes);
    return send(404, 'text/plain', 'not found');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  let closed = false;
  return {
    host, log,
    close: () => (closed ? Promise.resolve() : new Promise<void>((resolve) => { closed = true; server.close(() => resolve()); server.closeAllConnections(); })),
  };
}
