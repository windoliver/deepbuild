import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const AC = {
  1: 'AC1 #473.edecca81',
  2: 'AC2 #473.1e7080f5',
} as const;

export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(typeof value === 'object' && value !== null && !Array.isArray(value), `${what} is an object, got ${shown(value)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${shown(value)}`).toBe(true);
  return value as JsonValue[];
}
export function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${shown(value)}`).toBe(true);
  return value as number;
}
export function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${shown(value)}`).toBe('string');
  return value as string;
}
export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const SHA = /^[0-9a-f]{64}$/;

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} fails this check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const name of names) {
    expect(failures.some((f) => f.includes(name)), `${what}: a failure names ${name}; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
  }
}
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws these frames on macOS's Metal device; this is ${process.platform}`);
}

export const ENTRY = join('packages', 'jobs', 'import', 'gcode', 'gcode.mjs');
export const PARAMS: JsonObject = { from: 'gcode' };
export const TOOL_PLANT_ENV = 'DEEP_473_PLANT';
export type ToolPlanted = 'gcode_ignores_g92' | 'gcode_ignores_g20';

export type Kind = 'rapid' | 'feed' | 'extrude';
export interface Move { kind: Kind; at: V3 }
export interface Line { text: string; move?: Move }

const MM = 0.001;
const INCH_MM = 25.4;
export const canvasPoint = (x: number, y: number, z: number): V3 => [x * MM, z * MM, -y * MM];
export const gcodeFile = (lines: readonly Line[]): Buffer => Buffer.from(`${lines.map((l) => l.text).join('\n')}\n`, 'utf8');

const extrude = (x: number, y: number, z: number): Move => ({ kind: 'extrude', at: canvasPoint(x, y, z) });
export const TWO_SQUARES: readonly Line[] = [
  { text: 'G21' },
  { text: 'G90' },
  { text: 'M82' },
  { text: 'G0 X0 Y0 Z0.2 F6000', move: { kind: 'rapid', at: canvasPoint(0, 0, 0.2) } },
  { text: 'G1 X20 Y0 E0.8 F1200', move: extrude(20, 0, 0.2) },
  { text: 'G1 X20 Y20 E1.6', move: extrude(20, 20, 0.2) },
  { text: 'G1 X0 Y20 E2.4', move: extrude(0, 20, 0.2) },
  { text: 'G1 X0 Y0 E3.2', move: extrude(0, 0, 0.2) },
  { text: 'G92 E0' },
  { text: 'G0 Z0.4', move: { kind: 'rapid', at: canvasPoint(0, 0, 0.4) } },
  { text: 'G1 X20 Y0 E0.8', move: extrude(20, 0, 0.4) },
  { text: 'G1 X20 Y20 E1.6', move: extrude(20, 20, 0.4) },
  { text: 'G1 X0 Y20 E2.4', move: extrude(0, 20, 0.4) },
  { text: 'G1 X0 Y0 E3.2', move: extrude(0, 0, 0.4) },
  { text: 'G20' },
  { text: 'G91' },
  { text: 'G0 X0.5', move: { kind: 'rapid', at: canvasPoint(0.5 * INCH_MM, 0, 0.4) } },
];
export const SECOND_SQUARE_FIRST_SIDE = 11;
export const INCH_RAPID = 17;

export const QUARTER_ARC: readonly Line[] = [
  { text: 'G21' },
  { text: 'G90' },
  { text: 'G0 X10 Y0 Z1 F3000' },
  { text: 'G2 X0 Y-10 I-10 J0 F600' },
];
export const QUARTER_ARC_AFTER_G18: readonly Line[] = [QUARTER_ARC[0]!, QUARTER_ARC[1]!, { text: 'G18' }, ...QUARTER_ARC.slice(2)];
export const ARC = { line: 4, lineAfterG18: 5, center: canvasPoint(0, 0, 1), radius: 10 * MM, end: canvasPoint(0, -10, 1), chords: 90 } as const;

export interface ToolAnswer { outputs?: Record<string, Buffer>; refused?: string }
export function runGcodeTool(lines: readonly Line[], planted?: ToolPlanted): ToolAnswer {
  const path = join(REPO, ENTRY);
  expect(existsSync(path), `the G-code import tool's entry ${ENTRY} exists`).toBe(true);
  const env: NodeJS.ProcessEnv = { PATH: process.env['PATH'], HOME: tmpdir(), ...(planted ? { [TOOL_PLANT_ENV]: planted } : {}) };
  const request = { params: PARAMS, inputs: { file: gcodeFile(lines).toString('base64') } };
  const run = spawnSync(process.execPath, [path], { cwd: dirname(path), env, input: `${JSON.stringify(request)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 300_000, killSignal: 'SIGKILL' });
  const name = `node ${ENTRY}${planted ? ` with ${TOOL_PLANT_ENV}=${planted}` : ''}`;
  expect(run.error, `${name} ran`).toBeUndefined();
  expect(run.status, `${name} exited 0; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const answers = (run.stdout ?? '').split('\n').filter((l) => l.trim() !== '');
  expect(answers.length, `${name}: one answer line`).toBe(1);
  const answer = obj(JSON.parse(answers[0]!) as JsonValue, `${name}: the answer`);
  if (typeof answer['refused'] === 'string') return { refused: answer['refused'] };
  const outputs = obj(answer['outputs'], `${name}: outputs`);
  return { outputs: Object.fromEntries(Object.entries(outputs).map(([k, v]) => [k, Buffer.from(str(v, `${name}: outputs.${k}`), 'base64')])) };
}

export interface Row { kind: string; at: V3 }
export const HEADER = 'x,y,z,kind,feed';
export function toolpathOf(answer: ToolAnswer, what: string): Row[] {
  expect(answer.refused, `${what} imports, not refused`).toBeUndefined();
  const table = answer.outputs?.['table'];
  expect(table, `${what} writes its toolpath table`).toBeDefined();
  const [head, ...body] = table!.toString('utf8').split(/\r?\n/).filter((l) => l !== '');
  expect(head, `${what}: the toolpath table's header`).toBe(HEADER);
  return body.map((text, i) => {
    const cells = text.split(',');
    expect(cells.length, `${what}: row ${i + 1} holds ${HEADER.split(',').length} cells: ${text}`).toBe(5);
    const at = cells.slice(0, 3).map((v, k) => num(Number(v), `${what}: row ${i + 1}'s ${'xyz'[k]}`)) as V3;
    return { kind: cells[3]!, at };
  });
}

const sig = (v: number): string => String(Number(v.toPrecision(6)));
export const point = (p: readonly number[]): string => `(${p.map(sig).join(', ')})`;
const minus = (a: readonly number[], b: readonly number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const length = (v: readonly number[]): number => Math.hypot(v[0]!, v[1]!, v[2]!);

export function toolpathFailures(rows: readonly Row[], lines: readonly Line[]): string[] {
  const failures: string[] = [];
  const want = lines.flatMap((l, i) => (l.move ? [{ line: i + 1, text: l.text, ...l.move }] : []));
  if (rows.length !== want.length) failures.push(`the table holds ${rows.length} rows, not one for each of the ${want.length} moves`);
  const extrudes = rows.filter((r) => r.kind === 'extrude').length;
  const wantExtrudes = want.filter((w) => w.kind === 'extrude').length;
  if (extrudes !== wantExtrudes) failures.push(`${extrudes} extrude rows in all, not ${wantExtrudes}`);
  want.forEach((w, i) => {
    const row = rows[i];
    if (!row) return;
    const where = `line ${w.line} (${w.text})`;
    if (row.kind !== w.kind) failures.push(`${where}: its row is ${row.kind}, not ${w.kind}`);
    if (length(minus(row.at, w.at)) > 1e-9) {
      const moved = i > 0 ? ` after moving ${point(minus(row.at, rows[i - 1]!.at))} m` : '';
      const wantMoved = i > 0 ? ` after moving ${point(minus(w.at, want[i - 1]!.at))} m` : '';
      failures.push(`${where}: its row ends at ${point(row.at)} m${moved}, not ${point(w.at)} m${wantMoved}`);
    }
  });
  return failures;
}

export function arcFailures(rows: readonly Row[]): string[] {
  const failures: string[] = [];
  const where = `the arc on line ${ARC.line}`;
  const chords = rows.slice(1);
  if (chords.length !== ARC.chords) failures.push(`${where} flattens to ${chords.length} chords, not ${ARC.chords}`);
  const angleOf = (p: V3): number => Math.atan2(p[2] - ARC.center[2], p[0] - ARC.center[0]);
  chords.forEach((c, i) => {
    const off = Math.hypot(Math.hypot(c.at[0] - ARC.center[0], c.at[2] - ARC.center[2]) - ARC.radius, c.at[1] - ARC.center[1]);
    if (off > 1e-9) failures.push(`${where}: chord ${i + 1} ends at ${point(c.at)} m, ${off.toExponential(2)} m off its circle`);
    if (c.kind !== 'feed') failures.push(`${where}: chord ${i + 1} is ${c.kind}, not feed`);
    const from = rows[i]!.at;
    let turn = Math.abs(angleOf(c.at) - angleOf(from));
    if (turn > Math.PI) turn = 2 * Math.PI - turn;
    if (turn > Math.PI / 180 + 1e-12) failures.push(`${where}: chord ${i + 1} spans ${sig((turn * 180) / Math.PI)}°, past 1°`);
  });
  const last = chords.at(-1);
  if (last && length(minus(last.at, ARC.end)) > 1e-9) failures.push(`${where} ends at ${point(last.at)} m, not at its end ${point(ARC.end)} m`);
  return failures;
}

export function lineOf(answer: ToolAnswer, what: string): JsonObject {
  expect(answer.refused, `${what} imports, not refused`).toBeUndefined();
  const bytes = answer.outputs?.['fragment'];
  expect(bytes, `${what} writes its fragment`).toBeDefined();
  const fragment = obj(JSON.parse(bytes!.toString('utf8')) as JsonValue, `${what}: the fragment`);
  expect(fragment['format'], `${what}: the fragment is a whole document of format 1`).toBe(1);
  const lines = Object.values(obj(fragment['items'], `${what}: the fragment's items`)).map((v, i) => obj(v, `${what}: item ${i}`)).filter((item) => item['kind'] === 'mark.line@1');
  expect(lines.length, `${what}: the fragment holds one mark.line@1`).toBe(1);
  const line = lines[0]!;
  expect(obj(line['params'], `${what}: the line's params`)['mode'], `${what}: the line is in segments mode`).toBe('segments');
  return line;
}
export const segmentCount = (line: JsonObject, what: string): number => arr(obj(line['params'], `${what}: params`)['points'], `${what}: points`).length / 2;

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-gpu'];
export function buildGpu(): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const run = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...CARGO_ARGS], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  expect(run.error, `cargo ${CARGO_ARGS.join(' ')} ran`).toBeUndefined();
  expect(run.status, `cargo ${CARGO_ARGS.join(' ')} built:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(0, 4000)}`).toBe(0);
  return join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', exe('deep-gpu'));
}

export function runGpu(bin: string, out: string, calls: JsonObject[]): JsonObject[] {
  const name = 'deep-gpu run';
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  expect(run.error, `${name} ran and finished within its timeout`).toBeUndefined();
  const stdout = run.stdout ?? '';
  expect(run.status, `${name} exited 0; stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} refused the calls: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], 'replies').map((r, i) => obj(r, `replies[${i}]`));
  expect(replies.length, 'one reply per call').toBe(calls.length);
  return replies;
}
export function finalPng(out: string, reply: JsonObject, what: string): Buffer {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was drawn, not refused: ${shown(reply)}`).toBeUndefined();
  const frames = arr(reply['frames'], `${what}: frames`);
  expect(frames.length, `${what}: one frame`).toBe(1);
  const hash = obj(frames[0], `${what}: frames[0]`)['final'];
  expect(hash, `${what}: the final target is written, named by its SHA-256`).toMatch(SHA);
  const file = readFileSync(join(out, `${String(hash)}.png`));
  expect(sha256(file), `${what}: the final's file hashes to its name`).toBe(hash);
  return file;
}

export const LOOK: JsonObject = {
  id: 'look-473', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #473 acceptance look.',
  palette: { paper: '#e9eaec', graphite: '#1b1d22', slate: '#5b616b', blue: '#1f4fd6' },
  roles: { ground: 'paper', ink: 'graphite', muted: 'slate', accent: 'blue' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

export const SHOT_SIZE: [number, number] = [640, 360];
export function sceneWith(id: string, line: JsonObject, position: V3, target: V3): JsonObject {
  const item = (key: string, order: number, body: JsonObject): JsonObject => ({ id: key, name: key, order: `a${order}`, layer: 'main', ...body });
  const placed: JsonObject = { kind: 'mark.line@1', params: line['params'] ?? null, ...(line['at'] ? { at: line['at'] } : {}) };
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #473 acceptance view of an imported toolpath.`, size: SHOT_SIZE, camera: 'cam', transport: { span: '60s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } },
    items: {
      cam: item('cam', 0, { kind: 'camera@1', params: { projection: 'perspective', position, target, fov: 40, near: 0.001, far: 10 } }),
      sky: item('sky', 1, { kind: 'sky@1', params: { top: [0.85, 0.85, 0.85, 1], low: [0.85, 0.85, 0.85, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } }),
      toolpath: item('toolpath', 2, placed),
    },
  };
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}
export const view3dCall = (doc: string): JsonObject => ({ call: 'view3d', doc, look: LOOK, size: SHOT_SIZE, frames: 1, capture: [0], targets: ['final'] });
