import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const COUNT = 200;
export const SIDE = 60;
export const FRAMES = 10;
export const DELAY_CS = 10;
export const COLUMNS = 20;
export const PITCH = 64;
const INSET = 2;
export const VIEW: [number, number, number, number] = [0, 0, COLUMNS * PITCH, (COUNT / COLUMNS) * PITCH];
export const FLICKS = 705_600_000;
export const PERIOD = FLICKS / 60;
export const FRAME_FLICKS = (FLICKS / 100) * DELAY_CS;
export const MOVES = 600;
export const LOOK: JsonObject = { light: { ground: [128, 128, 128], ink: [0, 0, 0] } };

const isObject = (value: JsonValue | undefined): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value);
const short = (value: unknown, n = 600): string => (JSON.stringify(value) ?? 'undefined').slice(0, n);

function lzw(indices: Uint8Array): Buffer {
  const out: number[] = [];
  let acc = 0;
  let bits = 0;
  const put = (code: number): void => {
    acc |= code << bits;
    bits += 9;
    while (bits >= 8) {
      out.push(acc & 0xff);
      acc >>>= 8;
      bits -= 8;
    }
  };
  for (let i = 0; i < indices.length; i++) {
    if (i % 254 === 0) put(256);
    put(indices[i] ?? 0);
  }
  put(257);
  if (bits > 0) out.push(acc & 0xff);
  return Buffer.from(out);
}

function subBlocks(data: Buffer): Buffer {
  const parts: Buffer[] = [];
  for (let at = 0; at < data.length; at += 255) {
    const piece = data.subarray(at, at + 255);
    parts.push(Buffer.from([piece.length]), piece);
  }
  parts.push(Buffer.from([0]));
  return Buffer.concat(parts);
}

const u16 = (v: number): number[] => [v & 0xff, (v >> 8) & 0xff];

export function gif(n: number): Buffer {
  const palette = Buffer.alloc(768);
  for (let i = 0; i < 256; i++) {
    palette[i * 3] = (i * 37 + 11) & 0xff;
    palette[i * 3 + 1] = (i * 91 + 53) & 0xff;
    palette[i * 3 + 2] = (i * 151 + 97) & 0xff;
  }
  const parts: Buffer[] = [
    Buffer.from('GIF89a', 'latin1'),
    Buffer.from([...u16(SIDE), ...u16(SIDE), 0xf7, 0, 0]),
    palette,
    Buffer.from([0x21, 0xff, 0x0b, ...Buffer.from('NETSCAPE2.0', 'latin1'), 0x03, 0x01, 0x00, 0x00, 0x00]),
  ];
  const band = Math.floor(SIDE / FRAMES);
  for (let k = 0; k < FRAMES; k++) {
    const ground = (n + 25 * k) % 256;
    const bar = (ground + 128) % 256;
    const px = new Uint8Array(SIDE * SIDE);
    for (let y = 0; y < SIDE; y++) {
      for (let x = 0; x < SIDE; x++) px[y * SIDE + x] = x >= k * band && x < (k + 1) * band ? bar : ground;
    }
    parts.push(Buffer.from([0x21, 0xf9, 0x04, 0x04, ...u16(DELAY_CS), 0x00, 0x00]));
    parts.push(Buffer.from([0x2c, 0, 0, 0, 0, ...u16(SIDE), ...u16(SIDE), 0x00, 0x08]));
    parts.push(subBlocks(lzw(px)));
  }
  parts.push(Buffer.from([0x3b]));
  return Buffer.concat(parts);
}

export function makeStore(dir: string): string[] {
  mkdirSync(dir, { recursive: true });
  const hashes: string[] = [];
  for (let n = 0; n < COUNT; n++) {
    const bytes = gif(n);
    const hash = createHash('sha256').update(bytes).digest('hex');
    writeFileSync(join(dir, hash), bytes);
    hashes.push(hash);
  }
  return hashes;
}

export const itemId = (i: number): string => `g${i}`;

export function animationsDoc(hashes: readonly string[]): JsonObject {
  const items: JsonObject = {};
  hashes.forEach((hash, i) => {
    const box = [(i % COLUMNS) * PITCH + INSET, Math.floor(i / COLUMNS) * PITCH + INSET, SIDE, SIDE];
    items[itemId(i)] = {
      id: itemId(i), kind: 'image@1', layer: 'main', name: itemId(i), order: `a${i}`,
      params: { asset: hash, box, fit: 'cover', alt: `Animation ${i}`, frames: { loop: true } },
    };
  });
  return {
    format: 1, id: 'animations-1489', profile: 'board', title: 'Animations', description: 'Animated pictures at 60 px.',
    size: [VIEW[2], VIEW[3]], layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, items,
  };
}

export const expectedFrame = (k: number): number => Math.floor(((k + 1) * PERIOD) / FRAME_FLICKS) % FRAMES;

export function liveRequest(hashes: readonly string[], store: string): JsonObject {
  const moves: JsonValue[] = Array.from({ length: MOVES }, (_, k) => ({ at: [VIEW[0], VIEW[1]], t: (k + 1) * PERIOD }));
  return { look: LOOK, doc: animationsDoc(hashes), view: { zoom: 1, rect: VIEW }, store, moves };
}

const CARGO_ARGS = ['build', '--locked', '--release', '--bin', 'deep-canvas-render'];

export function buildRender(): { bin: string; dir: string; error: string } {
  const env: NodeJS.ProcessEnv = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0' };
  const r = spawnSync('cargo', CARGO_ARGS, {
    cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    // deadline: a release build of deep-canvas-render that hangs fails the test instead of the lane
    timeout: 840_000,
  });
  if (r.error) return { bin: '', dir: '', error: `cargo ${CARGO_ARGS.join(' ')} could not run: ${r.error.message}` };
  if (r.status !== 0) {
    const said = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading|Finished/.test(l)).join('\n');
    return { bin: '', dir: '', error: `cargo ${CARGO_ARGS.join(' ')} exited ${r.status ?? r.signal}:\n${said.slice(0, 4000)}` };
  }
  const dir = mkdtempSync(join(tmpdir(), 'deep-1489-bin-'));
  const bin = join(dir, 'deep-canvas-render');
  copyFileSync(join(REPO, 'target', 'release', 'deep-canvas-render'), bin);
  return { bin, dir, error: '' };
}

export function spawnLive(bin: string, request: JsonObject): { status: number | null; stdout: string; stderr: string; error: string } {
  const r = spawnSync(bin, ['live'], {
    cwd: REPO, input: `${JSON.stringify(request)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, killSignal: 'SIGKILL',
    // deadline: a live view of about 11 s that hangs fails the test instead of the lane
    timeout: 300_000,
  });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', error: r.error ? r.error.message : '' };
}

export interface Reading { p99: number; worst: number; moveFrames: number; problems: string[] }

export function percentile(values: readonly number[], p: number): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.max(0, Math.ceil(p * s.length) - 1)] ?? Number.NaN;
}

export function readLive(what: string, run: { status: number | null; stdout: string; stderr: string; error: string }): Reading {
  const problems: string[] = [];
  const bad = (p: string): Reading => ({ p99: Number.NaN, worst: Number.NaN, moveFrames: 0, problems: [...problems, p] });
  if (run.error || run.status !== 0) return bad(`${what}: deep-canvas-render live exited ${run.status}${run.error ? ` (${run.error})` : ''}: ${run.stderr.slice(-2000)}`);
  const lines = run.stdout.split('\n').filter((l) => l !== '');
  if (lines.length !== 1) return bad(`${what}: live answers ${lines.length} lines, not one`);
  let answer: JsonValue;
  try {
    answer = JSON.parse(lines[0] ?? '') as JsonValue;
  } catch {
    return bad(`${what}: live's answer is not JSON: ${(lines[0] ?? '').slice(0, 600)}`);
  }
  if (!isObject(answer) || answer['ok'] !== true) return bad(`${what}: live does not answer ok: ${short(answer, 2000)}`);
  const frames = answer['frames'];
  if (!Array.isArray(frames)) return bad(`${what}: live's frames are not a list: ${short(frames)}`);
  const moves = frames.filter((f): f is JsonObject => isObject(f) && f['phase'] === 'move');
  if (moves.length !== MOVES) problems.push(`${what}: ${moves.length} move frames, not the ${MOVES} the request gives`);
  const ui: number[] = [];
  const drawn = new Map<string, Set<number>>();
  const ids = Array.from({ length: COUNT }, (_, i) => itemId(i));
  for (const id of ids) drawn.set(id, new Set());
  moves.forEach((f, k) => {
    const ms = f['ui_ms'];
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) problems.push(`${what}: move frame ${k} has no UI-thread time: ui_ms ${short(ms)}`);
    else ui.push(ms);
    const anims = f['animations'];
    if (!isObject(anims)) {
      problems.push(`${what}: move frame ${k} reports no animations: ${short(anims)}`);
      return;
    }
    const keys = Object.keys(anims).sort();
    if (keys.length !== COUNT || ids.some((id) => !(id in anims))) {
      problems.push(`${what}: move frame ${k} reports ${keys.length} animations, not the ${COUNT} in view: ${keys.slice(0, 5).join(', ')}`);
    }
    const want = expectedFrame(k);
    for (const id of ids) {
      const a = anims[id];
      if (!isObject(a)) continue;
      if (a['asked'] !== want) problems.push(`${what}: move frame ${k} at t ${(k + 1) * PERIOD}: ${id} asks for frame ${short(a['asked'])}, not ${want}`);
      const d = a['drawn'];
      if (typeof d === 'number') drawn.get(id)?.add(d);
    }
  });
  for (const [id, seen] of drawn) {
    if (seen.size !== FRAMES) problems.push(`${what}: over ${MOVES} frames at 60 Hz ${id} drew ${seen.size} of its ${FRAMES} frames: ${[...seen].sort((a, b) => a - b).join(', ')}`);
  }
  return { p99: ui.length ? percentile(ui, 0.99) : Number.NaN, worst: ui.length ? Math.max(...ui) : Number.NaN, moveFrames: moves.length, problems: problems.slice(0, 40) };
}
