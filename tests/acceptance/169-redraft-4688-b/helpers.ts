import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ID = '#169.e6c2fc38';
export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const WIDTH = 1920;
export const HEIGHT = 1080;
export const RATE: [number, number] = [30, 1];
export const STATES = 24;
export const LEAST_EDGES = 120;
export const EXPORT_LIMIT_S = 240;
export const FOLDER_LIMIT_BYTES = 250_000_000;
export const PLAYER_LIMIT_BYTES = 100_000;

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const DOC = '01JB169R4688B0000000000001';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export interface Machine { model?: unknown; chip?: unknown; memoryBytes?: unknown; power?: unknown; lowPowerMode?: unknown; thermalState?: unknown; macosBuild?: unknown }
export interface Reference { name: string; model: string; chip: string; memoryBytes: number; cores: number }
export interface IdleMark { at: number; ticks: unknown }
export interface Verdict { status: string; reason?: string }
export interface Benchmark {
  references: Reference[];
  fingerprint(): Machine;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: { start: number; end: number }[]; idle: (number | null)[] }): Verdict;
  validateBudgets(current: unknown, base: unknown): unknown;
}

export const benchmark = async (): Promise<Benchmark> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const short = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 2000);

export function unfit(m: Machine, references: Reference[]): string | null {
  const why: string[] = [];
  if (!references.some((r) => m.model === r.model && m.chip === r.chip && m.memoryBytes === r.memoryBytes)) {
    why.push(`${String(m.model)} / ${String(m.chip)} / ${String(m.memoryBytes)} bytes is none of ${references.map((r) => r.name).join(', ')}`);
  }
  if (m.power !== 'ac') why.push(`power is ${String(m.power)}, not mains`);
  if (m.lowPowerMode !== false) why.push(`Low Power Mode is ${String(m.lowPowerMode)}`);
  if (m.thermalState !== 'nominal') why.push(`thermal state is ${String(m.thermalState)}`);
  if (!m.macosBuild) why.push('the macOS build is missing');
  return why.length ? why.join('; ') : null;
}

const scale = WIDTH / 320;
const box = (x: number, y: number, w: number, h: number): number[] => [x * scale, y * scale, w * scale, h * scale];
const rect = (id: string, at: number[], role: string, k: number, part = true): JsonObject => ({
  id, kind: 'rect@1', name: `Part ${id}`, role: part ? 'part' : 'decoration', order: `a${String(k).padStart(4, '0')}`, params: { box: at, paint: { fill: { role } } },
});

export function walkthrough(): JsonObject {
  const stageNames = ['one', 'two', 'three', 'four'];
  return {
    format: 1, id: DOC, profile: 'figure', title: 'Walkthrough budgets', description: 'Four stages, an explode toggle and three colors.', size: [WIDTH, HEIGHT], camera: 'cam',
    items: Object.fromEntries([
      { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0000', params: { projection: 'orthographic', target: [WIDTH / 2, HEIGHT / 2, 0], view_width: WIDTH } },
      rect('back', box(0, 0, 320, 180), 'ground', 1, false),
      rect('band', box(0, 120, 320, 60), 'ink', 2, false),
      rect('base', box(100, 90, 120, 30), 'muted', 3),
      rect('lid', box(100, 60, 120, 25), 'accent', 4),
      rect('pointer', box(20, 20, 30, 30), 'ink', 5),
      rect('spinner', box(10, 150, 20, 20), 'accent', 6, false),
    ].map((i) => [i['id'] as string, i])),
    transport: { span: '3s', loop: 'wrap', frame_rate: RATE },
    controls: {
      tour: { kind: 'stages', class: 'document', label: 'Tour', role: 'tablist', default: 'one', stages: Object.fromEntries(stageNames.map((s) => [s, { label: s }])) },
      explode: { kind: 'toggle', class: 'document', label: 'Explode', role: 'switch', default: false },
      finish: { kind: 'choice', class: 'document', label: 'Finish', role: 'radiogroup', variant: 'finish', default: 'muted' },
    },
    variants: { finish: { default: 'muted', options: ['muted', 'accent', 'ink'].map((r) => ({ name: r, patch: [{ op: 'set', path: 'items/base/params/paint/fill/role', value: r }] })) } },
    channels: {
      open: { target: 'items/lid/adjust/opacity', type: 'f32', mode: 'follow', follow: { source: 'controls/explode/value', model: { transition: { span: '1s', interp: 'linear' } } } },
      walk: { target: 'items/pointer/adjust/opacity', type: 'f32', follow: { source: { control: 'tour', values: Object.fromEntries(stageNames.map((s, k) => [s, 0.25 * (k + 1)])) }, model: { transition: { span: '1s', interp: { ease: { name: 'linear' } } } } } },
      spin: { target: 'items/spinner/adjust/opacity', type: 'f32', keys: { k0: { t: '0s', value: 0.2, interp: 'linear' }, k1: { t: '1.5s', value: 1, interp: 'linear' }, k2: { t: '3s', value: 0.2, interp: 'linear' } } },
    },
  };
}

export function scenario(evidence: string, out: string): JsonObject {
  const peer = { pid: 3002, start: 3_000 };
  const processes = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];
  const calls = [
    { call: 'deep show', peer, doc: DOC, document: walkthrough() },
    { call: 'export', doc: DOC, out, video: { codec: 'page' }, size: [WIDTH, HEIGHT], frame_rate: RATE },
  ];
  return { evidence, sessions: {}, processes, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } }, calls };
}

const cargoEnv = (): NodeJS.ProcessEnv => ({
  ...process.env,
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  DEEP_LEASE_WAIT: '15',
});

export function buildRelease(into: string): Promise<{ bin: string } | { error: string }> {
  const args = ['cargo', 'build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'];
  return new Promise((done) => {
    const child = spawn(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, env: cargoEnv(), stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', (chunk: Buffer) => { err = (err + chunk.toString('utf8')).slice(-8000); });
    child.on('error', (e) => done({ error: `scripts/lease could not run: ${e.message}` }));
    child.on('close', (code) => {
      if (code !== 0) return done({ error: `scripts/lease ${args.join(' ')} exited ${String(code)}: ${err.split('\n').filter((l) => !/Compiling|Blocking waiting|Download/.test(l)).join('\n').slice(-3000)}` });
      const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
      const bin = join(into, 'deep-show');
      copyFileSync(join(target, 'release', 'deep-show'), bin);
      done({ bin });
    });
  });
}

export interface Exported { receipt: JsonObject; wallS: number; out: string }

export function exportWalkthrough(bin: string, scratch: string): Exported {
  const evidence = mkdtempSync(join(scratch, 'evidence-'));
  const out = join(mkdtempSync(join(scratch, 'out-')), 'page');
  const input = `${JSON.stringify(scenario(evidence, out))}\n`;
  const started = performance.now();
  const run = spawnSync(bin, ['run'], { input, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 600_000, killSignal: 'SIGKILL' });
  const wallS = (performance.now() - started) / 1000;
  rmSync(evidence, { recursive: true, force: true });
  if (run.status !== 0) throw Error(`deep-show run exited ${String(run.status)}${run.error ? ` (${run.error.message})` : ''}: ${run.stderr.slice(-3000)}`);
  const replies = (JSON.parse(run.stdout.trim()) as JsonObject)['replies'];
  const reply = Array.isArray(replies) ? replies[1] : undefined;
  if (!isObject(reply) || reply['outcome'] !== 'exported' || !isObject(reply['receipt'])) throw Error(`the walkthrough wasn't exported as a page: ${short(reply)}`);
  return { receipt: reply['receipt'], wallS, out };
}

export function filesUnder(dir: string): { path: string; bytes: number }[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => {
      const path = join(e.parentPath, e.name);
      return { path: relative(dir, path), bytes: statSync(path).size };
    });
}

export const scratchDir = (tag: string): string => mkdtempSync(join(tmpdir(), `deep-169-redraft-4688-b-${tag}-`));
