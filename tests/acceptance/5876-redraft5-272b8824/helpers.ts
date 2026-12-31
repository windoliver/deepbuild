import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOW = 'deep-show';

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key === 'AI_AGENT') delete process.env[key];

const brief = (value: JsonValue | undefined, n = 2000): string => (JSON.stringify(value) ?? 'undefined').slice(0, n);
const isObject = (value: JsonValue | undefined): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value);
function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${brief(value)}`).toBe(true);
  return value as JsonObject;
}
function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${brief(value)}`).toBe(true);
  return value as JsonValue[];
}
function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${brief(value)}`).toBe(true);
  return value as number;
}

export function useDeepShow(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-5876-r5-bin-'));
    const args = ['build', '--locked', '--bin', SHOW];
    const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.error) error = `cargo could not run: ${r.error.message}`;
    else if (r.status !== 0) error = `cargo ${args.join(' ')} failed:\n${(r.stderr ?? '').slice(-4000)}`;
    else copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', SHOW), join(dir, SHOW));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    expect(error, `${SHOW} builds`).toBe('');
    return join(dir, SHOW);
  };
}

export function useEvidence(): () => string {
  let dir = '';
  beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-5876-r5-ev-'))); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

const SESSION = 'sess-alpha';
const ulid = (n: number): string => `01JC5876R5${String(n).padStart(16, '0')}`;
const DOC = { plant: ulid(1), bare: ulid(2), meter: ulid(3) } as const;

const SIZE = [1920, 1080];
const PUFFS = 8;
const PUFF_PX = 2400;
export const PLANTED_READ = 'frame_cost_ranks_by_estimate';

const figureClass = (frameGpuMs: number): JsonObject => ({ class: 'figure', frame_gpu_ms: frameGpuMs });

function scene(withPlant: boolean, budget: JsonObject): JsonObject {
  const items: JsonObject = {
    cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [0, 0, 0], orbit: { azimuth: 0, elevation: 0, distance: 20 }, view_width: 8 } },
    anchor: { id: 'anchor', kind: 'mark.box@1', name: 'Anchor', order: 'a1', params: { size: [0.01, 0.01, 0.01] }, at: { pos: [0, 0, 0] } },
  };
  if (withPlant) {
    items['puffs'] = {
      id: 'puffs', kind: 'particles@1', name: 'Puffs', order: 'a2',
      params: {
        count: PUFFS, emit: { anchor: 'anchor', shape: 'point', rate: 80, span: 0.1 }, life: [100, 100],
        motion: { ballistic: { v0: [0, 0], gravity: [0, 0, 0], drag: 0 } },
        size: PUFF_PX, opacity: 0.1, color: [{ at: 0, role: 'muted' }, { at: 1, role: 'muted' }], draw: 'puff', resolution: 'full', seed: 5876,
      },
    };
  }
  return {
    format: 1, profile: 'scene', title: withPlant ? 'Eight puffs' : 'No puffs',
    description: withPlant ? 'A camera, a 1 cm box and eight full-frame puffs at full resolution.' : 'A camera and a 1 cm box.',
    size: SIZE, camera: 'cam', seed: 5876, transport: { span: '10s' }, requires: { modules: { scene3d: '^1', effects: '^1' } }, budget, items,
  };
}

const show = (doc: string, document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] });
const frameCost = (doc: string): JsonObject => ({ call: 'deep_query', session: SESSION, doc, what: 'frame_cost', of: { t: '1s' } });

function run(bin: string, evidence: string, docs: string[], calls: JsonObject[], planted: string | undefined): JsonObject[] {
  const scenario: JsonObject = {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: frame cost', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1920, 1080] } },
    docs: Object.fromEntries(docs.map((d) => [d, { panel: 'main' }])),
    ...(planted === undefined ? {} : { planted }),
    calls,
  };
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  expect(r.error, `${SHOW} run finished within 30 minutes`).toBeUndefined();
  expect(r.status, `${SHOW} run exits 0 (${r.signal ?? 'no signal'}); stderr: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${SHOW} run: one answer line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${SHOW} run: the answer`);
  expect(answer['ok'], `${SHOW} run takes the scenario: ${brief(answer)}`).toBe(true);
  const replies = arr(answer['replies'], 'the replies').map((x, i) => obj(x, `replies[${i}]`));
  expect(replies.length, 'one reply per call').toBe(calls.length);
  return replies;
}

function presented(reply: JsonObject, what: string): void {
  expect(reply['outcome'], `${what} is presented; the show's outcome and issues: ${brief(reply)}`).toBe('presented');
}

interface Estimate { gpu_ms: number; contributors: string[] }

export function estimateAtCheck(bin: string, evidence: string): Estimate {
  const [reply] = run(bin, evidence, [DOC.meter], [show(DOC.meter, scene(true, figureClass(0.001)))], undefined);
  expect(reply!['outcome'], `the scene with the plant under a frame_gpu_ms of 0.001 ms is refused by the check: ${brief(reply)}`).toBe('refused');
  const over = arr(reply!['issues'], 'the refusal\'s issues').map((i, n) => obj(i, `issues[${n}]`)).find((i) => i['code'] === 'over_budget');
  expect(over, `the refusal holds an over_budget issue: ${brief(reply!['issues'])}`).toBeDefined();
  return {
    gpu_ms: num(obj(over!['actual'], 'over_budget\'s actual')['gpu_ms'], 'the check\'s estimate of the frame\'s GPU time'),
    contributors: arr(over!['ids'], 'over_budget\'s top contributors').map(String),
  };
}

interface Read { reply: JsonObject; rows: JsonObject[]; p50: number; p95: number }

function percentile(frame: JsonObject, p: 'p50' | 'p95', what: string): number {
  const gpu = frame['gpu_ms'];
  if (isObject(gpu)) return num(gpu[p], `${what}: frame.gpu_ms.${p}`);
  return num(obj(frame[p], `${what}: frame.${p}`)['gpu_ms'], `${what}: frame.${p}.gpu_ms`);
}

function measured(reply: JsonObject, what: string): Read {
  const text = JSON.stringify(reply);
  if (text.includes('INCONCLUSIVE')) expect.fail(`INCONCLUSIVE: ${what} is INCONCLUSIVE, so nothing is judged: ${brief(reply)}`);
  if (text.includes('BLOCKED')) expect.fail(`BLOCKED: ${what} is BLOCKED: ${brief(reply)}`);
  const frame = obj(reply['frame'], `${what}: frame (${brief(reply)})`);
  return {
    reply,
    rows: arr(reply['rows'], `${what}: rows`).map((r, i) => obj(r, `${what}: rows[${i}]`)),
    p50: percentile(frame, 'p50', what),
    p95: percentile(frame, 'p95', what),
  };
}

interface Reads { limit: number; plant: Read; bare: Read }

export function readWithAndWithoutPlant(bin: string, evidence: string, limit: number, planted: string | undefined): Reads {
  const [shownPlant, shownBare, plantReply, bareReply] = run(bin, evidence, [DOC.plant, DOC.bare], [
    show(DOC.plant, scene(true, figureClass(limit))),
    show(DOC.bare, scene(false, figureClass(limit))),
    frameCost(DOC.plant),
    frameCost(DOC.bare),
  ], planted);
  presented(shownPlant!, `the scene with the plant in the figure class at ${limit} ms`);
  presented(shownBare!, `the scene without the plant in the figure class at ${limit} ms`);
  const plant = measured(plantReply!, 'frame_cost with the plant');
  const bare = measured(bareReply!, 'frame_cost without the plant');
  console.log(`frame_cost: with the plant ${brief({ machine: plant.reply['machine'] ?? null, profile: plant.reply['profile'] ?? null, frame: plant.reply['frame'] ?? null, rows: plant.rows.slice(0, 6) })}; without it ${brief({ frame: bare.reply['frame'] ?? null, rows: bare.rows.slice(0, 6) })}; class limit ${limit} ms`);
  return { limit, plant, bare };
}

export const rowName = (r: JsonObject): string => `${String(r['kind'])} ${String(r['id'])}`;

export function frameOverItsClassOnlyWithPlant(reads: Reads): void {
  const { limit, plant, bare } = reads;
  const times = `frame GPU p95 with the plant ${plant.p95} ms, without it ${bare.p95} ms (p50 ${plant.p50} and ${bare.p50}), class limit ${limit} ms`;
  expect(plant.p95, `the frame with the plant is over its class: ${times}`).toBeGreaterThan(limit);
  expect(bare.p95, `the frame without the plant is within its class: ${times}`).toBeLessThanOrEqual(limit);
}

export function plantedPassOf(reads: Reads): JsonObject {
  const isPass = (r: JsonObject): boolean => r['kind'] === 'pass';
  const bareIds = new Set(reads.bare.rows.filter(isPass).map((r) => r['id']));
  const own = reads.plant.rows.filter((r) => isPass(r) && !bareIds.has(r['id']));
  expect(own.length, `one pass is in the read with the plant and not in the read without it; with: ${reads.plant.rows.filter(isPass).map(rowName).join(', ')}; without: ${reads.bare.rows.filter(isPass).map(rowName).join(', ')}`).toBe(1);
  return own[0]!;
}

export function rankingFailures(reads: Reads, pass: JsonObject): string[] {
  const out: string[] = [];
  const first = reads.plant.rows[0]!;
  if (first['kind'] !== pass['kind'] || first['id'] !== pass['id']) {
    const at = reads.plant.rows.findIndex((r) => r['kind'] === pass['kind'] && r['id'] === pass['id']) + 1;
    out.push(`the first row is ${rowName(first)} (gpu_ms ${brief(first['gpu_ms'])}), not the planted pass ${rowName(pass)} (gpu_ms ${brief(pass['gpu_ms'])}), which is row ${at}`);
  }
  const drop = reads.plant.p50 - reads.bare.p50;
  const saves = pass['saves_ms'];
  if (typeof saves !== 'number') out.push(`${rowName(pass)} carries no saves_ms: ${brief(pass)}`);
  else if (!(Math.abs(saves - drop) <= 0.25 * drop)) out.push(`${rowName(pass)}'s saves_ms ${saves} is not within 25% of the measured drop ${drop.toFixed(3)} ms (frame GPU p50 ${reads.plant.p50} ms with it less ${reads.bare.p50} ms without it)`);
  return out;
}
