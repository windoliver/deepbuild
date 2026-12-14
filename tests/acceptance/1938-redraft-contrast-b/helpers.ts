import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };

export const CRITERION = '#1938.f19b61dd';
export const TIMEOUT = 3_600_000;
export const WCAG_MIN = 4.5;
export const PLANTED_MIN_3 = 'contrast_min_3';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
const CARGO_ENV = { CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };

function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const brief = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${brief(v)}`).toBe(true);
  return v as JsonValue[];
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`a 3D revision is drawn on macOS's Metal device; this is ${process.platform}`);
}

export function useBuiltShow(): () => string {
  let dir = '';
  let built: { bin: string; error: string; ran: boolean } | undefined;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1938-contrast-b-bin-'));
    const r = spawnSync('cargo', CARGO_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...CARGO_ENV } });
    if (r.error) { built = { bin: '', error: `cargo could not run: ${r.error.message}`, ran: false }; return; }
    if (r.status !== 0) {
      const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l));
      built = { bin: '', error: `cargo ${CARGO_ARGS.join(' ')} failed:\n${lines.join('\n').slice(-4000)}`, ran: true };
      return;
    }
    const bin = join(dir, 'deep-show');
    copyFileSync(join(TARGET, 'debug', 'deep-show'), bin);
    built = { bin, error: '', ran: true };
  }, 7_200_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return (): string => {
    if (!built) throw Error('the build never ran');
    if (!built.ran) inconclusive(built.error);
    expect(built.error, `the binary builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return built.bin;
  };
}

export function useEvidenceFolders(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-1938-contrast-b-')); made.push(d); return d; };
}

export function runShow(bin: string, scenario: JsonObject): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const timedOut = r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (r.error && !timedOut) throw Error(`deep-show run: ${r.error.message}`);
  expect(timedOut, 'deep-show run finished within its timeout').toBe(false);
  expect(r.status, `deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-show run: one answer line').toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, 'deep-show run: the answer');
  expect(out['ok'], `deep-show run answers the scenario ok: ${brief(out, 3000)}`).toBe(true);
  const replies = arr(out['replies'], 'deep-show run: replies').map((v, i) => obj(v, `deep-show run: replies[${i}]`));
  expect(replies.length, 'deep-show run: one reply per call').toBe(arr(scenario['calls'], 'the calls').length);
  return replies;
}

const ALPHA = { id: 'sess-alpha', thread: 'thread-alpha', name: 'An agent checking its labels', process: { pid: 4100, start: 1_000 } } as const;
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 },
  { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
const LAYER = 'alpha-main';
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const docId = (n: number): string => ulid('01JB1938B', n);
export const claimId = (n: number): string => `claim:${ulid('01JB1938C', n)}`;
const LABEL = 'label';
const reqOfClaim = (claim: string): string => `req:${claim.slice(-26)}`;

export function labelSceneInRole(role: string): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, 5], target: [0, 0, 0], fov: 40 } },
    [LABEL]: { kind: 'mark.text@1', params: { text: 'Lens 35 mm', size: 32, paint: { fill: { role } } } },
  };
  let k = 0;
  const placed: JsonObject = {};
  for (const [id, item] of Object.entries(items)) placed[id] = { id, name: id, order: `a${k++}`, layer: LAYER, ...item };
  return {
    format: 1, profile: 'figure', title: 'A label', description: `A label in the ${role} role on the frame's ground.`,
    size: [320, 240], camera: 'cam', requires: { modules: { scene3d: '^1', loop: '^1' } },
    layers: { [LAYER]: { writer: `agent:${ALPHA.thread}`, title: ALPHA.name, order: 'a0' } },
    items: placed,
  };
}

export function scenarioOf(evidence: string, docs: Record<string, JsonObject>, claims: Record<string, string>, calls: JsonObject[], planted?: string): JsonObject {
  return {
    evidence, processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } },
    sessions: { [ALPHA.id]: { thread: ALPHA.thread, name: ALPHA.name, process: { ...ALPHA.process } } },
    docs: Object.fromEntries(Object.entries(docs).map(([d, document]) => [d, { panel: 'main', document }])),
    claims: Object.fromEntries(Object.entries(claims).map(([claim, doc]) => [claim, { session: ALPHA.id, deliverables: [doc], requirements: [{ id: reqOfClaim(claim), check: { kind: 'render.contrast' } }] }])),
    ...(planted ? { planted } : {}),
    calls,
  };
}

export const verdictCall = (claim: string): JsonObject => ({ call: 'verdict', claim });
export const renderBackCall = (doc: string, rev: number): JsonObject => ({ call: 'render_back', session: ALPHA.id, doc, rev });
export const patchCall = (doc: string, base: number, ops: readonly JsonObject[]): JsonObject =>
  ({ call: 'deep_show', session: ALPHA.id, doc, patch: { patch: ulid('01JB1938P', base + 1), doc, base, reason: 'the fix render.contrast names', ops: [...ops] } });

interface Image { width: number; height: number; rgba: Uint8Array }
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
function decodePng(file: Buffer): Image {
  if (!file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('not a PNG');
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const length = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`PNG is depth ${depth}, color type ${color}, interlace ${interlace}; the reader takes 8-bit RGB or RGBA, no interlace`);
  const channels = color === 6 ? 4 : 3; const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0; const x = line[i]!;
      const v = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : filter === 4 ? x + paeth(a, b, c) : NaN;
      if (Number.isNaN(v)) throw Error(`PNG filter ${filter}`);
      line[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * channels]!; rgba[o + 1] = line[x * channels + 1]!; rgba[o + 2] = line[x * channels + 2]!; rgba[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    previous = line;
  }
  return { width, height, rgba };
}

function gateDrawn(reply: JsonObject, what: string): void {
  const code = reply['code'] ?? reply['reason'];
  if (code === 'unsupported_platform' || code === 'gpu_unavailable' || code === 'software_adapter') inconclusive(`${what} reports ${String(code)}: this machine has no GPU to draw on`);
}
export function snapshotOf(evidence: string, reply: JsonObject, rev: number, what: string): Image {
  gateDrawn(reply, what);
  expect(reply['outcome'], `${what} is presented: ${brief(reply)}`).toBe('presented');
  expect(reply['rev'], `${what} draws revision ${rev}`).toBe(rev);
  const snap = obj(arr(reply['snapshots'], `${what}: snapshots`)[0], `${what}: snapshots[0]`);
  const sha = String(snap['sha256']);
  const path = join(evidence, sha.slice(0, 2), sha.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds the snapshot ${sha}`).toBe(true);
  return decodePng(readFileSync(path));
}

type Rgb = [number, number, number];
const linearChannel = (c8: number): number => { const c = c8 / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const relativeLuminance = ([r, g, b]: Rgb): number => 0.2126 * linearChannel(r) + 0.7152 * linearChannel(g) + 0.0722 * linearChannel(b);
function wcagRatio(a: Rgb, b: Rgb): number {
  const [la, lb] = [relativeLuminance(a), relativeLuminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

interface TextReading { ratio: number; ink: Rgb; ground: Rgb; inkPx: number }
export const describeReading = (r: TextReading): string =>
  `${r.ratio.toFixed(3)}:1, ink rgb(${r.ink.join(', ')}) over ${r.inkPx} px on ground rgb(${r.ground.join(', ')})`;
function mostCommon(image: Image, keep: (rgb: Rgb) => boolean): { rgb: Rgb; count: number } | null {
  const counts = new Map<number, number>();
  for (let i = 0; i < image.width * image.height; i++) {
    const rgb: Rgb = [image.rgba[i * 4]!, image.rgba[i * 4 + 1]!, image.rgba[i * 4 + 2]!];
    if (!keep(rgb)) continue;
    const key = (rgb[0] << 16) | (rgb[1] << 8) | rgb[2];
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best: { rgb: Rgb; count: number } | null = null;
  for (const [key, count] of counts) if (!best || count > best.count) best = { rgb: [(key >> 16) & 255, (key >> 8) & 255, key & 255], count };
  return best;
}
export function readTextOnGround(image: Image, what: string): TextReading {
  const ground = mostCommon(image, () => true);
  expect(ground, `${what}: the snapshot has pixels`).not.toBeNull();
  const g = ground!.rgb;
  const ink = mostCommon(image, (rgb) => rgb[0] !== g[0] || rgb[1] !== g[1] || rgb[2] !== g[2]);
  expect(ink !== null && ink.count >= 50, `${what}: the label draws at least 50 px of one color off the ground ${JSON.stringify(g)}, got ${JSON.stringify(ink)}`).toBe(true);
  return { ratio: wcagRatio(ink!.rgb, g), ink: ink!.rgb, ground: g, inkPx: ink!.count };
}

interface Issue { code: string; severity: string; ids: string[]; path: string; raw: JsonObject }
interface Row { result: string; issues: Issue[]; raw: JsonObject }
export function contrastRowOf(verdict: JsonObject, claim: string, what: string): Row {
  const rows = arr(verdict['requirements'], `${what}: the verdict's requirements: ${brief(verdict)}`).filter(isObject);
  const raw = rows.find((r) => r['id'] === reqOfClaim(claim));
  expect(raw, `${what}: the verdict has a row for render.contrast: ${brief(verdict)}`).toBeDefined();
  const issues = (Array.isArray(raw!['issues']) ? raw!['issues'] : []).filter(isObject).map((o) => ({
    code: typeof o['code'] === 'string' ? o['code'] : '', severity: String(o['severity']),
    ids: Array.isArray(o['ids']) ? o['ids'].filter((x): x is string => typeof x === 'string').map((s) => s.split('#')[0]!) : [],
    path: typeof o['path'] === 'string' ? o['path'] : '', raw: o,
  }));
  return { result: String(raw!['result']), issues, raw: raw! };
}
export function gateRow(row: Row, what: string): void {
  if (row.result === 'PASS' || row.result === 'FAIL') return;
  const listed = [...(Array.isArray(row.raw['blocked']) ? row.raw['blocked'] : []), ...(Array.isArray(row.raw['inconclusive']) ? row.raw['inconclusive'] : [])].filter(isObject);
  const gpu = listed.map((b) => String(b['code'])).find((c) => ['gpu_unavailable', 'unsupported_platform', 'software_adapter'].includes(c));
  if (gpu) inconclusive(`${what} is ${row.result} with ${gpu}: this machine has no GPU to draw on`);
}

const PATCH_OPS = ['create', 'set', 'unset', 'delete', 'move', 'reorder', 'rows', 'break_out'];
function fixOpsOf(issue: Issue): JsonObject[] | null {
  const pick = (v: JsonValue | undefined): JsonValue[] | null => (Array.isArray(v) ? v : isObject(v) && Array.isArray(v['ops']) ? v['ops'] : null);
  const list = pick(issue.raw['fix_ops']) ?? pick(issue.raw['fix']);
  return list !== null && list.length > 0 && list.every(isObject) ? list : null;
}
const namesLabel = (issue: Issue): boolean => issue.ids.includes(LABEL) || issue.path === `items/${LABEL}` || issue.path.startsWith(`items/${LABEL}/`);
const counted = (row: Row): Issue[] => row.issues.filter((i) => i.severity === 'error' || i.severity === 'warning');

export function faultFix(row: Row, what: string): { failures: string[]; ops: JsonObject[] } {
  if (row.result !== 'FAIL') return { failures: [`${what}: render.contrast is ${row.result}, not FAIL: ${brief(row.raw)}`], ops: [] };
  const named = counted(row).filter((i) => i.severity === 'error' && i.code !== '' && namesLabel(i));
  if (named.length === 0) return { failures: [`${what}: no error with a code names the label: ${brief(row.raw)}`], ops: [] };
  const fixed = named.find((i) => fixOpsOf(i) !== null);
  if (!fixed) return { failures: [`${what}: the error naming the label carries no fix as patch ops: ${brief(named.map((i) => i.raw))}`], ops: [] };
  const ops = fixOpsOf(fixed)!;
  const failures: string[] = [];
  for (const op of ops) if (!PATCH_OPS.includes(String(op['op']))) failures.push(`${what}: the fix's op ${brief(op, 400)} is no patch op (${PATCH_OPS.join(', ')})`);
  if (!ops.some((op) => op['id'] === LABEL)) failures.push(`${what}: no op of the fix targets the label: ${brief(ops)}`);
  return { failures, ops };
}
export function cleanFailures(row: Row, what: string): string[] {
  const failures: string[] = [];
  if (row.result !== 'PASS') failures.push(`${what}: render.contrast is ${row.result}, not PASS: ${brief(row.raw)}`);
  for (const i of counted(row)) failures.push(`${what}: render.contrast raises ${i.code} (${i.severity}): ${brief(i.raw, 600)}`);
  return failures;
}
