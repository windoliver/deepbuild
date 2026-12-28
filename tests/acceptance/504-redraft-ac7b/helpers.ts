import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { decodePng, type Image } from '../424/helpers.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Rgb = [number, number, number];
export type { Image };

export const CRITERION = '#504.94ba2936';
export const TIMEOUT = 3_600_000;
export const FLICKS = 705_600_000;
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const MIB = 1024 * 1024;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list, got ${show(v)}`).toBe(true);
  return v as JsonValue[];
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is text, got ${show(v)}`).toBe('string');
  return v as string;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}

const BUILD = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
function buildDeepShow(): string {
  const env: NodeJS.ProcessEnv = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0', NO_COLOR: '1' };
  const run = spawnSync('cargo', BUILD, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * MIB });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${BUILD.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download|Updating|Locking/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
export function useDeepShow(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-504-ac7b-bin-'));
    error = buildDeepShow();
    if (error === '') copyFileSync(join(targetDir(), 'debug', 'deep-show'), join(dir, 'deep-show'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `deep-show builds: cargo ${BUILD.join(' ')}`).toBe('');
    return join(dir, 'deep-show');
  };
}
export function useFolder(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-504-ac7b-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export const SIZE: [number, number] = [320, 240];
const CASE_BOX: [number, number, number, number] = [80, 60, 160, 120];
const INSET = 8;
export const UNPICKED_ROLE = 'muted';
export const COLORS = [
  { name: 'red', label: 'Red', role: 'term_bright_red' },
  { name: 'green', label: 'Green', role: 'term_bright_green' },
  { name: 'blue', label: 'Blue', role: 'term_bright_blue' },
] as const;
export const DOC = '01JB504D000000000000000007';
const PANEL = 'main';
const SESSION = 'sess-504-color';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-504-color', name: 'An agent session: a case in three colors', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }];

export function caseDoc(cls: 'view' | 'document'): JsonObject {
  return {
    format: 1, id: DOC, profile: 'figure', title: 'A case in three colors', description: `A product case whose color a ${cls}-class choice picks from a variant set.`,
    size: SIZE, camera: 'cam', seed: 504, transport: { span: '8s', frame_rate: [10, 1] }, requires: { modules: { input: '^1' } },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [SIZE[0] / 2, SIZE[1] / 2, 0], view_width: SIZE[0] } },
      case: { id: 'case', kind: 'rect@1', name: 'Case', order: 'a1', role: 'part', params: { box: CASE_BOX, paint: { fill: { role: UNPICKED_ROLE } } }, at: { pos: [0, 0, 0] } },
    },
    variants: {
      color: { options: COLORS.map((c) => ({ name: c.name, label: c.label, patch: [{ op: 'set', path: 'items/case/params/paint/fill/role', value: c.role }] })) },
    },
    controls: { color: { kind: 'choice', class: cls, label: 'Case color', role: 'radiogroup', variant: 'color' } },
  };
}

export class Script {
  readonly calls: JsonObject[] = [];
  at(seconds: number, call: JsonObject): number {
    this.calls.push({ ...call, at: Math.round(seconds * FLICKS) });
    return this.calls.length - 1;
  }
}
export const present = (document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc: DOC, document, include: ['issues'] });
export const pick = (value: string): JsonObject => ({ call: 'input', panel: PANEL, event: { type: 'control', control: 'color', value } });
export const view = (): JsonObject => ({ call: 'view', panel: PANEL });
export const revisions = (): JsonObject => ({ call: 'revisions', doc: DOC });
export const exportFilm = (out: string): JsonObject => ({ call: 'export', doc: DOC, out, video: { codec: 'png_seq' }, frame_rate: [10, 1] });

export function runShow(bin: string, evidence: string, calls: JsonObject[], what: string): JsonObject[] {
  const scenario = {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { [PANEL]: { rect: [0, 0, SIZE[0], SIZE[1]] } }, docs: { [DOC]: { panel: PANEL } },
    clock: { refresh_hz: 60, lead: 0, check: 0 }, calls,
  };
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  if (r.error) throw Error(`${what}: deep-show run: ${r.error.message}`);
  expect(r.status, `${what}: deep-show run exits 0; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: deep-show run writes one answer line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run takes the scenario: ${show(out, 3000)}`).toBe(true);
  const replies = arr(out['replies'], `${what}: replies`).map((v, i) => obj(v, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(calls.length);
  return replies;
}

export function presented(reply: JsonObject | undefined, what: string): void {
  const r = obj(reply, what);
  const issues = (Array.isArray(r['issues']) ? r['issues'] : []).filter(isObject);
  expect(r['outcome'], `${what} is presented: ${show(r, 3000)}`).toBe('presented');
  expect(issues.filter((i) => i['severity'] === 'error').map((i) => show(i, 600)), `${what} is presented with no error`).toEqual([]);
}

export function lookRoleColor(role: string): Rgb {
  const look = JSON.parse(readFileSync(join(REPO, 'crates/deep-canvas-marks/looks/clean.json'), 'utf8')) as JsonObject;
  const light = obj(obj(look['themes'], 'the clean look: themes')['light'], 'the clean look: themes.light');
  const roles = { ...obj(look['roles'], 'the clean look: roles'), ...(isObject(light['roles']) ? light['roles'] : {}) };
  const hex = str(obj(look['palette'], 'the clean look: palette')[str(roles[role], `the clean look's role ${role}`)], `the clean look's color for ${role}`);
  expect(hex, `the clean look's color for ${role} is opaque #rrggbb`).toMatch(/^#[0-9a-f]{6}$/i);
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}

export function revisionHashes(reply: JsonObject | undefined, what: string): string[] {
  return arr(obj(reply, what)['revisions'], `${what}: revisions`).map((v, i) => str(obj(v, `${what}: revisions[${i}]`)['hash'], `${what}: revisions[${i}].hash`));
}

export function viewPicture(evidence: string, reply: JsonObject | undefined, what: string): Image {
  const snapshot = obj(obj(reply, what)['snapshot'], `${what}: snapshot (the reply was ${show(reply, 600)})`);
  const sha = str(snapshot['sha256'], `${what}: snapshot.sha256`);
  expect(sha, `${what}: a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  return decodePng(readFileSync(join(evidence, sha.slice(0, 2), sha.slice(2))));
}

export function exportedFrames(reply: JsonObject | undefined, out: string, what: string): Image[] {
  expect(obj(reply, what)['outcome'], `${what} is exported: ${show(reply, 3000)}`).toBe('exported');
  expect(existsSync(out), `${what} wrote ${out}`).toBe(true);
  return readdirSync(out).filter((f) => f.toLowerCase().endsWith('.png')).sort().map((f) => decodePng(readFileSync(join(out, f))));
}

export function caseMismatch(picture: Image, want: Rgb, what: string): string | null {
  const sx = picture.width / SIZE[0];
  const sy = picture.height / SIZE[1];
  const [x0, y0, w, h] = CASE_BOX;
  let off = 0;
  let total = 0;
  let first = '';
  for (let y = Math.ceil((y0 + INSET) * sy); y < Math.floor((y0 + h - INSET) * sy); y++) {
    for (let x = Math.ceil((x0 + INSET) * sx); x < Math.floor((x0 + w - INSET) * sx); x++) {
      total++;
      const o = (y * picture.width + x) * 4;
      const got: Rgb = [picture.rgba[o]!, picture.rgba[o + 1]!, picture.rgba[o + 2]!];
      if (Math.max(...got.map((c, i) => Math.abs(c - want[i]!))) > 2) {
        off++;
        if (!first) first = `(${x}, ${y}) reads (${got.join(', ')})`;
      }
    }
  }
  if (total === 0) return `${what}: the case's inside covers no pixel of the ${picture.width} x ${picture.height} picture`;
  return off ? `${what}: ${off} of the case's ${total} inside pixels are not (${want.join(', ')}) within 2 codes; first ${first}` : null;
}
