import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const SHOW = 'deep-show';
const CARGO_ENV: NodeJS.ProcessEnv = { CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
export const TIMEOUT = 1_800_000;

export const CRITERION = '#1938.f19b61dd';
export const MIN = 4.5;
export const PATCH_OPS = ['create', 'set', 'unset', 'delete', 'move', 'reorder', 'rows', 'break_out'] as const;

export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const show = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v, 600)}`).toBe(true);
  return v as JsonValue[];
}

export function useShow(): () => string {
  let dir = ''; let bin = ''; let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1938-contrast-a-bin-'));
    const args = ['build', '--locked', '--bin', SHOW, '--no-default-features', '--features', 'full'];
    const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...CARGO_ENV } });
    if (r.error) error = `cargo could not run: ${r.error.message}`;
    else if (r.status !== 0) error = `cargo ${args.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(-4000)}`;
    else { bin = join(dir, SHOW); copyFileSync(join(TARGET, 'debug', SHOW), bin); }
  }, 7_200_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => { expect(error, `the binary builds: cargo build --locked --bin ${SHOW} --no-default-features --features full`).toBe(''); return bin; };
}

export function useEvidence(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-1938-contrast-a-')); made.push(d); return d; };
}

export function run(bin: string, scenario: JsonObject, what: string): JsonObject[] {
  const calls = arr(scenario['calls'], 'the calls').length;
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  const timedOut = r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (r.error && !timedOut) throw Error(`${SHOW} run: ${r.error.message}`);
  expect(timedOut, `${what}: ${SHOW} run finished within its timeout`).toBe(false);
  expect(r.status, `${what}: ${SHOW} run exits 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
  expect(out['ok'], `${what}: ${SHOW} run answers the scenario ok; got ${show(out, 3000)}`).toBe(true);
  const replies = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(calls);
  return replies;
}

const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

export function relativeLuminance(hex: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw Error(`${hex} is no opaque #rrggbb color`);
  const [r, g, b] = [m[1]!, m[2]!, m[3]!].map((c) => {
    const s = parseInt(c, 16) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrastRatio(a: string, b: string): number {
  const [la, lb] = [relativeLuminance(a), relativeLuminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Made by the acceptance tests at test time.', shareable: true, credit: 'Test fixture.' };

export const PALETTE = {
  ground: '#ffffff', graphite: '#1b1d22', muted: '#888888', quiet: '#707070', accent: '#a0a0a0', raised: '#f5f5f5', fog: '#e3e4e6',
  graphite_secondary: '#1b1d22d6', graphite_tertiary: '#1b1d2285', graphite_disabled: '#1b1d2233', graphite_hover: '#1b1d220f', graphite_selected: '#1b1d221a',
  orchid: '#b0207f', indigo: '#2c3e7b', cream: '#f4ecd8',
} as const;
export const ROLES: Record<string, keyof typeof PALETTE> = {
  ground: 'ground', ink: 'graphite', muted: 'muted', quiet: 'quiet', accent: 'accent', raised: 'raised', divider: 'fog',
  ink_primary: 'graphite', ink_secondary: 'graphite_secondary', ink_tertiary: 'graphite_tertiary', ink_disabled: 'graphite_disabled',
  hover: 'graphite_hover', selected: 'graphite_selected', session_readout: 'orchid', session_line: 'indigo', paper: 'cream',
};
export const roleColor = (role: string): string => {
  const name = ROLES[role];
  if (!name) throw Error(`the look has no role ${role}`);
  return PALETTE[name];
};

interface Look { id: string; sha: string; bytes: Buffer }
function signLook(): Look {
  const id = 'signage-look';
  const def = {
    id, format: 1, basis: 'drawing', license: 'Apache-2.0',
    description: 'A flat look for station signs: a white ground, a dark ink and two greys for quieter text.',
    palette: PALETTE, roles: ROLES, themes: { light: {} },
    status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
    status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
    min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
    lines: { line: { kind: 'exact', width: 2 } }, fills: { fill: { kind: 'flat' } }, ground: { kind: 'flat' },
    fonts: { body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false } },
    fallback: [], time: { state: { span: '0.25s', interp: { ease: { name: 'in_out_cubic' } } } }, finish: [],
  };
  const bytes = Buffer.from(`${JSON.stringify(def, null, 1)}\n`);
  return { id, sha: sha256(bytes), bytes };
}
const LOOK = signLook();

const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
const DOC = ulid('01JC1938D', 1);
const CLAIM = `claim:${ulid('01JC1938C', 1)}`;
const REQ = `req:${ulid('01JC1938R', 1)}`;
const LAYER = 'you-main';
export const CAPTION = 'platform-sign';
const AGENT = { id: 'sess-sign', thread: 'thread-sign', name: 'An agent setting signs', process: { pid: 4100, start: 1_000 } } as const;
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 },
  { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
];

export function signBoard(role: string): JsonObject {
  return {
    format: 1, id: DOC, profile: 'board', title: 'A platform sign', description: 'One line of sign text on the look\'s ground.', size: [480, 160],
    look: { asset: `${LOOK.id}@1`, theme: 'light' }, assets: { [LOOK.id]: { sha256: LOOK.sha, license: LICENSE } },
    layers: { [LAYER]: { writer: 'you:you', title: 'You', order: 'a0' } },
    items: {
      [CAPTION]: {
        id: CAPTION, kind: 'text@1', name: 'Platform sign', order: 'a0001', layer: LAYER,
        params: { text: 'Trains leave from here', font: 'body', size: 36, box: { w: 440, h: 52 }, paint: { fill: { role } } },
        at: { pos: [20, 54, 0] },
      },
    },
  };
}

export function verdictOf(bin: string, evidence: string, board: JsonObject, what: string): JsonObject {
  mkdirSync(join(evidence, LOOK.sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, LOOK.sha.slice(0, 2), LOOK.sha.slice(2)), LOOK.bytes);
  const scenario: JsonObject = {
    evidence, processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } },
    sessions: { [AGENT.id]: { thread: AGENT.thread, name: AGENT.name, process: { ...AGENT.process } } },
    docs: { [DOC]: { panel: 'main', document: board } },
    claims: { [CLAIM]: { session: AGENT.id, deliverables: [DOC], requirements: [{ id: REQ, check: { kind: 'render.contrast' } }] } },
    calls: [{ call: 'verdict', claim: CLAIM }],
  };
  const [reply] = run(bin, scenario, what);
  const rows = arr(reply!['requirements'], `${what}: the verdict's requirements`).filter(isObject);
  const row = rows.find((r) => r['id'] === REQ);
  expect(row, `${what}: the verdict has a row for the render.contrast requirement: ${show(reply, 3000)}`).toBeDefined();
  return row!;
}

export const issuesOf = (row: JsonObject): JsonObject[] => (Array.isArray(row['issues']) ? row['issues'] : []).filter(isObject);
export const readingsOf = (row: JsonObject, item: string): JsonObject[] =>
  (Array.isArray(row['results']) ? row['results'] : []).filter(isObject).filter((r) => r['item'] === item);
