import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { BENT_S, CLIP, NODE, STRAIGHT_S } from './bending.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 1_800_000;
const BUILDS_TIMEOUT = 14_400_000;

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
export const shown = (v: JsonValue | undefined): string => tilde(JSON.stringify(v) ?? 'undefined').slice(0, 1500);
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}

function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws on macOS's Metal device; this is ${process.platform}`);
}

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], name: string, what: string): void {
  expect(failures.length, `${what} fails this check, but the check found nothing wrong`).toBeGreaterThan(0);
  expect(failures.filter((f) => !f.includes(name)), `${what}: every failure names ${name}`).toEqual([]);
}

const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const PACKAGES = { 'deep-gpu': 'deep-gpu-layer', 'deep-show': 'deep-show' } as const;
type Program = keyof typeof PACKAGES;
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
function buildEnv(): NodeJS.ProcessEnv {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  return {
    ...env, CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    DEEP_LEASE_WAIT: env['DEEP_LEASE_WAIT'] ?? '60', ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${env['PATH'] ?? ''}` } : {}),
  };
}
function buildError(program: Program): string {
  const args = ['cargo', 'build', '--locked', '-p', PACKAGES[program], '--bin', program];
  const r = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: buildEnv() });
  if (r.status === 0) return '';
  const said = tilde(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`).split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n').slice(-4000);
  return `scripts/lease ${args.join(' ')} failed: ${said}`;
}
export function usePrograms(): (program: Program) => string {
  let dir = ''; const errors: Partial<Record<Program, string>> = {};
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-289a-bin-'));
    for (const program of Object.keys(PACKAGES) as Program[]) {
      const error = buildError(program);
      errors[program] = error;
      if (error === '') copyFileSync(join(TARGET, 'debug', program), join(dir, program));
    }
  }, BUILDS_TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return (program) => {
    expect(errors[program], `${program} builds`).toBe('');
    return join(dir, program);
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-289a-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => dir;
}

function replyOf(bin: string, args: string[], input: JsonObject): JsonObject {
  const name = `${bin.split('/').at(-1)} ${args.join(' ')}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify(input)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 300_000, killSignal: 'SIGKILL' });
  expect(r.error, `${name} ran: ${r.error?.message}`).toBeUndefined();
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${tilde(r.stdout.slice(0, 1500))}; stderr: ${tilde(r.stderr.slice(-3000))}`).toBe(0);
  const lines = r.stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} took the scenario: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`);
  expect(replies.length, `${name}: one reply`).toBe(1);
  return obj(replies[0], `${name}: the reply`);
}

export interface Bending { id: string; glb: Buffer }
const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const PROXY_LOD: JsonObject = { bands: [{ below_px: 4096, show: 'proxy', params: { ratio: 0.5, error: 0.05 } }], margin: 0.1 };
const SIZE = [320, 240];
const FPS = 32;
const STRAIGHT = STRAIGHT_S * FPS;
const BENT = BENT_S * FPS;

function agentDoc(item: Bending, lod: JsonObject | null): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0.6, 3], target: [0, 0.6, 0], fov: 40, near: 0.1, far: 50 } },
    clay: { kind: 'material@1', params: { base_color: [0.7, 0.5, 0.35, 1], roughness: 0.6 } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1] }, at: { rot: [-35, 20, 0] } },
    [item.id]: { kind: 'mesh.asset@1', params: { sha256: sha256(item.glb), node: NODE }, at: { pos: [0, 0, 0] }, material: 'clay', ...(lod ? { lod } : {}) },
  };
  return {
    format: 1, profile: 'scene', title: `${item.id} bends`, description: `${item.id} bends at its middle: a #289 acceptance fixture.`, size: SIZE, camera: 'cam',
    transport: { span: '1s' }, requires: { modules: { scene3d: '^1' } },
    assets: { [item.id]: { sha256: sha256(item.glb), kind: 'mesh', license: { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Generated by the #289 acceptance suite' } } },
    clips: { [CLIP]: { from_asset: { asset: item.id, animation: CLIP } } },
    placements: { bending: { clip: CLIP, slots: { item: item.id }, start: '0s', rate: 1, influence: 1, blend: 'replace' } },
    items: Object.fromEntries(Object.entries(items).map(([id, it], k) => [id, { id, name: id, order: `a${k}`, ...it }])),
  };
}
function sessionDoc(item: Bending, lod: JsonObject | null): JsonObject {
  const doc = agentDoc(item, lod);
  return {
    ...doc, id: `${item.id}-289`, layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } },
    items: Object.fromEntries(Object.entries(doc['items'] as JsonObject).map(([id, it]) => [id, { ...(it as JsonObject), layer: 'main' }])),
  };
}

const LOOK: JsonObject = {
  id: 'look-289', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #289 acceptance look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97' }, roles: { ground: 'night', ink: 'graphite', muted: 'slate' }, themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'filmic', exposure: 0, finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

export type Band = 'proxy band' | 'no band';
const lodOf = (band: Band): JsonObject | null => (band === 'proxy band' ? PROXY_LOD : null);

export function view3d(bin: string, dir: string, item: Bending, band: Band, planted?: 'admits_posed_proxy'): JsonObject {
  const sha = sha256(item.glb); const asset = join(dir, `${sha}.glb`); const doc = join(dir, `${item.id}.json`);
  writeFileSync(asset, item.glb);
  writeFileSync(doc, JSON.stringify(sessionDoc(item, lodOf(band))));
  const call = { call: 'view3d', doc, look: LOOK, size: SIZE, fps: FPS, lod: true, from: STRAIGHT, frames: BENT + 1, capture: [STRAIGHT, BENT], targets: ['final'], assets: { [sha]: asset } };
  const reply = replyOf(bin, ['run', ...(planted ? ['--planted', planted] : [])], { out: dir, calls: [call] });
  if (reply['code'] === 'unsupported_platform') inconclusive('view3d reports unsupported_platform');
  return reply;
}

export function deepShow(bin: string, dir: string, item: Bending, band: Band): JsonObject {
  const sha = sha256(item.glb); const evidence = join(dir, 'evidence'); const doc = '01JB0289D00000000000000001';
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), item.glb);
  return replyOf(bin, ['run'], {
    evidence, sessions: { 'sess-alpha': { thread: 'thread-alpha', name: 'Claude Code: the arm', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [doc]: { panel: 'main' } },
    calls: [{ call: 'deep_show', session: 'sess-alpha', doc, document: agentDoc(item, lodOf(band)), include: ['issues'] }],
  });
}

const lodPath = (item: Bending): string => `items/${item.id}/lod`;
const errorsOf = (reply: JsonObject): JsonObject[] => (Array.isArray(reply['issues']) ? reply['issues'].filter(isObject).filter((i) => i['severity'] === 'error') : []);

export function view3dAdmits(reply: JsonObject, item: Bending): string[] {
  const reason = reply['reason'];
  const refused = reply['frames'] === undefined && typeof reason === 'string' && reason.includes(lodPath(item));
  return refused ? [] : [`view3d doesn't refuse ${item.id} at ${lodPath(item)}: ${shown(reply)}`];
}
export function deepShowAdmits(reply: JsonObject, item: Bending): string[] {
  const refused = reply['outcome'] === 'refused' && errorsOf(reply).some((i) => typeof i['path'] === 'string' && i['path'].startsWith(lodPath(item)));
  return refused ? [] : [`deep_show doesn't refuse ${item.id} at ${lodPath(item)}: ${shown(reply)}`];
}
export const notPresented = (reply: JsonObject, item: Bending): string[] =>
  (reply['outcome'] === 'presented' && errorsOf(reply).length === 0 ? [] : [`deep_show doesn't present ${item.id}: ${shown(reply)}`]);

function frameOf(reply: JsonObject, n: number, item: Bending): JsonObject {
  expect(Array.isArray(reply['frames']), `${item.id}: view3d drew it: ${shown(reply)}`).toBe(true);
  const frame = (reply['frames'] as JsonValue[]).filter(isObject).find((f) => f['frame'] === n);
  expect(typeof frame?.['pixel_hash'], `${item.id}: frame ${n} has its pixel hash: ${shown(frame)}`).toBe('string');
  return frame!;
}
export function doesNotBend(reply: JsonObject, item: Bending): string[] {
  const [straight, bent] = [STRAIGHT, BENT].map((n) => frameOf(reply, n, item)['pixel_hash']);
  return straight === bent ? [`${item.id} doesn't bend: frame ${STRAIGHT}, straight, and frame ${BENT}, bent, are the same picture ${String(bent)}`] : [];
}
export function bandsDrawn(reply: JsonObject, item: Bending): JsonValue[] {
  return [STRAIGHT, BENT].map((n) => arr(frameOf(reply, n, item)['lod'], `${item.id}: frame ${n}: lod`).filter(isObject).find((r) => r['item'] === item.id)?.['bands'] ?? null);
}
