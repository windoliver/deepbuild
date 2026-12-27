import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import { fingerprint, idleMark, idleSince, judgeMachine } from '../../../scripts/benchmark.mjs';
import { cleanEnv, tilde } from '../178/helpers.ts';
import { REPO, arr, blocked, fmt, isObject, num, obj, shown, str, writeJson, type JsonObject, type JsonValue } from '../476/helpers.ts';

export const AC1 = 'AC1 #477.81ef88eb';
export const REBUILD = 'scene3d.rays_build';
export const PLANTED = 'ray_rebuild_untimed';
export const RUNS = 5;
export const FPS = 60;
const SHOWPIECE_GPU_MS = 10;
const SHOWPIECE_BYTES = 512_000_000;
const SAME_MS = 0.001;
const MOST_INVALID = 0.05;
const GPU_OTHERS_LINE = 0.05;
const RAYS_ON_EITHER_CLASS = { hardware: 'yes', emulated: 'yes' };
const PASSES: Record<string, string[]> = {
  'ray-traced shadows and ambient occlusion': ['scene3d.rays'],
  'ray-traced reflections and bounce light': ['scene3d.ray_light'],
  'the top-level rebuild': [REBUILD],
  skin: ['preskin', 'scene3d.subsurface_share', 'scene3d.subsurface_spread'],
  hair: ['scene3d.strands'],
  'a volume': ['scene3d.volumes'],
  'frame history': ['look.history'],
  text: ['scene3d.labels'],
};

export function runEnvelope(bin: string, out: string, call: JsonObject, planted?: typeof PLANTED): JsonObject {
  const args = ['run', '--ray-verdicts', writeJson(out, 'verdicts', RAYS_ON_EITHER_CLASS), ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${tilde(args.join(' '))}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [{ call: 'adapter' }, call] })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 6_000_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.error, `${name} ran`).toBeUndefined();
  expect(r.status, `${name} exited 0: ${tilde(r.stdout.slice(0, 1500))} ${tilde(r.stderr.slice(-3000))}`).toBe(0);
  const answer = obj(JSON.parse(r.stdout) as JsonValue, `${name}: the answer`);
  const [adapter, envelope] = arr(answer['replies'], `${name}: replies`).map((x) => obj(x, `${name}: a reply`));
  if (!arr(adapter!['granted'], 'the adapter: granted').includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (${shown(adapter!['granted'])})`);
  expect(envelope!['code'], `the envelope was played, not refused: ${tilde(shown(envelope))}`).toBeUndefined();
  expect(r.stderr, `${name} raised no device error: ${tilde(r.stderr.slice(0, 1500))}`).not.toContain('the device raised');
  return envelope!;
}

export function sceneRow(reply: JsonObject): JsonObject {
  const row = arr(reply['fixtures'], 'the envelope: fixtures').map((f) => obj(f, 'a fixture')).find((f) => f['fixture'] === 'scene');
  return obj(row, 'the envelope\'s scene row');
}

export function missingPasses(row: JsonObject): string[] {
  const ran = arr(obj(row['frame_time'], 'the scene: frame_time')['passes'], 'frame_time.passes').map((p) => str(obj(p, 'a pass')['name'], 'a pass: name'));
  return Object.entries(PASSES).flatMap(([part, names]) => names.filter((n) => !ran.includes(n)).map((n) => `${part}: the scene's frame time lists no ${n} (it lists ${ran.join(', ')})`));
}

interface Interval { name: string; from: number; to: number }
function intervalsOf(frame: JsonObject): Interval[] {
  if (!Array.isArray(frame['passes'])) return [];
  return frame['passes'].filter(isObject).map((p) => ({ name: str(p['name'], 'a pass: name'), from: num(p['begin_ms'], 'a pass: begin_ms'), to: num(p['end_ms'], 'a pass: end_ms') }));
}
function covered(passes: Interval[]): number {
  let total = 0; let end = -Infinity;
  for (const { from, to } of [...passes].sort((a, b) => a.from - b.from)) {
    total += Math.max(0, to - Math.max(from, end));
    end = Math.max(end, to);
  }
  return total;
}
const same = (a: number, b: number): boolean => Math.abs(a - b) <= SAME_MS;

export interface Counted { failures: string[]; invalid: number; frames: number }
export function countedRebuilds(reply: JsonObject, seconds: number): Counted {
  const frames = arr(reply['frames'], 'the envelope: frames').map((f) => obj(f, 'a frame')).filter((f) => f['fixture'] === 'scene' && f['run'] !== 0);
  expect(frames.length, `the frame log holds every timed frame of ${RUNS} runs of ${seconds} s`).toBe(RUNS * seconds * FPS);
  const failures: string[] = []; let invalid = 0;
  for (const f of frames) {
    const at = `run ${String(f['run'])} frame ${String(f['frame'])}`;
    const passes = intervalsOf(f);
    const rebuild = passes.find((p) => p.name === REBUILD);
    if (!rebuild) { failures.push(`${at} moves the scene and its frame time lists no ${REBUILD} (it lists ${passes.map((p) => p.name).join(', ') || 'no pass'})`); continue; }
    if (f['gpu_ms'] === null) { invalid++; continue; }
    const reading = num(f['gpu_ms'], `${at}: gpu_ms`);
    if (rebuild.to <= rebuild.from) failures.push(`${at}'s ${REBUILD} covers no time`);
    if (same(reading, covered(passes))) continue;
    failures.push(`${at} reads ${fmt(reading)} ms of GPU where its passes, ${REBUILD} among them, cover ${fmt(covered(passes))} ms`);
  }
  return { failures, invalid, frames: frames.length };
}
export const tooFewReadings = (c: Counted): boolean => c.invalid > MOST_INVALID * c.frames;

export type Status = 'PASS' | 'FAIL' | 'BLOCKED' | 'INCONCLUSIVE';
export interface Judged { status: Status; said: string }
interface Machine { status: string; machine: JsonObject; reason?: string }
interface Throttle { gpuMark: () => unknown; gpuOthersSince: (mark: unknown) => Others }
const throttle = (await import(pathToFileURL(join(REPO, 'scripts', 'throttle.mjs')).href)) as Throttle;
interface Others { share?: number; unread?: string; top?: { command: string } }
export interface Reading { machine: Machine; pixels: [number, number]; idleCores: number | null; others: Others; row: JsonObject; missing: string[] }

const REFERENCE_DISPLAYS: Record<string, [number, number]> = { 'Mac15,7': [3456, 2234], 'Mac15,12': [2560, 1664], 'Mac17,10': [3472, 2266], 'Mac18,1': [3024, 1964] };
export function takeReading(play: (pixels: [number, number]) => JsonObject): Reading {
  const machine = judgeMachine(fingerprint()) as Machine;
  const pixels = REFERENCE_DISPLAYS[String(machine.machine['model'])] ?? REFERENCE_DISPLAYS['Mac15,7']!;
  const idle = idleMark(); const gpu = throttle.gpuMark();
  const row = sceneRow(play(pixels));
  return { machine, pixels, idleCores: idleSince(idle), others: throttle.gpuOthersSince(gpu), row, missing: missingPasses(row) };
}

export function judgeTotals(r: Reading): Judged {
  const time = obj(r.row['frame_time'], 'the scene: frame_time'); const memory = obj(r.row['gpu_memory'], 'the scene: gpu_memory');
  expect([time['limit_ms'], memory['limit_bytes']], 'the scene is held to the showpiece class\'s 10 ms and 512 MB').toEqual([SHOWPIECE_GPU_MS, SHOWPIECE_BYTES]);
  const said = `at ${r.pixels.join(' × ')}: frame time ${String(time['verdict'])} (${shown(time['runs'])}), GPU memory ${String(memory['verdict'])} (peak ${shown(memory['peak_bytes'])} B)`;
  if (r.missing.length) return { status: 'FAIL', said: `${said}; ${r.missing.join('; ')}` };
  if (r.machine.machine['chip'] !== REFERENCE_CHIP) return { status: 'INCONCLUSIVE', said: `${said}; ${String(r.machine.machine['chip'])} gives a reading, never a pass or a failure` };
  if (r.machine.status !== 'PASS') return { status: 'INCONCLUSIVE', said: `${said}; ${r.machine.reason ?? 'off the reference Mac'}` };
  if (memory['verdict'] === 'FAIL') return { status: 'FAIL', said };
  if (r.others.share === undefined || r.others.share > GPU_OTHERS_LINE) return { status: 'INCONCLUSIVE', said: `${said}; the GPU's other users: ${JSON.stringify(r.others)}` };
  if (r.idleCores === null || r.idleCores < 1000) return { status: 'INCONCLUSIVE', said: `${said}; thousandths of a core idle: ${String(r.idleCores)}` };
  const verdicts = [time['verdict'], memory['verdict']];
  return { status: (['FAIL', 'BLOCKED', 'INCONCLUSIVE'] as const).find((v) => verdicts.includes(v)) ?? (verdicts.every((v) => v === 'PASS') ? 'PASS' : 'BLOCKED'), said };
}

const RECORD = join(REPO, 'docs', 'evidence', '477', 'envelope.json');
const REFERENCE_CHIP = 'Apple M5 Max';
const OTHER_CHIPS = ['Apple M1', 'Apple M3'];
const isOf = (row: JsonObject, chip: string): boolean => row['chip'] === chip || String(row['chip']).startsWith(`${chip} `);
const recorded = (): JsonObject[] => (existsSync(RECORD) ? arr(obj(JSON.parse(readFileSync(RECORD, 'utf8')) as JsonValue, 'the record')['machines'], 'the record: machines').map((r) => obj(r, 'a machine')) : []);
function measured(r: Reading): JsonObject {
  const p95s = arr(obj(r.row['frame_time'], 'the scene: frame_time')['runs'], 'frame_time.runs').map((x) => obj(x, 'a run')['p95_ms']);
  const bytes = obj(r.row['gpu_memory'], 'the scene: gpu_memory')['peak_bytes'];
  const read = p95s.filter((x) => typeof x === 'number').sort((a, b) => a - b);
  if (read.length !== RUNS || typeof bytes !== 'number' || r.missing.length) return { status: 'BLOCKED' };
  return { status: 'measured', frame_p95_ms: read[(RUNS - 1) / 2]!, gpu_memory_bytes: bytes };
}
export function recordReading(r: Reading, judged: Judged): void {
  const chip = String(r.machine.machine['chip']);
  const row = chip === REFERENCE_CHIP ? { chip, role: 'reference', ...measured(r), verdict: judged.status } : { chip, ...measured(r) };
  const machines = [...recorded().filter((m) => m['chip'] !== chip), row];
  for (const other of OTHER_CHIPS) if (!machines.some((m) => isOf(m, other))) machines.push({ chip: other, status: 'BLOCKED' });
  mkdirSync(dirname(RECORD), { recursive: true });
  writeFileSync(RECORD, `${JSON.stringify({ issue: 477, machines }, null, 2)}\n`);
}
const isReading = (m: JsonObject): boolean => m['status'] === 'measured' && typeof m['frame_p95_ms'] === 'number' && typeof m['gpu_memory_bytes'] === 'number';
export function judgeOtherMacs(): Judged {
  const machines = recorded();
  const said = `docs/evidence/477/envelope.json: ${machines.map((m) => `${String(m['chip'])} ${String(m['status'])}`).join(', ') || 'no machine'}`;
  const judging = machines.filter((m) => m['chip'] !== REFERENCE_CHIP && ('role' in m || 'verdict' in m));
  if (judging.length) return { status: 'FAIL', said: `${said}; ${judging.map((m) => String(m['chip'])).join(', ')} is a reading and carries a role or a verdict` };
  const unrun = OTHER_CHIPS.filter((chip) => !machines.some((m) => isOf(m, chip) && isReading(m)));
  return unrun.length ? { status: 'BLOCKED', said: `${said}; no reading from ${unrun.join(' or ')}` } : { status: 'PASS', said };
}
