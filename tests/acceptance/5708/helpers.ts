import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'));

export const ID = {
  bound: '#5708.db236d12',
  pixels: '#5708.4a6813be',
  noPipeline: '#5708.fc6a2f8f',
} as const;

export const CHURN = 2_000;
export const SIZE: [number, number] = [48, 32];
export const WRITER = 'agent:sess-5708';
export const HOLDER = "Kept (Wgpu's kept shader modules, layouts and pipelines, crates/deep-gpu/src/counted.rs)";
export const HOLDER_GAUGE = /^(Kept|Wgpu)::\w+$/;
const PROGRAM_BITS = 11;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const short = (v: unknown, n = 600): string => {
  const s = JSON.stringify(v) ?? String(v);
  return s.length > n ? `${s.slice(0, n)}…` : s;
};
export function none(problems: string[], what: string): void {
  expect(problems, `${what}:\n  ${problems.join('\n  ')}`).toEqual([]);
}

const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-gpu'];

export function useDeepGpu(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
    const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...CARGO_ARGS], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (r.error) error = `cargo could not run: ${r.error.message}`;
    else if (r.status !== 0) error = `cargo ${CARGO_ARGS.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading|Finished|scripts\/lease/.test(l)).join('\n').slice(0, 4000)}`;
    else {
      dir = mkdtempSync(join(tmpdir(), 'd5708-bin-'));
      copyFileSync(join(targetDir(), 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
    }
  }, 7_200_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    expect(error, `it builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return join(dir, 'deep-gpu');
  };
}

const made: string[] = [];
export function scratch(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'd5708-')));
  made.push(dir);
  return dir;
}
afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

export const writeJson = (dir: string, name: string, value: JsonValue): string => {
  const p = join(dir, `${name}.json`);
  writeFileSync(p, JSON.stringify(value));
  return p;
};

export function runGpu(bin: string, out: string, calls: JsonObject[], what: string): JsonObject[] {
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 2_700_000, killSignal: 'SIGKILL' });
  if (run.error) expect.fail(`${what}: deep-gpu run: ${run.error.message}`);
  expect(run.status, `${what}: deep-gpu run exits 0 (${run.signal ?? 'no signal'}); stdout: ${(run.stdout ?? '').slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l.startsWith('{'));
  expect(lines.length, `${what}: one answer line for the one input line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  const replies = isObject(answer) && answer['ok'] === true && Array.isArray(answer['replies']) ? answer['replies'] : null;
  expect(replies, `${what}: deep-gpu answers the scenario ok with its replies: ${short(answer, 2000)}`).not.toBeNull();
  expect(replies!.length, `${what}: one reply per call`).toBe(calls.length);
  return replies!.map((r) => (isObject(r) ? r : {}));
}

export const LOOK: JsonObject = {
  id: 'look-5708', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'An acceptance look for the kept pipelines of issue 5708.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', brick: '#a0442c' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', accent: 'brick' },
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

const FRAME_COLOR: JsonObject = { type: 'texture', from: { texture: { target: { op: 'core', output: 'color' } } } };

export function programSteps(k: number): JsonObject {
  const steps: JsonObject = {
    px: { op: 'pixel@1', args: {} },
    c: { op: 'load@1', args: { tex: 'src', ixy: 'px' } },
    c_r: { op: 'split@1', args: { x: 'c', pick: 'x' } },
    c_g: { op: 'split@1', args: { x: 'c', pick: 'y' } },
    c_b: { op: 'split@1', args: { x: 'c', pick: 'z' } },
    c_a: { op: 'split@1', args: { x: 'c', pick: 'w' } },
    s0: { op: 'compose@1', args: { x: 'c_r', y: 'c_g', z: 'c_b' } },
  };
  for (let bit = 0; bit < PROGRAM_BITS; bit++) {
    const prev = `s${bit}`;
    steps[`s${bit + 1}`] = (k >> bit) & 1 ? { op: 'mul@1', args: { a: prev, b: 0.9 } } : { op: 'add@1', args: { a: prev, b: 0.05 } };
  }
  const last = `s${PROGRAM_BITS}`;
  Object.assign(steps, {
    o_r: { op: 'split@1', args: { x: last, pick: 'x' } },
    o_g: { op: 'split@1', args: { x: last, pick: 'y' } },
    o_b: { op: 'split@1', args: { x: last, pick: 'z' } },
    out: { op: 'compose@1', args: { x: 'o_r', y: 'o_g', z: 'o_b', w: 'c_a' } },
  });
  return steps;
}

export function payload(k: number): JsonObject {
  return {
    format: 1, profile: 'scene', title: `Operator program ${k}`, description: 'One operator whose program is its own, for the kept pipelines of issue 5708.',
    size: SIZE, camera: 'cam', seed: 5708, transport: { span: '2s', frame_rate: [30, 1] }, requires: { modules: { scene3d: '^1', effects: '^1' } },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'perspective', position: [0, 2, 6], target: [0, 0.6, 0], fov: 40 } },
      sky: { id: 'sky', kind: 'sky@1', name: 'Sky', order: 'a1', params: { top: [0.2, 0.2, 0.25, 1], low: [0.1, 0.1, 0.1, 1], ambient_top: [0.3, 0.3, 0.3], ambient_low: [0.1, 0.1, 0.1] } },
      box: { id: 'box', kind: 'mark.box@1', name: 'Box', order: 'a2', params: { size: [1.2, 1.2, 1.2], paint: { fill: { role: 'accent' } } }, at: { pos: [0, 0.6, 0] } },
      grade: {
        id: 'grade', kind: 'gpu.pass@1', name: 'Grade', order: 'a3',
        params: {
          origin: 'composed', about: `Program ${k}: eleven scale or lift steps chosen by the bits of ${k}.`,
          inputs: { src: FRAME_COLOR }, steps: programSteps(k), outputs: { color: 'out', blend: 'replace' },
          chain: 'effects', order: 'a000', resolution: 'full', cost: { ns_per_px: 1 }, fallback: 'look', fuse: 'none',
        },
      },
    },
  };
}

export function stored(k: number): JsonObject {
  const doc = payload(k);
  const items: JsonObject = {};
  for (const [id, item] of Object.entries(doc['items'] as JsonObject)) items[id] = { ...(item as JsonObject), layer: 'main' };
  return { ...doc, id: `ops-5708-${k}`, layers: { main: { writer: WRITER, title: 'main', order: 'a0' } }, items };
}

export const drawCall = (doc: string): JsonObject => ({ call: 'view3d', look: LOOK, doc, size: SIZE, frames: 1, fps: 30, capture: [0] });
export const FOOTPRINT: JsonObject = { call: 'footprint' };
export const opensCall = (doc: string): JsonObject => ({ call: 'envelope_opens', look: LOOK, writer: WRITER, doc, pixels: SIZE });

export function pixelHash(reply: JsonObject | undefined): string | null {
  const frames = Array.isArray(reply?.['frames']) ? reply['frames'].filter(isObject) : [];
  const hash = frames[0]?.['pixel_hash'];
  return reply?.['code'] === undefined && typeof hash === 'string' ? hash : null;
}

export interface Gauge { name: string; bytes: number; entries: number; bound: { entries: number; bytes: number } | null }

export function gaugesOf(reply: JsonObject | undefined): Gauge[] | null {
  const r = reply?.['reading'];
  if (!isObject(r) || !Array.isArray(r['gauges'])) return null;
  return r['gauges'].filter(isObject).map((g) => {
    const b = g['bound'];
    return {
      name: String(g['name']),
      bytes: Number(g['bytes']),
      entries: Number(g['entries']),
      bound: isObject(b) && typeof b['entries'] === 'number' && typeof b['bytes'] === 'number' ? { entries: b['entries'], bytes: b['bytes'] } : null,
    };
  });
}

export function holderProblems(reply: JsonObject | undefined, drawn: number): string[] {
  const gauges = gaugesOf(reply);
  if (gauges === null) return [`${HOLDER}: after ${drawn} documents deep-gpu gives no footprint reading to read its gauge from: ${short(reply)}`];
  const held = gauges.filter((g) => HOLDER_GAUGE.test(g.name));
  if (held.length === 0) return [`${HOLDER}: the reading after ${drawn} documents has no gauge for it (none named Kept::<map> or Wgpu::<field>); its gauges are ${short(gauges.map((g) => g.name))}`];
  const problems: string[] = [];
  for (const g of held) {
    if (g.bound === null) { problems.push(`${g.name}: its gauge row lacks its declared bounds: ${short(g)}`); continue; }
    if (g.bound.entries >= CHURN) problems.push(`${g.name}: its declared entry bound is ${g.bound.entries}, at or past the ${CHURN} programs drawn`);
    if (g.entries > g.bound.entries) problems.push(`${g.name}: ${g.entries} entries after ${drawn} documents, past its declared entry bound of ${g.bound.entries}`);
    if (g.bytes > g.bound.bytes) problems.push(`${g.name}: ${g.bytes} B after ${drawn} documents, past its declared byte bound of ${g.bound.bytes} B`);
  }
  if (held.reduce((n, g) => n + g.entries, 0) < 1) problems.push(`${HOLDER}: its gauges ${short(held.map((g) => g.name))} hold 0 entries after ${drawn} documents, though the last was just drawn`);
  if (held.reduce((n, g) => n + g.bytes, 0) < 1) problems.push(`${HOLDER}: its gauges ${short(held.map((g) => g.name))} count 0 bytes after ${drawn} documents`);
  return problems;
}

export interface Open { open: string; pipelines: number }
export function opensOf(reply: JsonObject | undefined, what: string): { fresh: Open; same: Open } {
  const opens = Array.isArray(reply?.['opens']) ? reply['opens'].filter(isObject) : [];
  const find = (name: string): Open | undefined => {
    const o = opens.find((x) => x['open'] === name);
    return o && typeof o['pipelines'] === 'number' ? { open: name, pipelines: o['pipelines'] } : undefined;
  };
  const fresh = find('fresh');
  const same = find('same_process');
  expect(fresh && same, `${what}: envelope_opens answers both opens with the pipelines each made: ${short(reply, 1500)}`).toBeTruthy();
  return { fresh: fresh!, same: same! };
}

export function freshDraw(bin: string, k: number): string | null {
  const out = scratch();
  const [reply] = runGpu(bin, out, [drawCall(writeJson(out, `doc-${k}`, stored(k)))], `document ${k} in a fresh deep-gpu process`);
  expect(pixelHash(reply), `document ${k} in a fresh process is drawn with a pixel hash: ${short(reply)}`).not.toBeNull();
  return pixelHash(reply);
}
