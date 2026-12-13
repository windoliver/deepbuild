import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { decodePng } from '../161/helpers.ts';
import { binary } from '../3569/helpers.ts';
import { putEvidence, runShow } from '../535/helpers.ts';
import { expectedRgba, type Legend } from './fixtures.ts';

export { putEvidence };
export { useTemp } from '../2386/helpers.ts';

export type Json = { [key: string]: any };
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const ROWS_TOOL = join(REPO, 'packages', 'jobs', 'asset-tools', 'pixel', 'run-rows.mjs');
export const ROWS_KIND = 'sprite.rows';
export const ROWS_TOOL_ID = 'deep-rows@1.0.0';
export const PLANT_ENV = 'DEEP_2372_PLANT';
export const TIMEOUT = 3_600_000;
export const AC = {
  1: 'AC1 #2372.3d47fbd4',
  2: 'AC2 #2372.f57dbebd',
  3: 'AC3 #2372.814100d9',
  4: 'AC4 #2372.b18f53e3',
  5: 'AC5 #2372.91e55f63',
  6: 'AC6 #2372.844a7868',
} as const;
export type JobPlant = 'rows_bottom_up' | 'pads_short_row';
export type ReadPlant = 'pixels_nearest_color' | 'pixels_changed_opaque_only' | 'pixels_lone_diagonal';

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

export function toolEnv(plant?: JobPlant): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') || /^DEEP_\d+_PLANT$/.test(k)) delete env[k];
  if (plant) env[PLANT_ENV] = plant;
  return env;
}

export interface Ran { outputs: Record<string, Buffer>; refused: string | null }
export function answerOf(stdout: string, what: string): Ran {
  let answer: Json = {};
  try { answer = JSON.parse(stdout.trim().split('\n').pop() || '{}') as Json; } catch (e) { expect.fail(`${what} answers one JSON line: ${e instanceof Error ? e.message : String(e)}: ${stdout.slice(0, 600)}`); }
  const outputs = Object.fromEntries(Object.entries((answer['outputs'] ?? {}) as Record<string, string>).map(([n, b]) => [n, Buffer.from(b, 'base64')]));
  return { outputs, refused: typeof answer['refused'] === 'string' ? answer['refused'] : null };
}

export const rowsInput = (params: Json, inputs: Json = {}): string => `${JSON.stringify({ params, inputs })}\n`;

export function runRows(params: Json, inputs: Json = {}, plant?: JobPlant): Ran {
  const what = `sprite.rows${plant ? ` planted ${plant}` : ''}`;
  const r = spawnSync(process.execPath, [ROWS_TOOL], { cwd: dirname(ROWS_TOOL), input: rowsInput(params, inputs), encoding: 'utf8', maxBuffer: 1 << 28, env: toolEnv(plant), timeout: 300_000, killSignal: 'SIGKILL' });
  expect(r.status, `${what} exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  return answerOf(r.stdout ?? '', what);
}

export function frameNames(outputs: Record<string, unknown>): string[] {
  return Object.keys(outputs).filter((k) => k.startsWith('frame.')).sort();
}

export function framesOf(ran: Ran, count: number, what: string): Buffer[] {
  expect(ran.refused, `${what} isn't refused`).toBeNull();
  const names = Array.from({ length: count }, (_, k) => `frame.${k}`);
  expect(frameNames(ran.outputs), `${what} writes ${names.join(', ')}`).toEqual(names.sort());
  return names.map((n) => ran.outputs[n]!);
}

export function firstRowDiffering(png: Buffer, rows: string[], legend: Legend): number | null {
  const img = decodePng(png);
  const want = expectedRgba(rows, legend);
  if (img.width !== [...rows[0]!].length || img.height !== rows.length) return 0;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const o = (y * img.width + x) * 4;
      const opaque = want[o + 3] === 255;
      const same = opaque ? [0, 1, 2, 3].every((i) => img.rgba[o + i] === want[o + i]) : img.rgba[o + 3] === 0;
      if (!same) return y + 1;
    }
  }
  return null;
}

export function releaseCore(): string {
  const r = spawnSync(process.execPath, [join(REPO, 'scripts/throttle.mjs'), 'build', '--wait', '1440', '--', join(REPO, 'scripts/lease'), 'cargo', 'build', '--locked', '--release', '--bin', 'deep-show'], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 1440 * 60_000, killSignal: 'SIGKILL',
    env: { ...process.env, PATH: `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? '/usr/bin:/bin'}`, CARGO_INCREMENTAL: '0', DEEP_LEASE_WAIT: '1440' },
  });
  if (r.status !== 0) expect.fail(`BLOCKED: cargo build --locked --release --bin deep-show (through scripts/throttle.mjs build and scripts/lease) exits ${String(r.status)}: ${(r.stderr ?? '').slice(-2000)}; this is not a pass`);
  return join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'release', 'deep-show');
}

export async function canvasCore(): Promise<string> {
  const b = await binary('deep-show');
  if (typeof b === 'string') expect.fail(b);
  return b.path;
}

export const SESSION = 'sess-2372';
const SESSIONS: Json = { [SESSION]: { thread: 'thread-2372', name: 'Agent: sprites as rows', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: Json[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }];

export interface PixelsRead { of: string; frame?: number; palette: string | string[]; against?: number }
export const pixelsCall = (r: PixelsRead): Json => ({ call: 'deep_query', session: SESSION, what: 'pixels', ...r });

export const pixelsScenario = (evidence: string, reads: PixelsRead[], planted?: ReadPlant): Json => ({
  evidence, sessions: SESSIONS, processes: PROCESSES, panels: { main: { rect: [0, 0, 800, 600] } }, docs: {},
  ...(planted ? { planted } : {}), calls: reads.map(pixelsCall),
});

export function readsOnCore(bin: string, evidence: string, reads: PixelsRead[], planted?: ReadPlant): Json[] {
  return runShow(bin, pixelsScenario(evidence, reads, planted), 'deep_query what: pixels') as Json[];
}

export function answered(reply: Json, what: string): Json {
  expect(reply['code'], `${what} is read, not refused: ${show(reply)}`).toBeUndefined();
  expect(Array.isArray(reply['rows']), `${what} returns rows: ${show(reply)}`).toBe(true);
  return reply;
}

export const nonZero = (counts: Record<string, number>): Record<string, number> => Object.fromEntries(Object.entries(counts).filter(([, n]) => n !== 0));
