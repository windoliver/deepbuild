import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TARGET = process.env.CARGO_TARGET_DIR ? resolve(process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
export const SHOWPIECE_CPU_MS = 4;
export const SHOWPIECE_GPU_MS = 10;
export const STEP_AFTER = 30;
export const FULL_QUALITY = ['shadows_2x', 'full_res_effects', 'samples_4_moving', 'scale_1_moving', 'base'];
export const BELOW_BASE = ['effects_off', 'lod_down', 'internal_scale_down', '30hz', 'freeze', 'placeholder'];
export const REFERENCE_MODELS = ['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1'];
const WATCH_MS = 20_000;
const BUILD_MS = 60 * 60_000;
const LANE_MS = 50 * 60_000;

export interface Frame { frame_seq: number; presented_ns: number; rung?: string; cpu_ms?: number; gpu_ms?: number | null }
export interface After { after_ms: number; rung?: string; reason?: string }
interface Answer { ok: boolean; live?: { frames: Frame[]; after: (After | null)[] } }

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}`); };

function childEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(GIT_|CLAUDE|DEEP_)/.test(key) && !/PLANT/.test(key)) env[key] = value;
  return { ...env, NO_COLOR: '1', ...extra };
}

export function onReferenceMac(): void {
  if (process.platform !== 'darwin') blocked(`deep-show live opens its window only on macOS; this machine is ${process.platform}`);
  const model = execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).trim();
  if (!REFERENCE_MODELS.includes(model)) inconclusive(`frame times count only on a reference Mac (${REFERENCE_MODELS.join(', ')}); this is a ${model}`);
}

let built: string | undefined;
function deepShow(): string {
  if (built) return built;
  const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', '-p', 'deep-show', '--bin', 'deep-show'], {
    cwd: REPO, env: childEnv({ CARGO_TARGET_DIR: TARGET }), encoding: 'utf8', maxBuffer: 1 << 26, timeout: BUILD_MS,
  });
  expect(r.status, `cargo build -p deep-show --bin deep-show: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  built = join(TARGET, 'debug', 'deep-show');
  return built;
}

function showpieceScenario(evidence: string, planted?: string): Record<string, unknown> {
  const document = JSON.parse(readFileSync(join(REPO, 'benchmarks', 'canvas', 'showpiece.json'), 'utf8'));
  delete document.id;
  delete document.layers;
  for (const item of Object.values(document.items ?? {}) as Record<string, unknown>[]) delete item.layer;
  expect(document.budget?.class, 'the fixture is a showpiece').toBe('showpiece');
  const [w, h] = document.size as [number, number];
  return {
    evidence,
    ...(planted ? { planted } : {}),
    sessions: { s1: { thread: 'thread-a', name: 'agent-a', process: { pid: 4100, start: 1000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }],
    panels: { main: { rect: [0, 0, w, h] } }, docs: { piece: { panel: 'main' } }, window: [w, h + 40], clock: { refresh_hz: 60, lead: 0, check: 0 },
    calls: [{ call: 'deep_show', session: 's1', doc: 'piece', document, at: 0 }],
    live: { watch_from: 'first_frame', watch_ms: WATCH_MS, after: [{ after_ms: WATCH_MS - 100, call: { call: 'presented', panel: 'main' } }] },
  };
}

export function liveShowpiece(planted?: string): { frames: Frame[]; after: After } {
  const bin = deepShow();
  const evidence = realpathSync(mkdtempSync(join(tmpdir(), 'live5351-')));
  try {
    const r = spawnSync(bin, ['live'], { input: `${JSON.stringify(showpieceScenario(evidence, planted))}\n`, env: childEnv(), encoding: 'utf8', maxBuffer: 1 << 28, timeout: 180_000 });
    const last = (r.stdout ?? '').trim().split('\n').at(-1) ?? '';
    let answer: Answer | null = null;
    try { answer = JSON.parse(last) as Answer; } catch { answer = null; }
    expect(answer?.ok, `deep-show live answers ok: ${last.slice(0, 600)} ${(r.stderr ?? '').slice(-800)}`).toBe(true);
    const frames = answer!.live!.frames;
    const after = answer!.live!.after?.[0];
    expect(after, `the after call answered: ${JSON.stringify(answer!.live!.after)}`).toBeTruthy();
    expect(frames.length, 'frames presented in the watch').toBeGreaterThan(2 * STEP_AFTER);
    for (const f of frames) {
      expect(typeof f.rung, `frame ${f.frame_seq} names the rung it was drawn at: ${JSON.stringify(f)}`).toBe('string');
      expect(typeof f.cpu_ms === 'number' && Number.isFinite(f.cpu_ms), `frame ${f.frame_seq} gives the CPU time it charged its meter: ${JSON.stringify(f)}`).toBe(true);
    }
    return { frames, after: after! };
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export const overFrameTime = (f: Frame): boolean => f.cpu_ms! > SHOWPIECE_CPU_MS || (typeof f.gpu_ms === 'number' && f.gpu_ms > SHOWPIECE_GPU_MS);
export const describeFrame = (f: Frame): string => `frame ${f.frame_seq} at ${f.rung}: ${f.cpu_ms} ms CPU${typeof f.gpu_ms === 'number' ? `, ${f.gpu_ms} ms GPU` : ''}`;

export function longestRunOver(frames: Frame[]): number {
  let best = 0;
  let run = 0;
  for (const f of frames) {
    run = overFrameTime(f) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

export interface Piece { name: string; claim: string; why?: string; rung: string | null; reason: string | null; late?: { frame: number }[] }
export interface FloorReport { format: string; mode: string; claim: string; why: string; machine: { model: string; floor: boolean }; pieces?: Piece[]; asks: { what: string }[] }

export function floorLane(flags: string[]): { report: FloorReport; code: number | null } {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'pace5351-')));
  mkdirSync(join(home, 'home'));
  try {
    const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'pacing.mjs'), 'floor', ...flags], {
      cwd: REPO, env: childEnv({ HOME: join(home, 'home') }), encoding: 'utf8', maxBuffer: 1 << 28, timeout: LANE_MS,
    });
    if (r.error && /ETIMEDOUT/.test(String(r.error))) inconclusive(`node scripts/pacing.mjs floor ${flags.join(' ')} ran past ${LANE_MS / 60_000} min`);
    const last = (r.stdout ?? '').trim().split('\n').at(-1) ?? '';
    let report: FloorReport;
    try { report = JSON.parse(last) as FloorReport; } catch { throw Error(`the lane's last line is not its report (exit ${r.status}): ${last.slice(0, 600)} ${(r.stderr ?? '').slice(-800)}`); }
    expect(report.mode, 'the report names its mode').toBe('floor');
    if (!report.machine.floor) blocked(`no floor Mac is leased (this is a ${report.machine.model}): ${report.asks.map((a) => a.what).join('; ') || report.why}`);
    if (report.claim === 'INCONCLUSIVE' && /no grant/i.test(report.why)) inconclusive(`the lane had no timed grant: ${report.why}`);
    return { report, code: r.status };
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
