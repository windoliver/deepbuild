import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const LOAD_NAME = 'deep-gpu-load';
export const WINDOW = 120;
export const SIZE: [number, number] = [960, 600];

const own = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv =>
  Object.fromEntries(Object.entries(env).filter(([k]) => !(k.startsWith('CLAUDE') || k.startsWith('DEEP_') || k.startsWith('GIT_') || k === 'AI_AGENT')));
const CARGO_ENV: NodeJS.ProcessEnv = {
  ...own(process.env),
  PATH: `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? ''}`,
  CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'),
  CARGO_INCREMENTAL: '0',
  CARGO_PROFILE_DEV_DEBUG: '0',
};

export const brief = (value: unknown, n = 1500): string => (JSON.stringify(value) ?? 'undefined').slice(0, n);
export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

export const freshFolder = (name: string): string => realpathSync(mkdtempSync(join(tmpdir(), `deep-5876-r2-${name}-`)));
export const removeFolder = (dir: string): void => { if (dir) rmSync(dir, { recursive: true, force: true }); };

function cargoBuild(into: string, bin: string, extra: string[], as: string): string {
  const args = ['build', '--locked', '--bin', bin, ...extra];
  const r = spawnSync('cargo', args, { cwd: REPO, env: CARGO_ENV, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw Error(`cargo ${args.join(' ')} failed: ${r.error?.message ?? ''}${(r.stderr ?? '').slice(-4000)}`);
  const out = join(into, as);
  copyFileSync(join(CARGO_ENV.CARGO_TARGET_DIR!, 'debug', bin), out);
  return out;
}
export const buildDeepShow = (into: string): string => cargoBuild(into, 'deep-show', ['--no-default-features', '--features', 'full'], 'deep-show');
export const buildLoad = (into: string): string => cargoBuild(into, 'deep-gpu', [], LOAD_NAME);

function storeInEvidence(root: string, bytes: Buffer): string {
  const sha = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(root, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(root, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

function look(): JsonObject {
  return {
    id: 'frame-cost', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A physical look with ambient occlusion on.',
    palette: { paper: '#f2f0ea', ink: '#22252b', slate: '#8a9099', brick: '#7a1f1f' },
    roles: { ground: 'paper', ink: 'ink', muted: 'slate', accent: 'brick' },
    themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map: 'none', exposure: 0, finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    ao: { radius: 0.5, strength: 1, samples: 8, resolution: 'half' },
    status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
    status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
    min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  };
}

function scene(lookSha: string): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 8], target: [0, 0.5, 0], fov: 45, near: 0.1, far: 100 } },
    sky: { kind: 'sky@1', params: { top: [0.15, 0.3, 0.75, 1], low: [0.45, 0.6, 0.85, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.1, 0.1, 0.1] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: true, cascades: 4 }, at: { rot: [-45, 30, 0] } },
    stone: { kind: 'material@1', params: { base_color: [0.6, 0.55, 0.5, 1], roughness: 0.7 } },
    floor: { kind: 'plate@1', params: { grid: [1, 1], size: [10, 10] }, material: 'stone' },
    block: { kind: 'mark.box@1', params: { size: [1, 1, 1] }, at: { pos: [0, 0.5, 0] }, material: 'stone' },
  };
  const ordered: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => { ordered[id] = { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...item }; });
  return {
    format: 1, profile: 'scene', title: 'Frame cost', description: 'A showpiece scene with a sunlit box on a floor.', size: [...SIZE], camera: 'cam',
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' },
    look: { asset: 'frame-cost@1' },
    assets: { 'frame-cost': { sha256: lookSha, license: { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' } } },
    items: ordered,
  };
}

const SESSION = { id: 'sess-frame-cost', thread: 'thread-frame-cost', process: { pid: 4100, start: 1_000 } };
const DOC_ID = '01JC5876R2D000000000000001';

export const frameCostRead = (): JsonObject => ({ call: 'deep_query', session: SESSION.id, doc: DOC_ID, what: 'frame_cost', of: { t: '0s' }, at: 'flick', window: WINDOW });

export interface Read { shown: JsonObject | null; reply: JsonObject | null; answer: JsonValue; stderr: string }

export function readFrameCost(deepShow: string): Read {
  const evidence = freshFolder('ev');
  const home = freshFolder('home');
  try {
    const lookSha = storeInEvidence(evidence, Buffer.from(JSON.stringify(look())));
    const scenario = {
      evidence,
      sessions: { [SESSION.id]: { thread: SESSION.thread, name: 'Claude Code: frame cost', process: SESSION.process } },
      processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
      panels: { main: { rect: [0, 0, 1200, 800] } },
      docs: { [DOC_ID]: { panel: 'main' } },
      calls: [{ call: 'deep_show', session: SESSION.id, doc: DOC_ID, document: scene(lookSha), include: ['issues'] }, frameCostRead()],
    };
    const r = spawnSync(deepShow, ['run'], { cwd: REPO, env: { ...own(process.env), HOME: home }, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
    const line = (r.stdout ?? '').split('\n').find((l) => l.trim() !== '');
    let answer: JsonValue = null;
    try { answer = line ? (JSON.parse(line) as JsonValue) : null; } catch { answer = null; }
    const replies = isObject(answer) && answer.ok === true && Array.isArray(answer.replies) ? answer.replies : [];
    return { shown: isObject(replies[0]) ? replies[0] : null, reply: isObject(replies[1]) ? replies[1] : null, answer, stderr: (r.stderr ?? '').slice(0, 2000) };
  } finally {
    removeFolder(evidence);
    removeFolder(home);
  }
}

export function expectAFrameCostReply(read: Read): JsonObject {
  expect(read.reply, `deep-show answers deep_query what: frame_cost on the shown scene: ${brief(read.answer, 3000)} ${read.stderr}`).not.toBeNull();
  expect(read.shown?.outcome, `the scene is presented before its frame_cost read: ${brief(read.shown, 2000)}`).toBe('presented');
  return read.reply!;
}

interface Bench { fingerprint: () => JsonObject; judgeMachine: (machine: JsonObject) => { status: string; reason?: string }; GPU_OTHERS_LINE: number }
export interface Others { share?: number; seconds?: number; top?: { command: string; seconds: number }; unread?: string }
interface Throttle { gpuMark: () => unknown; gpuOthersSince: (mark: unknown) => Others }
export const benchmark = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
export const throttle = async (): Promise<Throttle> => (await import(join(REPO, 'scripts', 'throttle.mjs'))) as Throttle;

export async function offTheReferenceMac(): Promise<string | null> {
  const { fingerprint, judgeMachine } = await benchmark();
  const machine = judgeMachine(fingerprint());
  return machine.status === 'PASS' ? null : machine.reason ?? brief(machine);
}

// deadline: sleep is the pause itself, and each call of it is judged where it stands
export const sleep = (ms: number): void => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };

export interface Load { pid: number; out: string }

export function startLoadOutsideTheTree(load: string): Load {
  const out = freshFolder('load');
  const input = join(out, 'calls.json');
  writeFileSync(input, `${JSON.stringify({ out, calls: Array.from({ length: 20 }, () => ({ call: 'calibrate' })) })}\n`);
  const r = spawnSync('sh', ['-c', '"$0" run < "$1" > "$2" 2>&1 & echo $!', load, input, join(out, 'answer.txt')], { encoding: 'utf8', env: own(process.env) });
  const pid = Number((r.stdout ?? '').trim());
  if (!Number.isSafeInteger(pid) || pid <= 0) throw Error(`the load didn't start: ${r.stdout} ${r.stderr}`);
  return { pid, out };
}

export function stopLoad(load: Load | null): void {
  if (!load) return;
  try { process.kill(load.pid, 'SIGKILL'); } catch {}
  removeFolder(load.out);
}

export const running = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };

export const drewPastTheLine = (others: Others, line: number): boolean =>
  typeof others.share === 'number' && others.share > line && (others.top?.command ?? '').includes(LOAD_NAME);

export async function waitUntilTheLoadDraws(load: Load, seconds = 180): Promise<Others> {
  const { gpuMark, gpuOthersSince } = await throttle();
  const { GPU_OTHERS_LINE } = await benchmark();
  let last: Others = { unread: 'never read' };
  for (const end = Date.now() + seconds * 1000; Date.now() < end && running(load.pid);) {
    const mark = gpuMark();
    // deadline: this pause only paces a poll that ends by its own clock, the loop header comparing Date.now() with end
    sleep(2000);
    last = gpuOthersSince(mark);
    if (last.unread || drewPastTheLine(last, GPU_OTHERS_LINE)) return last;
  }
  return last;
}

export function stringsIn(value: JsonValue | undefined): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(stringsIn);
  if (isObject(value)) return Object.values(value).flatMap(stringsIn);
  return [];
}

export function numbersIn(value: JsonValue | undefined, path = ''): { path: string; value: number }[] {
  if (typeof value === 'number') return [{ path, value }];
  if (Array.isArray(value)) return value.flatMap((v, i) => numbersIn(v, `${path}[${i}]`));
  if (isObject(value)) return Object.entries(value).flatMap(([k, v]) => numbersIn(v, path ? `${path}.${k}` : k));
  return [];
}

export const isTimeOrRowNumber = ({ path }: { path: string }): boolean =>
  /(^|\.)(frame|rows|against)(\.|\[|$)/.test(path) || /_ms(\.|\[|$)/.test(path) || /saves/.test(path);

export const readsInconclusive = (reply: JsonObject): boolean => stringsIn(reply).includes('INCONCLUSIVE');
