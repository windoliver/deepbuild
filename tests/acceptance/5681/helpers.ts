import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
};
const MIB = 1024 * 1024;

const BUILD_TIMEOUT = 3_600_000;
export const TIMEOUT = 1_800_000;
export const AC2 = '#5681.83d71d39';

const show = (v: unknown, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v, 600)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${show(v, 600)}`).toBe('string');
  return v as string;
}
const blocked = (why: string): never => expect.fail(`BLOCKED: ${why}; this is not a pass`);

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
function cargo(args: string[]): string {
  const run = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...args], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `scripts/lease cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking|^warning|^\s*(\||=|-->)|^\s*\d+ \|/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
export function useDeepShow(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-5681-bin-'));
    error = cargo(['build', '--locked', '--bin', 'deep-show']);
    if (error === '') copyFileSync(join(TARGET, 'debug', exe('deep-show')), join(dir, exe('deep-show')));
  }, BUILD_TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (/cargo could not run/.test(error)) blocked(`${error}: this machine lacks the Rust toolchain`);
    expect(error, 'deep-show builds: scripts/lease cargo build --locked --bin deep-show').toBe('');
    return join(dir, exe('deep-show'));
  };
}
export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-5681-')); made.push(d); return d; };
}

interface Frame { width: number; height: number; rgba: Uint8Array }
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
function decodePng(file: Buffer, what: string): Frame {
  expect(file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), `${what} is a PNG`).toBe(true);
  let pos = 8;
  let width = 0;
  let height = 0;
  let depth = 0;
  let color = 0;
  let interlace = 0;
  const data: Buffer[] = [];
  while (pos < file.length) {
    const length = file.readUInt32BE(pos);
    const type = file.toString('latin1', pos + 4, pos + 8);
    const body = file.subarray(pos + 8, pos + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    pos += 12 + length;
  }
  expect({ depth, interlace, rgbOrRgba: color === 2 || color === 6 }, `${what} is an 8-bit RGB or RGBA PNG with no interlace`).toEqual({ depth: 8, interlace: 0, rgbOrRgba: true });
  const channels = color === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0;
      const b = previous[i]!;
      const c = i >= channels ? previous[i - channels]! : 0;
      const predicted = [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter];
      expect(predicted, `${what}: row ${y} has a known PNG filter`).toBeDefined();
      line[i] = (line[i]! + predicted!) & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * channels]!;
      rgba[o + 1] = line[x * channels + 1]!;
      rgba[o + 2] = line[x * channels + 2]!;
      rgba[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    previous = line;
  }
  return { width, height, rgba };
}

function differences(a: Frame, b: Frame): string | null {
  if (a.width !== b.width || a.height !== b.height) return `${a.width} × ${a.height} px against ${b.width} × ${b.height} px`;
  let count = 0;
  let worst = 0;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < a.rgba.length; i += 4) {
    let d = 0;
    for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(a.rgba[i + c]! - b.rgba[i + c]!));
    if (d === 0) continue;
    count++;
    worst = Math.max(worst, d);
    const x = (i / 4) % a.width;
    const y = Math.floor(i / 4 / a.width);
    box[0] = Math.min(box[0]!, x); box[1] = Math.min(box[1]!, y); box[2] = Math.max(box[2]!, x); box[3] = Math.max(box[3]!, y);
  }
  return count === 0 ? null : `${count} of ${a.width * a.height} px differ, by up to ${worst} code values, within x ${box[0]}–${box[2]}, y ${box[1]}–${box[3]}`;
}

const SESSION = 'sess-5681';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-5681', name: 'Claude Code: toggle binds', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }];
const SIZE: [number, number] = [320, 240];
const CONTROL = 'shown';
const BOUND = ['left', 'right'] as const;

function toggled(def: boolean): JsonObject {
  return { [CONTROL]: { kind: 'toggle', class: 'document', label: 'Shown', role: 'switch', binds: BOUND.map((id) => `items/${id}/visible`), default: def } };
}
function room(left: boolean, right: boolean, def: boolean): JsonObject {
  return {
    format: 1, profile: 'scene', title: 'Two boxes a toggle shows', description: 'The #5681 acceptance tests\' 3D room.', size: SIZE, camera: 'cam',
    requires: { modules: { scene3d: '^1', input: '^1' } }, transport: { span: '4s' }, controls: toggled(def),
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'perspective', position: [0, 4, 10], target: [0, 1, 0], fov: 40 } },
      floor: { id: 'floor', kind: 'mark.box@1', name: 'Floor', order: 'a1', params: { size: [10, 0.2, 6] }, at: { pos: [0, -0.1, 0] } },
      left: { id: 'left', kind: 'mark.box@1', name: 'Left box', order: 'a2', visible: left, params: { size: [2, 2, 2] }, at: { pos: [-2.2, 1, 0] } },
      right: { id: 'right', kind: 'mark.box@1', name: 'Right box', order: 'a3', visible: right, params: { size: [2, 2, 2] }, at: { pos: [2.2, 1, 0] } },
    },
  };
}
function sheet(left: boolean, right: boolean, def: boolean): JsonObject {
  return {
    format: 1, profile: 'figure', title: 'Two cards a toggle shows', description: 'The #5681 acceptance tests\' 2D sheet.', size: SIZE, camera: 'cam',
    requires: { modules: { input: '^1' } }, transport: { span: '4s' }, controls: toggled(def),
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [SIZE[0] / 2, SIZE[1] / 2, 0], view_width: SIZE[0] } },
      left: { id: 'left', kind: 'rect@1', name: 'Left card', order: 'a2', visible: left, params: { box: [30, 60, 110, 120], paint: { fill: { role: 'term_bright_red' } } } },
      right: { id: 'right', kind: 'rect@1', name: 'Right card', order: 'a3', visible: right, params: { box: [180, 60, 110, 120], paint: { fill: { role: 'term_bright_blue' } } } },
    },
  };
}

export type Dimension = '3D' | '2D';
type Surface = 'view' | 'eval' | 'export';
const SURFACES: readonly Surface[] = ['view', 'eval', 'export'];
type Case = 'toggled off' | 'toggled on' | 'written off' | 'written on';
const CASES: readonly Case[] = ['toggled off', 'toggled on', 'written off', 'written on'];
type Drawn = Record<Case, Record<Surface, Frame>>;

const docId = (n: number): string => `01JB5681D${String(n).padStart(17, '0')}`;
const PANELS = { toggled: 'p-toggled', off: 'p-written-off', on: 'p-written-on' } as const;

export function drawToggleCases(bin: string, dir: string, dimension: Dimension): Drawn {
  const make = dimension === '3D' ? room : sheet;
  const ids = { toggled: docId(dimension === '3D' ? 1 : 4), off: docId(dimension === '3D' ? 2 : 5), on: docId(dimension === '3D' ? 3 : 6) };
  const evidence = join(dir, 'evidence');
  const calls: JsonObject[] = [];
  const slots: { at: number; kase: Case; surface: Surface; out?: string }[] = [];
  const add = (c: JsonObject): number => calls.push(c) - 1;
  const draw = (kase: Case, key: keyof typeof ids): void => {
    slots.push({ at: add({ call: 'view', panel: PANELS[key] }), kase, surface: 'view' });
    slots.push({ at: add({ call: 'eval', doc: ids[key], t: 0, pixels: true }), kase, surface: 'eval' });
    const out = join(dir, `${dimension}-${kase.replace(' ', '-')}`);
    slots.push({ at: add({ call: 'export', doc: ids[key], out, range: { still: { t: 0 } }, video: { codec: 'png_seq' } }), kase, surface: 'export', out });
  };
  const presents = [
    add({ call: 'deep_show', session: SESSION, doc: ids.toggled, document: make(true, false, true), include: ['issues'] }),
    add({ call: 'deep_show', session: SESSION, doc: ids.off, document: make(false, false, false), include: ['issues'] }),
    add({ call: 'deep_show', session: SESSION, doc: ids.on, document: make(true, true, true), include: ['issues'] }),
  ];
  const tab = add({ call: 'input', panel: PANELS.toggled, event: { type: 'key', key: 'Tab' } });
  const enterOff = add({ call: 'input', panel: PANELS.toggled, event: { type: 'key', key: 'Enter' } });
  draw('toggled off', 'toggled');
  const enterOn = add({ call: 'input', panel: PANELS.toggled, event: { type: 'key', key: 'Enter' } });
  draw('toggled on', 'toggled');
  draw('written off', 'off');
  draw('written on', 'on');

  const scenario: JsonObject = {
    evidence, sessions: SESSIONS, processes: PROCESSES,
    panels: { [PANELS.toggled]: { rect: [0, 0, ...SIZE] }, [PANELS.off]: { rect: [SIZE[0], 0, ...SIZE] }, [PANELS.on]: { rect: [2 * SIZE[0], 0, ...SIZE] } },
    docs: { [ids.toggled]: { panel: PANELS.toggled }, [ids.off]: { panel: PANELS.off }, [ids.on]: { panel: PANELS.on } },
    calls,
  };
  const replies = runShow(bin, scenario, `the ${dimension} scenario`);
  for (const k of presents) expect(replies[k]!['outcome'], `the ${dimension} document ${String(calls[k]!['doc'])} is presented: ${show(replies[k])}`).toBe('presented');
  expect(obj(replies[tab]!['state'], `the ${dimension} Tab's state`)['focus'], `Tab in the ${dimension} panel focuses the toggle: ${show(replies[tab])}`).toBe(CONTROL);
  for (const [k, value] of [[enterOff, false], [enterOn, true]] as const) {
    expect(appended(replies[k]!), `Enter on the focused ${dimension} toggle appends one entry for it at t 0 with the value ${value}: ${show(replies[k])}`).toEqual([{ control: CONTROL, value, t: 0 }]);
  }
  const drawn = Object.fromEntries(CASES.map((c) => [c, {}])) as Drawn;
  for (const s of slots) {
    const what = `the ${dimension} ${s.surface} ${s.kase}`;
    drawn[s.kase][s.surface] = s.surface === 'export' ? exportedFrame(replies[s.at]!, s.out!, what) : storedFrame(evidence, replies[s.at]!, s.surface, what);
  }
  return drawn;
}

export function judgeToggleCases(dimension: Dimension, drawn: Drawn): string[] {
  const paths = BOUND.map((id) => `items/${id}/visible`).join(' and ');
  for (const s of SURFACES) {
    if (differences(drawn['written off'][s], drawn['written on'][s]) === null) blocked(`the ${dimension} ${s} draws the same frame with ${paths} written false and true, so the bound items show nothing to judge`);
  }
  const failures: string[] = [];
  for (const [kase, written, value] of [['toggled off', 'written off', false], ['toggled on', 'written on', true]] as const) {
    for (const s of SURFACES) {
      const d = differences(drawn[kase][s], drawn[written][s]);
      if (d) failures.push(`${dimension} ${s}: with the toggle at ${value} the frame isn't the document's with ${value} written at ${paths}: ${d}`);
    }
    for (const s of ['eval', 'export'] as const) {
      const d = differences(drawn[kase].view, drawn[kase][s]);
      if (d) failures.push(`${dimension}: with the toggle at ${value} the panel's view and ${s} draw different frames: ${d}`);
    }
  }
  return failures;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}

function runShow(bin: string, scenario: JsonObject, what: string): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${what}: deep-show run did not finish within its timeout`);
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  let parsed: JsonValue;
  try { parsed = JSON.parse(lines[0]!) as JsonValue; } catch { parsed = lines[0]!; }
  const out = obj(parsed, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run takes the scenario; got ${show(out)}`).toBe(true);
  const replies = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(arr(scenario['calls'], 'calls').length);
  return replies;
}

function appended(reply: JsonObject): JsonObject[] {
  return arr(reply['appended'], 'appended').map((e, i) => obj(e, `appended[${i}]`)).map((e) => ({ control: e['control'] ?? null, value: e['value'] ?? null, t: e['t'] ?? null }));
}
function storedFrame(evidence: string, reply: JsonObject, surface: Surface, what: string): Frame {
  const snap = surface === 'view' ? obj(reply['snapshot'], `${what}: snapshot (${show(reply, 800)})`) : obj(arr(reply['snapshots'], `${what}: snapshots (${show(reply, 800)})`)[0], `${what}: snapshots[0]`);
  const sha = str(snap['sha256'], `${what}: its PNG's SHA-256`);
  const path = join(evidence, sha.slice(0, 2), sha.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds ${sha}`).toBe(true);
  const bytes = readFileSync(path);
  expect(createHash('sha256').update(bytes).digest('hex'), `${what}: the stored PNG's bytes hash to its name`).toBe(sha);
  return decodePng(bytes, what);
}
function exportedFrame(reply: JsonObject, out: string, what: string): Frame {
  expect(reply['outcome'], `${what} is exported: ${show(reply)}`).toBe('exported');
  const pngs = existsSync(out) ? readdirSync(out).filter((f) => f.toLowerCase().endsWith('.png')) : [];
  expect(pngs.length, `${what}: the still export wrote one PNG under its out folder`).toBe(1);
  return decodePng(readFileSync(join(out, pngs[0]!)), what);
}
