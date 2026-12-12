import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync, inflateSync } from 'node:zlib';

export const folder = dirname(fileURLToPath(import.meta.url));
export const root = resolve(folder, '../../..');
export const casesFile = join(folder, 'cases.json');
const binary = join(process.env.CARGO_TARGET_DIR ?? join(root, 'target'), 'debug', 'deep-show');
const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function buildDeepShow() {
  const build = spawnSync('cargo', ['build', '--locked', '-p', 'deep-show', '--bin', 'deep-show'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
  });
  if (build.status !== 0) throw new Error(`cargo build of deep-show failed:\n${build.stderr.slice(-4000)}`);
}

export function readCases() {
  return JSON.parse(readFileSync(casesFile, 'utf8'));
}

function texelsOf(rows) {
  const texels = rows.map((row) => row.split(' '));
  const rgba = Buffer.from(texels.flat().join(''), 'hex');
  return { width: texels[0].length, height: texels.length, rgba };
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

export function pngOf({ width, height, rgba }) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const stride = width * 4;
  const rows = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) rgba.copy(rows, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

export function rgbaOf(png) {
  if (!png.subarray(0, 8).equals(signature)) throw new Error('not a PNG');
  const parts = [];
  let header;
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    const data = png.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') header = data;
    if (type === 'IDAT') parts.push(data);
    at += 12 + length;
  }
  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  if (header[8] !== 8 || header[9] !== 6 || header[12] !== 0) throw new Error('not an 8-bit RGBA PNG without interlace');
  const raw = inflateSync(Buffer.concat(parts));
  const stride = width * 4;
  const rgba = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? rgba[y * stride + x - 4] : 0;
      const b = y > 0 ? rgba[(y - 1) * stride + x] : 0;
      const c = x >= 4 && y > 0 ? rgba[(y - 1) * stride + x - 4] : 0;
      const predicted = [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter];
      rgba[y * stride + x] = (raw[y * (stride + 1) + 1 + x] + predicted) & 0xff;
    }
  }
  return { width, height, rgba };
}

function keep(store, bytes) {
  const sha = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(store, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(store, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

function documentNaming(document, assets) {
  const items = Object.fromEntries(
    Object.entries(document.items).map(([id, item]) => [id, { ...item, params: { ...item.params, asset: assets[item.params.asset] } }]),
  );
  return { ...document, items };
}

export function renderBack(cases) {
  const scratch = mkdtempSync(join(tmpdir(), 'image-without-sampling-'));
  try {
    const evidence = join(scratch, 'evidence');
    const home = join(scratch, 'home');
    mkdirSync(home, { recursive: true });
    const calls = cases.map((c) => {
      const assets = Object.fromEntries(Object.entries(c.pictures).map(([name, rows]) => [name, keep(evidence, pngOf(texelsOf(rows)))]));
      return { call: 'deep_show', session: 'agent', doc: c.name, document: documentNaming(c.document, assets), include: ['pixels'], size: c.size };
    });
    const sessions = { agent: { thread: 'thread-674', name: 'Image drafts', process: { pid: 6740, start: 1 } } };
    const panels = Object.fromEntries(cases.map((c, i) => [`panel-${i}`, { rect: [i * 160, 0, 160, 120] }]));
    const docs = Object.fromEntries(cases.map((c, i) => [c.name, { panel: `panel-${i}` }]));
    const run = spawnSync(binary, ['run'], {
      input: `${JSON.stringify({ evidence, sessions, panels, docs, calls })}\n`,
      encoding: 'utf8',
      env: { ...process.env, HOME: home },
      maxBuffer: 64 * 1024 * 1024,
    });
    if (run.status !== 0) throw new Error(`deep-show run exited ${run.status}:\n${run.stderr.slice(-4000)}`);
    const answer = JSON.parse(run.stdout.trim().split('\n').at(-1));
    if (answer.ok !== true) throw new Error(`deep-show run answered ${JSON.stringify(answer)}`);
    return cases.map((c, i) => {
      const reply = answer.replies[i];
      const sha = reply.snapshots?.[0]?.sha256;
      const png = sha ? readFileSync(join(evidence, sha.slice(0, 2), sha.slice(2))) : null;
      return { name: c.name, reply, png };
    });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function errorsOf(reply) {
  return (reply.issues ?? []).filter((issue) => issue.severity === 'error');
}

export function firstDifferingPixel(expected, actual) {
  if (expected.width !== actual.width || expected.height !== actual.height) {
    return `the snapshot is ${actual.width} x ${actual.height} px where the base commit drew ${expected.width} x ${expected.height} px`;
  }
  for (let i = 0; i < expected.rgba.length; i += 4) {
    if (expected.rgba.compare(actual.rgba, i, i + 4, i, i + 4) !== 0) {
      const x = (i / 4) % expected.width;
      const y = Math.floor(i / 4 / expected.width);
      return `pixel (${x}, ${y}) reads rgba(${[...actual.rgba.subarray(i, i + 4)]}) where the base commit drew rgba(${[...expected.rgba.subarray(i, i + 4)]})`;
    }
  }
  return null;
}
