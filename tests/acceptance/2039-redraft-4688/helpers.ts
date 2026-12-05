import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const BASE_HOME = join(TARGET, 'acceptance-2039-redraft-4688-base');
const MIB = 1024 * 1024;
const BUILD_MS = 3_600_000;
const GIT_MS = 300_000;
const PLAY_MS = 600_000;

export const show = (v: unknown, n = 1500): string => String(JSON.stringify(v)).slice(0, n);
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

const BUILD = ['build', '--locked', '--release', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'];
const quiet = (stderr: string): string => stderr.split('\n').filter((l) => !/Compiling|Blocking waiting|Finished|Downloaded|Downloading|Updating|Locking/.test(l)).join('\n').slice(-4000);

function cargo(cwd: string, targetDir: string): string {
  // deadline: a cold release build of deep-gpu takes many minutes; a hung build stops here and names itself
  const run = spawnSync('cargo', BUILD, { cwd, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, CARGO_TARGET_DIR: targetDir }, timeout: BUILD_MS, killSignal: 'SIGKILL' });
  if (run.error) return `cargo ${BUILD.join(' ')} in ${cwd} could not finish: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${BUILD.join(' ')} in ${cwd} exited ${String(run.status)}:\n${quiet(run.stderr ?? '')}`;
  return '';
}

export interface Built { bin: string; rev: string }

export function buildHere(into: string): Built | string {
  const error = cargo(REPO, TARGET);
  if (error !== '') return error;
  const bin = join(into, 'deep-gpu-change');
  copyFileSync(join(TARGET, 'release', 'deep-gpu'), bin);
  return { bin, rev: 'this checkout' };
}

function git(args: string[]): { ok: boolean; out: string; err: string } {
  // deadline: git answers in seconds; an archive of the whole tree is bounded so a stuck git can't hold the lane
  const run = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, timeout: GIT_MS, killSignal: 'SIGKILL' });
  return { ok: !run.error && run.status === 0, out: (run.stdout ?? '').trim(), err: `${run.error?.message ?? ''}${(run.stderr ?? '').trim()}` };
}

export function buildMergeBase(into: string): Built | string {
  const mb = git(['merge-base', 'HEAD', 'origin/main']);
  if (!mb.ok || !/^[0-9a-f]{40}$/.test(mb.out)) return `BLOCKED: no merge base to compare with (git merge-base HEAD origin/main): ${mb.err}`;
  const rev = mb.out;
  const src = join(BASE_HOME, `src-${rev.slice(0, 12)}`);
  if (!existsSync(join(src, '.exported'))) {
    mkdirSync(BASE_HOME, { recursive: true });
    for (const old of readdirSync(BASE_HOME)) if (old.startsWith('src-')) rmSync(join(BASE_HOME, old), { recursive: true, force: true });
    mkdirSync(src, { recursive: true });
    const tar = `${src}.tar`;
    const archived = git(['archive', '--format=tar', '-o', tar, rev]);
    if (!archived.ok) return `BLOCKED: git archive of the merge base ${rev} failed: ${archived.err}`;
    // deadline: unpacking the merge base's tree takes seconds; bounded so a stuck tar can't hold the lane
    const unpacked = spawnSync('tar', ['-xf', tar, '-C', src], { encoding: 'utf8', timeout: GIT_MS, killSignal: 'SIGKILL' });
    rmSync(tar, { force: true });
    if (unpacked.error || unpacked.status !== 0) return `BLOCKED: unpacking the merge base ${rev} failed: ${unpacked.error?.message ?? ''}${unpacked.stderr ?? ''}`;
    writeFileSync(join(src, '.exported'), rev);
  }
  const error = cargo(src, join(BASE_HOME, 'target'));
  if (error !== '') return `BLOCKED: the merge base ${rev}'s release deep-gpu doesn't build: ${error}`;
  const bin = join(into, 'deep-gpu-base');
  copyFileSync(join(BASE_HOME, 'target', 'release', 'deep-gpu'), bin);
  return { bin, rev };
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes: Buffer): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}
export type Rgba = [number, number, number, number];
export function png(width: number, height: number, at: (x: number, y: number) => Rgba): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) raw.set(at(x, y), y * stride + 1 + x * 4);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
export function putAsset(store: string, bytes: Buffer): string {
  const hash = sha256(bytes);
  writeFileSync(join(store, hash), bytes);
  return hash;
}

export const CELL = 24;
export const SIDE = 8;
export const ROWS = 500;
export const BOX: [number, number] = [200, 96];
export const PAGE: [number, number] = [1920, 1080];

export function frameAtlas(): Buffer {
  const pitch = CELL + 2;
  const colors: Rgba[][] = [[[40, 60, 160, 255], [230, 200, 90, 255]], [[150, 40, 40, 255], [90, 200, 120, 255]]];
  return png(2 * pitch + 12, pitch + 6, (x, y) => {
    const k = Math.min(1, Math.floor(x / pitch));
    const [u, v] = [(x % pitch) - 1, y - 1];
    const edge = u < SIDE || v < SIDE || u >= CELL - SIDE || v >= CELL - SIDE;
    return colors[k]![edge ? 0 : 1]!;
  });
}

function f32(values: number[]): JsonObject {
  const b = Buffer.alloc(4 * values.length);
  values.forEach((v, i) => b.writeFloatLE(v, 4 * i));
  return { dtype: 'f32', len: values.length, data: b.toString('base64') };
}

const item = (id: string, kind: string, order: string, params: JsonObject): JsonObject => ({ id, kind, layer: 'main', name: id, order, params });

export function centres(): [number, number][] {
  return Array.from({ length: ROWS }, (_, i) => [110 + 85 * (i % 20), 60 + 40 * Math.floor(i / 20)]);
}

export function frameDoc(id: string, asset: string | null): JsonObject {
  const at = centres();
  const items: JsonObject[] = [item('tick', 'rect@1', 'c0', { box: [0, 0, 8, 8], paint: { fill: { role: 'accent' } } })];
  if (asset !== null) {
    items.unshift(item('frames', 'marks@1', 'a1', {
      mark: 'image', n: ROWS, place: 'free', atlas: { asset, cell: [CELL, CELL], padding: 1 }, grid: { cell: [CELL, CELL] },
      slice: { left: SIDE, top: SIDE, right: SIDE, bottom: SIDE },
      columns: { x: f32(at.map((c) => c[0])), y: f32(at.map((c) => c[1])), w: f32(at.map(() => BOX[0])), h: f32(at.map(() => BOX[1])), tile: { const: 0 } },
    }));
  }
  return {
    format: 1, id, profile: 'figure', title: `#2039 ${id}`, description: `The #2039 budget document ${id}.`, size: [...PAGE],
    budget: { class: 'figure' }, layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    transport: { span: '2s' },
    channels: { 'tick-x': { target: 'items/tick/params/box/0', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '2s', value: 1900, interp: 'linear' } } } },
  };
}

export interface Played { ms: number[]; firstHash: string }
export type Film = { unsupported: string } | Played[];

export function film(bin: string, out: string, store: string, docs: JsonObject[], frames: number): Film {
  const calls = docs.map((doc) => ({ call: 'film2d', doc, look: 'clean', fps: 60, from: 0, frames, hash: true, store }));
  const name = `${bin} run`;
  // deadline: one film of a few hundred frames plays in seconds; a hung window stops here and names itself
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: PLAY_MS, killSignal: 'SIGKILL' });
  expect(run.error?.message ?? '', `${name} finished`).toBe('');
  const stdout = run.stdout ?? '';
  expect(run.status, `${name} exited 0; stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one answer line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  expect(isObject(answer), `${name}: the answer is an object: ${show(answer)}`).toBe(true);
  const a = answer as JsonObject;
  if (a['code'] === 'unsupported_platform') return { unsupported: `${name} reports unsupported_platform` };
  expect(a['ok'], `${name} took the scenario: ${show(a)}`).toBe(true);
  const replies = Array.isArray(a['replies']) ? a['replies'] : [];
  expect(replies.length, `${name}: one reply per film`).toBe(docs.length);
  return replies.map((r, i) => {
    const what = `film2d of ${String(docs[i]!['id'])} by ${name}`;
    expect(isObject(r) && r['code'] === undefined, `${what} was played, not refused: ${show(r)}`).toBe(true);
    const rows = (r as JsonObject)['frames'];
    expect(Array.isArray(rows) && rows.length === frames, `${what}: one row per frame, ${frames}: ${show(rows, 600)}`).toBe(true);
    const list = (rows as JsonValue[]).map((f) => (isObject(f) ? f : {}));
    const ms = list.map((f, k) => {
      const [gpu, cpu] = [f['gpu_ms'], f['cpu_ms']];
      expect(typeof gpu === 'number' && Number.isFinite(gpu) && typeof cpu === 'number' && Number.isFinite(cpu), `${what}: frame ${k} gives gpu_ms and cpu_ms: ${show(f, 400)}`).toBe(true);
      return (gpu as number) + (cpu as number);
    });
    return { ms, firstHash: String(list[0]?.['pixel_hash']) };
  });
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
