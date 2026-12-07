import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, type TestContext } from 'vitest';

export const ID = '#205.addd3dca';
export const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const benchmarkUrl = pathToFileURL(join(root, 'scripts/benchmark.mjs')).href;

export type Reply = Record<string, any>;
export interface Load { start: number; end: number }
export interface Timed { value: number; idle: number | null; load: Load; ms: number }
export interface Verdict { status: string; reason?: string; runs?: number[]; limit?: number }
export interface Bench {
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  fingerprint(): Record<string, unknown>;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: Array<number | null> }): Verdict;
}

const os = createRequire(import.meta.url)('node:os') as typeof import('node:os');

export const cores = os.cpus().length;
export const PINNED_LOAD = cores + 7.5;
const realLoad = os.loadavg;

export function pinLoad(): void {
  Object.assign(os, { loadavg: () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD] });
  syncBuiltinESMExports();
}

export function unpinLoad(): void {
  Object.assign(os, { loadavg: realLoad });
  syncBuiltinESMExports();
}

export const loadNow = (): number => os.loadavg()[0] ?? Number.NaN;

export async function bench(): Promise<Bench> {
  return (await import(benchmarkUrl)) as Bench;
}

export const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
export const shown = (value: unknown, max = 600): string => {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > max ? `${text.slice(0, max)}...` : text;
};

const BUILD = ['build', '--locked', '--release', '--bin', 'deep-gpu', '--bin', 'deep-show'];
export const buildLine = `cargo ${BUILD.join(' ')}`;

export function build(into: string): string {
  const env: NodeJS.ProcessEnv = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0' };
  const r = spawnSync('cargo', BUILD, {
    cwd: root, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, killSignal: 'SIGKILL',
    // deadline: a release build on a warm target takes a few minutes; past 12 the folder would overrun its 20-minute lane cap
    timeout: 12 * 60_000,
  });
  if (r.error) return `${buildLine} could not finish: ${r.error.message}`;
  if (r.status !== 0) return `${buildLine} exited ${r.status}:\n${String(r.stderr).split('\n').filter((l) => !/Compiling|Finished|Blocking|Download/.test(l)).join('\n').slice(-3000)}`;
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(root, process.env['CARGO_TARGET_DIR']) : join(root, 'target');
  for (const name of ['deep-gpu', 'deep-show']) copyFileSync(join(target, 'release', name), join(into, name));
  return '';
}

export interface Ran { replies: Reply[]; problem: string }
export interface Span<T> { result: T; ms: number; idle: number | null; load: Load }

export function timed<T>(b: Bench, work: () => T): Span<T> {
  const start = loadNow();
  const mark = b.idleMark();
  const began = performance.now();
  const result = work();
  const ms = performance.now() - began;
  const idle = b.idleSince(mark);
  return { result, ms, idle, load: { start, end: loadNow() } };
}

export function run(bin: string, scenario: Reply): Ran {
  const r = spawnSync(bin, ['run'], {
    cwd: root, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, killSignal: 'SIGKILL',
    // deadline: one run takes seconds; ten minutes means the binary hung
    timeout: 10 * 60_000,
  });
  const name = `${bin.split('/').pop()} run`;
  const failed = (problem: string): Ran => ({ replies: [], problem });
  if (r.error) return failed(`${name}: ${r.error.message}`);
  if (r.status !== 0) return failed(`${name} exited ${r.status} (${r.signal ?? 'no signal'}): ${String(r.stderr).slice(-1500)}`);
  const line = String(r.stdout).split('\n').find((l) => l.trim() !== '');
  let answer: Reply;
  try {
    answer = JSON.parse(line ?? '') as Reply;
  } catch {
    return failed(`${name}: its answer is not JSON: ${String(line).slice(0, 300)}`);
  }
  if (answer['ok'] !== true || !Array.isArray(answer['replies'])) return failed(`${name} refused the scenario: ${shown(answer)}`);
  return { replies: answer['replies'] as Reply[], problem: '' };
}

export function settle(ctx: TestContext, b: Bench, what: string, limit: number, runs: Timed[]): void {
  expect(runs.length, `${ID} ${what}: five runs after a warm-up`).toBe(5);
  const machine = b.fingerprint();
  const loads = runs.map((r) => r.load);
  const idle = runs.map((r) => r.idle);
  for (const { start, end } of loads) expect([start, end], `${ID} ${what}: the load beside each run reads the pinned ${PINNED_LOAD}, above this machine's ${cores} cores`).toEqual([PINNED_LOAD, PINNED_LOAD]);
  const verdict = b.judgeLimit({ limit, runs: runs.map((r) => r.value), fingerprint: machine, loads, idle });
  const probe = b.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle });
  const said = `${ID} ${what}, limit ${limit}: ${shown({ verdict, runs: runs.map((r) => ({ value: r.value, idle: r.idle, load: r.load, ms: Math.round(r.ms) })), machine }, 4000)}`;
  if (verdict.status === 'INCONCLUSIVE' && probe.status !== 'PASS') ctx.skip(`INCONCLUSIVE: ${what} counts only on a fit reference Mac with a core or more idle over each run: ${verdict.reason ?? ''}; ${probe.reason ?? ''}`);
  expect(verdict.status, said).toBe('PASS');
}

export function gpuOnly(ctx: TestContext): void {
  if (process.platform !== 'darwin') ctx.skip(`INCONCLUSIVE: the GPU layer runs on macOS's GPU device; this is ${process.platform}`);
}

export const passOp = (id: string, extra: Reply): Reply => ({
  id, kind: 'pass', origin: 'composed', about: `#205's budget operator ${id}.`, inputs: {}, outputs: { color: 'color', blend: 'replace' },
  chain: 'effects', order: 'a0', resolution: 'full', cost: { ns_per_px: 50 }, fallback: 'look', ...extra,
});

export const SOURCE_LINES = 300;

export function longSource(call: number): string {
  const lines = ['struct In { screen_uv: vec2<f32> }', 'struct Out { color: vec4<f32> }', 'fn pass(i: In) -> Out {', '  let v0 = i.screen_uv.x;'];
  const pairs = (SOURCE_LINES - 6) / 2;
  for (let n = 1; n <= pairs; n++) {
    lines.push(`  let k${n} = ${(1 + ((n * 7 + call) % 13) * 1e-5).toFixed(5)};`);
    lines.push(`  let v${n} = v${n - 1} * k${n};`);
  }
  lines.push(`  return Out(vec4<f32>(v${pairs}, v${pairs}, v${pairs}, 1.0));`, '}');
  return `${lines.join('\n')}\n`;
}

export function writeAsset(dir: string, text: string): { id: string; path: string } {
  const id = sha(text);
  const path = join(dir, `${id}.wgsl`);
  writeFileSync(path, text);
  return { id, path };
}

const letters = (k: number): string => {
  let name = '';
  for (let n = k + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(97 + ((n - 1) % 26)) + name;
  return name;
};

export const GRAPHS = 50;

export function writePack(dir: string, k: number): { id: string; dir: string; name: string } {
  const name = `bulk${letters(k)}`;
  const functions: Reply = {};
  const operators: Reply = {};
  for (let g = 0; g < GRAPHS; g++) {
    const fn = `${name}.f${g}@1`;
    const shift = Number(((g + 1) / 1000).toFixed(3));
    functions[fn] = {
      about: `Gain then lift by ${shift}, held to [0, 1].`,
      ports: { in: { x: 'vec3<f32>', gain: 'f32' }, out: { y: 'vec3<f32>' } },
      steps: {
        f1_mul: { op: 'mul@1', args: { a: 'x', b: 'gain' } },
        f2_add: { op: 'add@1', args: { a: 'f1_mul', b: [shift, shift, shift] } },
        y: { op: 'clamp@1', args: { x: 'f2_add', lo: [0.0, 0.0, 0.0], hi: [1.0, 1.0, 1.0] } },
      },
    };
    operators[`${name}.g${g}@1`] = {
      id: `${name}.g${g}@1`, kind: 'pass', origin: 'pack', grow: 0, about: `Graph ${g}: its source's color through ${fn}, alpha kept.`,
      inputs: {
        src: { type: 'texture', from: { texture: { target: { op: 'core', output: 'color' } } }, range: [-65504.0, 65504.0] },
        gain: { type: 'f32', unit: 'ratio', from: { param: 'gain' }, range: [0.0, 4.0], default: 1.0 },
      },
      steps: {
        s1_screen_uv: { op: 'screen_uv@1' },
        s2_sample: { op: 'sample@1', args: { tex: 'src', uv: 's1_screen_uv', lod: 0.0 } },
        s3_split: { op: 'split@1', args: { x: 's2_sample', pick: 'rgb' } },
        s4_split: { op: 'split@1', args: { x: 's2_sample', pick: 'a' } },
        s5_use: { op: 'use@1', args: { name: fn, x: 's3_split', gain: 'gain' } },
        s6_compose: { op: 'compose@1', args: { x: 's5_use.y', y: 's4_split' } },
      },
      outputs: { color: 's6_compose', blend: 'replace' }, cost: { ns_per_px: 0.5 }, resolution: 'full',
    };
  }
  const folder = join(dir, `${name}-1.0.0`);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'pack.json'), JSON.stringify({
    name, version: '1.0.0', license: 'Apache-2.0', description: `${name}@1: ${GRAPHS} pass graphs and ${GRAPHS} step functions, each graph calling its own.`,
    requires: { core: '>=0.0.0', modules: { effects: '>=0.0.0' } }, functions, operators,
  }, null, 2));
  return { id: `deepbuild/${name}`, dir: folder, name };
}

export const CHAIN = 60;
const factor = (n: number): number => Number((0.9 + (n % 10) * 0.01).toFixed(2));

export function shadeSource(): string {
  const lines = ['struct In { screen_uv: vec2<f32> }', 'struct Out { color: vec4<f32> }', 'fn pass(i: In) -> Out {', '  let x0 = i.screen_uv.x;', '  let y = i.screen_uv.y;'];
  for (let n = 1; n <= CHAIN; n++) lines.push(`  let x${n} = sin(x${n - 1} * ${factor(n).toFixed(2)} + y);`);
  lines.push(`  let c = clamp(x${CHAIN}, 0.0, 1.0);`, '  return Out(vec4<f32>(c, y, 1.0 - c, 1.0));', '}');
  return `${lines.join('\n')}\n`;
}

export function shadeSteps(): { steps: Reply; color: string } {
  const steps: Reply = {
    uv: { op: 'screen_uv@1' },
    x0: { op: 'split@1', args: { x: 'uv', pick: 'x' } },
    y: { op: 'split@1', args: { x: 'uv', pick: 'y' } },
  };
  for (let n = 1; n <= CHAIN; n++) {
    steps[`m${n}`] = { op: 'mul@1', args: { a: `x${n - 1}`, b: factor(n) } };
    steps[`a${n}`] = { op: 'add@1', args: { a: `m${n}`, b: 'y' } };
    steps[`x${n}`] = { op: 'sin@1', args: { x: `a${n}` } };
  }
  steps['c'] = { op: 'clamp@1', args: { x: `x${CHAIN}`, lo: 0.0, hi: 1.0 } };
  steps['d'] = { op: 'sub@1', args: { a: 1.0, b: 'c' } };
  steps['out'] = { op: 'compose@1', args: { x: 'c', y: 'y', z: 'd', w: 1.0 } };
  return { steps, color: 'out' };
}

export const SIZE: [number, number] = [1280, 720];

export const LOOK: Reply = {
  id: 'look-205-budgets', format: 1, basis: 'physical', license: 'Apache-2.0', description: "#205's budget look.",
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' }, roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' },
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

export function figure(dir: string, name: string, op: Reply): string {
  const params: Reply = { ...op };
  delete params['id'];
  delete params['kind'];
  const items: Reply = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 20], target: [0, 0, 0], view_width: 10, near: 0.1, far: 100 } },
    m: { kind: 'material@1', params: { base_color: [0.8, 0.5, 0.2, 1], unlit: true } },
    b: { kind: 'mark.box@1', params: { size: [2, 2, 0.2] }, at: { pos: [0, 0, 0] }, material: 'm' },
    shade: { kind: 'gpu.pass@1', name: 'Shade', params },
  };
  Object.entries(items).forEach(([k, v], n) => Object.assign(v, { id: k, name: v['name'] ?? k, order: `a${String(n).padStart(3, '0')}` }));
  const doc = {
    format: 1, profile: 'scene', title: name, description: `${name}.`, size: SIZE, camera: 'cam', transport: { span: '10s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'figure' }, items,
    channels: { slide: { target: 'items/b/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: -3, interp: 'linear' }, k1: { t: '2s', value: 3, interp: 'linear' } } } },
  };
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(doc));
  return path;
}

export const FRAMES = 120;

export function liveCall(doc: string, assets: Record<string, string>): Reply {
  return { call: 'live', look: LOOK, fps: 60, frames: FRAMES, report: ['passes'], assets, sessions: [{ session: 's', writer: 'agent:sess-alpha', doc, size: SIZE }] };
}

export interface Spans { median: number; count: number; sources: string[] }

export function shadeSpans(reply: Reply): Spans {
  const frames = Array.isArray(reply['frames']) ? (reply['frames'] as Reply[]) : [];
  const passes = frames.filter((f) => typeof f['frame'] === 'number' && f['frame'] > 3)
    .flatMap((f) => (Array.isArray(f['passes']) ? (f['passes'] as Reply[]) : []).filter((p) => p['operator'] === 'shade'));
  const spans = passes.map((p) => (Number(p['end_ns']) - Number(p['start_ns'])) / 1e6).filter((s) => Number.isFinite(s)).sort((x, y) => x - y);
  return { median: spans[Math.floor(spans.length / 2)] ?? Number.NaN, count: spans.length, sources: [...new Set(passes.map((p) => String(p['source'])))] };
}
