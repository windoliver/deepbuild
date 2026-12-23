import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Size = [number, number];

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const AC = {
  1: 'AC1 #2758.81dab0bf',
  2: 'AC2 #2758.7d4434fb',
  3: 'AC3 #2758.21879980',
  4: 'AC4 #2758.999efbd8',
  5: 'AC5 #2758.b360cc19',
  6: 'AC6 #2758.8c86fe91',
  7: 'AC7 #2758.15babd71',
  8: 'AC8 #2758.c5728425',
  9: 'AC9 #2758.b3e8cc12',
  10: 'AC10 #2758.268cc622',
} as const;
const TIMEOUT = 7_200_000;
const WAIT_MINUTES = '60';

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const shown = (v: JsonValue | undefined, most = 1500): string => tilde((JSON.stringify(v) ?? 'undefined').slice(0, most));
const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array: ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}
function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string: ${shown(v)}`).toBe('string');
  return v as string;
}
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${tilde(reason)}; this is not a pass`);
}
export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${tilde(reason)}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`these frames draw on macOS's Metal device; this is ${process.platform}`);
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], name: string, what: string): void {
  expect(failures.length, `${what} fails the check, but the check found nothing wrong`).toBeGreaterThan(0);
  expect(failures.some((f) => f.includes(name)), `${what}: a failure names ${name}; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
}

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  return {
    ...env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES,
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}), ...extra,
  };
}

type Program = 'deep-gpu' | 'deep-show';
const BUILD: Record<Program, readonly string[]> = {
  'deep-gpu': ['cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'],
  'deep-show': ['cargo', 'build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'],
};
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const said = (r: SpawnSyncReturns<string>): string =>
  tilde(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n')).slice(-4000);
function leasedBuild(program: Program, tree: string, target: string, into: string): string {
  const args = BUILD[program];
  const r = spawnSync(join(REPO, 'scripts', 'lease'), [...args], { cwd: tree, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv({ CARGO_TARGET_DIR: target }) });
  if (r.status !== 0 && /no grant/i.test(said(r))) return `INCONCLUSIVE: the build of ${program} never started, with no build grant within ${WAIT_MINUTES} minutes: ${said(r)}`;
  if (r.status !== 0) return `scripts/lease ${args.join(' ')} failed: ${said(r)}`;
  copyFileSync(join(target, 'debug', program), into);
  return '';
}
export function useBin(program: Program): () => string {
  let dir = ''; let error = 'not built';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-2758-bin-'));
    error = leasedBuild(program, REPO, TARGET, join(dir, program));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => { expect(error, `${program} builds`).toBe(''); return join(dir, program); };
}
function succeeded(r: SpawnSyncReturns<string>, what: string): string {
  if (r.status !== 0) throw Error(`INCONCLUSIVE: ${what}: ${said(r)}`);
  return r.stdout;
}
function exportedMergeBase(): { sha: string; tree: string } {
  const git = (...args: string[]): string => succeeded(spawnSync('git', args, { cwd: REPO, encoding: 'utf8', env: cleanEnv() }), `git ${args.join(' ')}`);
  const sha = git('merge-base', 'HEAD', 'origin/main').trim();
  const tree = join(REPO, 'target', 'acceptance-2758-base', sha.slice(0, 12)); const whole = join(tree, '.exported');
  if (!existsSync(whole)) {
    rmSync(tree, { recursive: true, force: true });
    mkdirSync(tree, { recursive: true });
    const tar = `${tree}.tar`;
    git('archive', '--format=tar', '-o', tar, sha);
    succeeded(spawnSync('tar', ['-xf', tar, '-C', tree], { encoding: 'utf8' }), 'the merge base unpacks');
    rmSync(tar, { force: true });
    writeFileSync(whole, sha);
  }
  return { sha, tree };
}
export function useMergeBaseGpu(): () => { sha: string; bin: string } {
  let dir = ''; let sha = ''; let error = 'not built';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-2758-base-'));
    try {
      const base = exportedMergeBase();
      sha = base.sha;
      error = leasedBuild('deep-gpu', base.tree, join(base.tree, 'target'), join(dir, 'deep-gpu'));
    } catch (e) { error = (e as Error).message; }
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => { expect(error, `the merge base ${sha.slice(0, 12)}'s deep-gpu builds`).toBe(''); return { sha, bin: join(dir, 'deep-gpu') }; };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-2758-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

function answerOf(bin: string, args: readonly string[], line: JsonObject, calls: number): JsonObject[] {
  const name = tilde(`${bin.split('/').at(-1)} ${args.join(' ')}${isObject(line) && line['planted'] ? ` planted ${String(line['planted'])}` : ''}`);
  const r = spawnSync(bin, [...args], { cwd: REPO, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 2 ** 31, timeout: 3_000_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.status, `${name} exits 0: ${said(r)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${name} answers one line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls);
  return replies;
}
type GpuPlanted = 'leaves_out_drops_shadow_casters' | 'leaves_out_reaches_mirrors' | 'leaves_out_masks_every_path';
export function runGpu(bin: string, out: string, calls: readonly JsonObject[], planted?: GpuPlanted): JsonObject[] {
  return answerOf(bin, ['run', ...(planted ? ['--planted', planted] : [])], { out, calls: [...calls] }, calls.length);
}
const HARDWARE_YES = { hardware: 'yes', emulated: 'no' };
export function runWithRays(bin: string, out: string, calls: readonly JsonObject[], planted?: GpuPlanted): JsonObject[] {
  const args = ['run', '--ray-verdicts', writeJson(out, 'verdicts', HARDWARE_YES), ...(planted ? ['--planted', planted] : [])];
  const [adapter, ...rest] = answerOf(bin, args, { out, calls: [{ call: 'adapter' }, ...calls] }, calls.length + 1);
  const granted = Array.isArray(adapter!['granted']) ? adapter!['granted'] : [];
  if (!granted.includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (granted ${shown(granted)}, ray class ${shown(adapter!['ray_class'])}), so traced light can't be drawn here`);
  return rest;
}

export function frameOf(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was drawn, not refused: ${shown(reply)}`).toBeUndefined();
  return obj(arr(reply['frames'], `${what}: frames`).at(-1), `${what}: its frame`);
}
export function pickAt(reply: JsonObject, what: string): string | null {
  const click = obj(arr(frameOf(reply, what)['clicks'], `${what}: clicks`)[0], `${what}: its click`);
  return click['pick'] === null || click['pick'] === undefined ? null : str(click['pick'], `${what}: the click's pick`).split('#')[0]!;
}

function readNamed(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(hash)}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
export const finalPng = (out: string, frame: JsonObject, what: string): Buffer => readNamed(out, frame['final'], 'png', `${what}: the final target`);
function decodePng(png: Buffer, what: string): { size: Size; rgba: Buffer } {
  let width = 0; let height = 0; let channels = 0; const parts: Buffer[] = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at); const type = png.toString('latin1', at + 4, at + 8); const body = png.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); channels = body[8] === 8 && body[12] === 0 ? ({ 2: 3, 6: 4 } as Record<number, number>)[body[9]!] ?? 0 : 0; }
    if (type === 'IDAT') parts.push(body);
    at += 12 + length;
  }
  expect(channels, `${what} is an 8-bit RGB or RGBA PNG, not interlaced`).toBeGreaterThan(0);
  const raw = inflateSync(Buffer.concat(parts)); const stride = width * channels;
  const rows = Buffer.alloc(height * stride); const rgba = Buffer.alloc(width * height * 4, 255);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? rows[y * stride + i - channels]! : 0; const up = y > 0 ? rows[(y - 1) * stride + i]! : 0; const corner = i >= channels && y > 0 ? rows[(y - 1) * stride + i - channels]! : 0;
      const [dl, du, dc] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
      const guess = [0, left, up, (left + up) >> 1, dl <= du && dl <= dc ? left : du <= dc ? up : corner][filter]!;
      rows[y * stride + i] = (raw[y * (stride + 1) + 1 + i]! + guess) & 255;
    }
  }
  for (let p = 0; p < width * height; p++) for (let c = 0; c < channels; c++) rgba[p * 4 + c] = rows[p * channels + c]!;
  return { size: [width, height], rgba };
}

type Target = 'final' | 'linear' | 'reflection';
export interface Shot { reply: JsonObject; size: Size; idAt: (x: number, y: number) => string | null; held: (id: string) => number; targets: Partial<Record<Target, { bytes: Buffer; stride: number }>> }
function shotOf(out: string, reply: JsonObject, what: string): Shot {
  const frame = frameOf(reply, what);
  const picture = decodePng(readNamed(out, frame['ids'], 'png', `${what}: the object-ID target`), `${what}: the object-ID target`);
  const picks = obj(frame['picks'], `${what}: picks`);
  const [w, h] = picture.size;
  const ids = Array.from({ length: w * h }, (_, p) => {
    const pick = picture.rgba.readUInt32LE(p * 4);
    return pick === 0 ? null : String(picks[String(pick)] ?? `unknown:${pick}`).split('#')[0]!;
  });
  const targets: Shot['targets'] = {};
  if (frame['final']) targets.final = { bytes: decodePng(finalPng(out, frame, what), `${what}: the final target`).rgba, stride: 4 };
  for (const name of ['linear', 'reflection'] as const) if (frame[name]) targets[name] = { bytes: readNamed(out, frame[name], 'f32', `${what}: the ${name} target`), stride: 16 };
  for (const [name, t] of Object.entries(targets)) expect(t.bytes.length, `${what}: the ${name} target holds ${w} × ${h} pixels`).toBe(w * h * t.stride);
  return { reply, size: picture.size, idAt: (x, y) => ids[y * w + x] ?? null, held: (id) => ids.filter((x) => x === id).length, targets };
}
export function shotsOf<K extends string>(out: string, calls: Record<K, JsonObject>, run: (calls: JsonObject[]) => JsonObject[]): Record<K, Shot> {
  const names = Object.keys(calls) as K[];
  const replies = run(names.map((name) => calls[name]));
  return Object.fromEntries(names.map((name, i) => [name, shotOf(out, replies[i]!, `the frame ${name}`)])) as Record<K, Shot>;
}
export function lightAt(shot: Shot, [x, y]: Pixel): [number, number, number] {
  const { bytes } = shot.targets.linear!; const o = (y * shot.size[0] + x) * 16;
  return [bytes.readFloatLE(o), bytes.readFloatLE(o + 4), bytes.readFloatLE(o + 8)];
}
type Pixel = [number, number];
export function pixelsWhere([w, h]: Size, holds: (x: number, y: number) => boolean): Pixel[] {
  const out: Pixel[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (holds(x, y)) out.push([x, y]);
  return out;
}
type Mask = (x: number, y: number) => boolean;
export function grownSilhouette(shot: Shot, id: string, by: number): Mask {
  const [w] = shot.size; const inside = new Set<number>();
  for (const [x, y] of pixelsWhere(shot.size, (px, py) => shot.idAt(px, py) === id)) for (let dy = -by; dy <= by; dy++) for (let dx = -by; dx <= by; dx++) if (x + dx >= 0 && x + dx < w) inside.add((y + dy) * w + x + dx);
  return (x, y) => inside.has(y * w + x);
}
export function partings(got: Shot, want: Shot, skip: Mask, nameOf: (x: number, y: number) => string): string[] {
  const found = new Map<string, { pixels: number; first: string }>();
  const names = Object.keys(want.targets) as Target[];
  for (const [x, y] of pixelsWhere(want.size, (px, py) => !skip(px, py))) {
    const parted = names.filter((name) => {
      const [a, b] = [got.targets[name], want.targets[name]!]; const o = (y * want.size[0] + x) * b.stride;
      return a === undefined || b.bytes.compare(a.bytes, o, o + b.stride, o, o + b.stride) !== 0;
    });
    if (parted.length === 0) continue;
    const name = nameOf(x, y); const seen = found.get(name) ?? { pixels: 0, first: `(${x}, ${y}) in its ${parted.join(' and ')} target` };
    seen.pixels += 1;
    found.set(name, seen);
  }
  return [...found].map(([name, f]) => `${f.pixels} pixels of ${name} differ from the frame whose leaves_out is empty, the first at ${f.first}`);
}

const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1000 },
];
const SESSION = 'sess-alpha';
const ulid = (kind: string, n: number): string => `01JB2758${kind}${String(n).padStart(17, '0')}`;
type ShowPlanted = 'leaves_out_by_any_camera';
function runShow(bin: string, dir: string, fields: JsonObject, calls: readonly JsonObject[]): JsonObject[] {
  return answerOf(bin, ['run'], {
    evidence: mkdtempSync(join(dir, 'evidence-')), sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: the walker', process: { pid: 4100, start: 1000 } } },
    processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } }, ...fields, calls: [...calls],
  }, calls.length);
}
interface Reading { item: string; value: number }
export interface Framed { result: string; row: JsonObject; clearances: Reading[]; shares: (Reading & { occluders: string[] })[]; failed: (measure: string) => string[] }
const idsIn = (v: JsonValue | undefined): string[] => (Array.isArray(v) ? v.map((x) => String(x).split('#')[0]!) : []);
export function framing(bin: string, dir: string, document: JsonObject, check: JsonObject, planted?: ShowPlanted): Framed {
  const [doc, claim, req] = [ulid('D', 1), `claim:${ulid('C', 1)}`, `req:${ulid('Q', 1)}`];
  const what = `camera.framing on ${String(document['title'])}`;
  const [verdict] = runShow(bin, dir, {
    docs: { [doc]: { panel: 'main', document } }, ...(planted ? { planted } : {}),
    claims: { [claim]: { session: SESSION, deliverables: [doc], requirements: [{ id: req, check: { kind: 'camera.framing', ...check } }] } },
  }, [{ call: 'verdict', claim }]);
  const row = obj(arr(verdict!['requirements'], `${what}: the verdict's requirements`)[0], `${what}: its row`);
  const issues = (Array.isArray(row['issues']) ? row['issues'] : []).filter(isObject).filter((i) => i['severity'] === 'error' || i['severity'] === 'warning');
  const results = (Array.isArray(row['results']) ? row['results'] : []).filter(isObject);
  const entries = (key: string): JsonObject[] => results.flatMap((r) => (Array.isArray(r[key]) ? r[key].filter(isObject) : []));
  const measured = (i: JsonObject): JsonValue | undefined => i['measure'] ?? (isObject(i['actual']) ? i['actual']['measure'] : undefined);
  return {
    result: String(row['result']), row,
    clearances: entries('paths').filter((p) => p['measure'] === 'clearance').map((p) => ({ item: String(p['item']).split('#')[0]!, value: Number(p['value']) })),
    shares: entries('occluded').map((o) => ({ item: String(o['item']).split('#')[0]!, value: Number(o['share']), occluders: idsIn(o['occluders']) })),
    failed: (measure) => issues.filter((i) => measured(i) === measure).flatMap((i) => idsIn(i['ids'])),
  };
}
interface Shown { outcome: string; errors: { code: string; said: string }[]; reply: JsonObject }
export function presented(bin: string, dir: string, document: JsonObject): Shown {
  const doc = ulid('D', 1); const payload = JSON.parse(JSON.stringify(document)) as JsonObject;
  delete payload['id']; delete payload['layers'];
  for (const item of Object.values(obj(payload['items'], 'items'))) delete (item as JsonObject)['layer'];
  const [reply] = runShow(bin, dir, { docs: { [doc]: { panel: 'main' } } }, [{ call: 'deep_show', session: SESSION, doc, document: payload, include: ['issues'] }]);
  const errors = (Array.isArray(reply!['issues']) ? reply!['issues'] : []).filter(isObject).filter((i) => i['severity'] === 'error');
  return { outcome: String(reply!['outcome']), errors: errors.map((i) => ({ code: String(i['code']), said: JSON.stringify([i['path'], i['ids'], i['what'], i['actual']] as JsonValue) })), reply: reply! };
}
