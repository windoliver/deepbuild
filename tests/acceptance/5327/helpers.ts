import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const SHOW = 'deep-show';

export const AC = '#5327.43879c24';
export const TIMEOUT = 3_600_000;

const shown = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(typeof v === 'object' && v !== null && !Array.isArray(v), `${what} is an object, got ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}

const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
const CARGO_ARGS = ['build', '--locked', '--bin', SHOW, '--no-default-features', '--features', 'full'];
function cargoBuild(): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const run = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...CARGO_ARGS], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${CARGO_ARGS.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(-4000)}`;
  return '';
}

export function useShow(): () => string {
  let dir = '';
  let made = { bin: '', error: 'the build did not run' };
  beforeAll(() => {
    const error = cargoBuild();
    if (error !== '') { made = { bin: '', error }; return; }
    dir = mkdtempSync(join(tmpdir(), 'deep-5327-bin-'));
    const bin = join(dir, SHOW);
    copyFileSync(join(targetDir(), 'debug', SHOW), bin);
    made = { bin, error: '' };
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(made.error, `the binary builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return made.bin;
  };
}

const SESSION = 'sess-alpha';
const DOC = '01JB5327D00000000000000001';
export const SIZE: [number, number] = [640, 480];
export const SAWTOOTH = '20 + 12 * abs(position.x - 2 * floor(position.x / 2) - 1) + 8 * abs(position.z / 1.5 - floor(position.z / 1.5) - 0.5)';

export function sawtoothPlateDoc(): JsonObject {
  return {
    format: 1, profile: 'scene', title: 'A steep sawtooth terrain plate', description: 'A steep sawtooth terrain plate: a #5327 acceptance fixture.',
    size: [...SIZE], camera: 'cam', requires: { modules: { scene3d: '^1' } },
    items: {
      ground: { id: 'ground', name: 'ground', order: 'a0000', kind: 'plate@1', params: { terrain: { height: SAWTOOTH, size: [256, 256], spacing: 1, tile: 64, lod_levels: 1 } } },
      cam: { id: 'cam', name: 'cam', order: 'a0001', kind: 'camera@1', params: { projection: 'perspective', target: [0, 20, 0], orbit: { azimuth: 35, elevation: 40, distance: 360 }, fov: 40, near: 0.5, far: 4000 } },
    },
  };
}

function scenarioOf(evidence: string, document: JsonObject): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: terrain', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } },
    docs: { [DOC]: { panel: 'main' } },
    calls: [{ call: 'deep_show', session: SESSION, doc: DOC, document, include: ['issues'] }, { call: 'eval', doc: DOC, t: 0, pixels: true }],
  };
}

function runShow(bin: string, scenario: JsonObject): JsonObject[] {
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const timedOut = run.error !== undefined && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (run.error && !timedOut) throw Error(`${SHOW} run: ${run.error.message}`);
  expect(timedOut, `${SHOW} run finished within its timeout`).toBe(false);
  expect(run.status, `${SHOW} run exits 0 (${run.signal ?? 'no signal'}); stdout: ${(run.stdout ?? '').slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${SHOW} run: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${SHOW} run: the answer`);
  expect(answer['ok'], `${SHOW} run refused the scenario: ${shown(answer, 3000)}`).toBe(true);
  const replies = arr(answer['replies'], `${SHOW} run: replies`).map((r, i) => obj(r, `${SHOW} run: replies[${i}]`));
  expect(replies.length, `${SHOW} run: one reply per call`).toBe(2);
  return replies;
}

export interface Frame { width: number; height: number; rgb: Uint8Array }

export function drawnFrame(bin: string, document: JsonObject): Frame {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-5327-'));
  try {
    const [showReply, evalReply] = runShow(bin, scenarioOf(evidence, document));
    expect(showReply!['outcome'], `the deep_show is presented: ${shown(showReply)}`).toBe('presented');
    expect(evalReply!['outcome'], `the eval is evaluated: ${shown(evalReply)}`).toBe('evaluated');
    const sha = String(obj(arr(evalReply!['snapshots'], 'the eval\'s snapshots')[0], 'the eval\'s first snapshot')['sha256']);
    const path = join(evidence, sha.slice(0, 2), sha.slice(2));
    expect(existsSync(path), `the evidence store holds the eval's picture ${sha}`).toBe(true);
    const frame = decodePng(readFileSync(path));
    expect([frame.width, frame.height], 'the picture\'s size').toEqual(SIZE);
    return frame;
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export const MATERIAL_HUE = 220;
export const HUE_TOLERANCE = 15;
export const SATURATED = 32;
export const MIN_PLATE_PIXELS = (SIZE[0] * SIZE[1]) / 2;

const hueOf = (r: number, g: number, b: number): number => {
  const max = Math.max(r, g, b); const chroma = max - Math.min(r, g, b);
  const sector = max === r ? ((g - b) / chroma + 6) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  return sector * 60;
};
const hueDistance = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);

export interface HueCounts { total: number; inHue: number; outside: number; byHue: Record<string, number>; first: string[] }

export function hueCounts(frame: Frame): HueCounts {
  const counts: HueCounts = { total: frame.width * frame.height, inHue: 0, outside: 0, byHue: {}, first: [] };
  for (let i = 0; i < counts.total; i++) {
    const [r, g, b] = [frame.rgb[3 * i]!, frame.rgb[3 * i + 1]!, frame.rgb[3 * i + 2]!];
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (chroma === 0) continue;
    const hue = hueOf(r, g, b);
    if (hueDistance(hue, MATERIAL_HUE) <= HUE_TOLERANCE) { counts.inHue++; continue; }
    if (chroma < SATURATED) continue;
    counts.outside++;
    const band = `${Math.floor(hue / 30) * 30}°`;
    counts.byHue[band] = (counts.byHue[band] ?? 0) + 1;
    if (counts.first.length < 10) counts.first.push(`(${i % frame.width}, ${Math.floor(i / frame.width)}) rgb(${r}, ${g}, ${b}) hue ${hue.toFixed(0)}°`);
  }
  return counts;
}

function decodePng(file: Buffer): Frame {
  let at = 8; let width = 0; let height = 0; let color = 0; const data: Buffer[] = [];
  while (at < file.length) {
    const len = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4); color = body[9]!;
      expect([body[8], body[12]], 'the picture is an 8-bit PNG, not interlaced').toEqual([8, 0]);
      expect([2, 6], 'the picture is an RGB or RGBA PNG').toContain(color);
    } else if (type === 'IDAT') data.push(body); else if (type === 'IEND') break;
    at += 12 + len;
  }
  const ch = color === 6 ? 4 : 3; const stride = width * ch; const raw = inflateSync(Buffer.concat(data));
  const rgb = new Uint8Array(width * height * 3); let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!; const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? line[i - ch]! : 0; const b = prev[i]!; const c = i >= ch ? prev[i - ch]! : 0;
      const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
      const pred = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      line[i] = (line[i]! + pred) & 255;
    }
    for (let x = 0; x < width; x++) for (let k = 0; k < 3; k++) rgb[(y * width + x) * 3 + k] = line[x * ch + k]!;
    prev = line;
  }
  return { width, height, rgb };
}
