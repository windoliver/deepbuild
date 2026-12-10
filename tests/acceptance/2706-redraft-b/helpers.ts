import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { answered } from '../446/helpers.ts';
import { takeGpuLease } from '../2516/helpers.ts';
import {
  BASE_SHA, CONTACT, REPO, RUNS, TIMED_SETTINGS, drive, median, p95, sha256, withoutGitVars, writeJson,
  type JsonObject, type JsonValue,
} from '../2706/helpers.ts';

export {
  AC, BASE_SHA, CONTACT, GPU_LEASE, PREPASS, MARCH, BLUR, REPO, RUNS, TIMED_SETTINGS, failsNaming, inconclusive, requireMetal, useDir, useGpu,
} from '../2706/helpers.ts';
export type { JsonObject, JsonValue } from '../2706/helpers.ts';

export const CASTLE = 'packs/examples/castle.json';
export const CASTLE_LOOK = 'packs/examples/castle.look.json';
export const HD: [number, number] = [1920, 1080];
export const FRAMES = 40;
export const WARM_FRAMES = 10;
export const KEPT_FRAMES = RUNS * (FRAMES - WARM_FRAMES);
export const EVIDENCE = join(REPO, 'docs', 'evidence', '2706');
export const RECORD_FILE = /^contact-cost-[0-9a-f]{12}\.json$/;

type Load = { start: number; end: number };
export interface Bench {
  references: { model: string; chip: string; memoryBytes: number }[];
  fingerprint: () => JsonObject;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  judgeLimit: (o: { limit: number; runs: number[]; fingerprint: JsonValue; loads: JsonValue; idle: JsonValue; others: JsonValue }) => JsonObject;
}
interface Throttle { gpuMark: () => unknown; gpuOthersSince: (mark: unknown) => JsonObject }
export const benchmark = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
const throttle = async (): Promise<Throttle> => (await import(join(REPO, 'scripts', 'throttle.mjs'))) as Throttle;

export type RunTimes = Map<string, Map<string, number[]>>;
export interface RunConditions { load: Load; idle: number | null; others: JsonObject }
export type Timed = { status: 'INCONCLUSIVE'; reason: string } | { status: 'READ'; runs: RunTimes[]; conditions: RunConditions[] };

export async function timeUnderTheLease(leaseFile: string, drawRun: (k: number) => RunTimes): Promise<Timed> {
  const { idleMark, idleSince } = await benchmark();
  const { gpuMark, gpuOthersSince } = await throttle();
  const lease = takeGpuLease(leaseFile);
  if (!lease.ok) return { status: 'INCONCLUSIVE', reason: lease.reason };
  try {
    drawRun(0);
    const runs: RunTimes[] = [];
    const conditions: RunConditions[] = [];
    for (let k = 1; k <= RUNS; k++) {
      const start = loadavg()[0]!;
      const cores = idleMark();
      const gpu = gpuMark();
      runs.push(drawRun(k));
      conditions.push({ idle: idleSince(cores), others: gpuOthersSince(gpu), load: { start, end: loadavg()[0]! } });
      if (!lease.ours()) return { status: 'INCONCLUSIVE', reason: `the machine's GPU lease (${leaseFile}) was taken by another job during run ${k}` };
    }
    return { status: 'READ', runs, conditions };
  } finally { lease.release(); }
}

export function castleRun(bin: string, dir: string, k: number): RunTimes {
  const castle = JSON.parse(readFileSync(join(REPO, CASTLE), 'utf8')) as JsonObject;
  const look = JSON.parse(readFileSync(join(REPO, CASTLE_LOOK), 'utf8')) as JsonObject;
  const doc = writeJson(dir, 'castle-contact', { ...castle, light_policy: { contact: CONTACT } });
  const order = TIMED_SETTINGS.map((_, i) => TIMED_SETTINGS[(i + k) % TIMED_SETTINGS.length]!);
  const replies = drive(bin, dir, order.map((s): JsonObject => ({
    call: 'view3d', doc, look: { ...look, ao: s.ao }, size: HD, packs: [join(REPO, 'packs', 'composites-1.0.0')],
    frames: FRAMES, fps: 30, timings: true, capture: [],
  })));
  const run: RunTimes = new Map();
  order.forEach((s, i) => {
    const what = `run ${k}, ${s.name}`;
    const reply = answered(replies[i]!, what);
    expect((reply['profiler'] as JsonObject | undefined)?.['name'], `${what}: the passes are timed by wgpu-profiler's GPU timestamps, read after the frame (#1657)`).toBe('wgpu-profiler');
    const frames = reply['frames'];
    expect(Array.isArray(frames) && frames.length === FRAMES, `${what}: all ${FRAMES} frames are reported`).toBe(true);
    const byPass = new Map<string, number[]>(s.passes.map((p) => [p, []]));
    (frames as JsonValue[]).slice(WARM_FRAMES).forEach((f, j) => {
      const ms = (f as JsonObject)['passes_ms'] as JsonObject | undefined;
      for (const p of s.passes) {
        const v = ms?.[p];
        expect(typeof v === 'number' && Number.isFinite(v) && v > 0, `${what}, frame ${j + WARM_FRAMES}: passes_ms times ${p} (got ${JSON.stringify(v)}; passes_ms ${JSON.stringify(ms)?.slice(0, 600)})`).toBe(true);
        byPass.get(p)!.push(v as number);
      }
    });
    run.set(s.name, byPass);
  });
  return run;
}

export interface PassRecord { p50: number; p95: number; frames: number; run_medians: number[] }
export interface ContactCost {
  issue: number;
  base: string;
  head: string;
  scene: JsonObject;
  fingerprint: JsonValue;
  loads: JsonValue;
  idle: JsonValue;
  others: JsonValue;
  settings: { name: string; ao: JsonValue; passes: Record<string, PassRecord> }[];
}

export function headCommit(): string {
  return spawnSync('git', ['rev-parse', 'HEAD'], { cwd: REPO, encoding: 'utf8', env: withoutGitVars() }).stdout.trim();
}

export const SCENE: JsonObject = { doc: CASTLE, look: CASTLE_LOOK, size: HD, light_policy: { contact: CONTACT }, frames: FRAMES, warm_frames: WARM_FRAMES, fps: 30 };

export function recordOf(got: { runs: RunTimes[]; conditions: RunConditions[] }, fingerprint: JsonObject, head: string): ContactCost {
  return {
    issue: 2706, base: BASE_SHA, head, scene: SCENE, fingerprint,
    loads: got.conditions.map((c) => c.load), idle: got.conditions.map((c) => c.idle), others: got.conditions.map((c) => c.others),
    settings: TIMED_SETTINGS.map((s) => ({
      name: s.name, ao: s.ao,
      passes: Object.fromEntries(s.passes.map((p) => {
        const each = got.runs.map((r) => r.get(s.name)!.get(p)!);
        const all = each.flat();
        return [p, { p50: median(all), p95: p95(all), frames: all.length, run_medians: each.map(median) }];
      })),
    })),
  };
}

export function uncounted(bench: Bench, record: ContactCost): string[] {
  const reasons = new Set<string>();
  for (const s of record.settings) for (const r of Object.values(s.passes)) {
    const verdict = bench.judgeLimit({ limit: Math.max(...r.run_medians), runs: r.run_medians, fingerprint: record.fingerprint, loads: record.loads, idle: record.idle, others: record.others });
    if (verdict['status'] !== 'PASS') reasons.add(`${String(verdict['status'])}: ${String(verdict['reason'])}`);
  }
  return [...reasons];
}

function shapeGaps(record: ContactCost): string[] {
  const gaps: string[] = [];
  if (record.scene['doc'] !== CASTLE) gaps.push(`the record times ${JSON.stringify(record.scene['doc'])}, not the castle`);
  if (JSON.stringify(record.scene['size']) !== JSON.stringify(HD)) gaps.push(`the record is at ${JSON.stringify(record.scene['size'])}, not 1920 × 1080`);
  if (JSON.stringify((record.scene['light_policy'] as JsonObject | undefined)?.['contact']) !== JSON.stringify(CONTACT)) gaps.push('the record names no contact shadow on the sun');
  for (const want of TIMED_SETTINGS) {
    const s = record.settings.find((x) => x.name === want.name);
    if (!s) { gaps.push(`the record has no setting ${want.name}`); continue; }
    if (JSON.stringify(s.ao) !== JSON.stringify(want.ao)) gaps.push(`${want.name}: the record's ao is ${JSON.stringify(s.ao)}`);
    for (const p of want.passes) {
      const r = s.passes[p];
      if (!r) gaps.push(`${want.name}: the record has no reading of ${p}`);
      else if (r.frames !== KEPT_FRAMES || r.run_medians.length !== RUNS) gaps.push(`${want.name}, ${p}: ${r.frames} frames over ${r.run_medians.length} runs, not ${KEPT_FRAMES} over ${RUNS}`);
    }
  }
  return gaps;
}

function notCarried(line: string, record: ContactCost): string[] {
  const shown = new Set((line.match(/\d+(?:\.\d+)?/g) ?? []).map((t) => Number(t).toFixed(2)));
  return record.settings.flatMap((s) => Object.entries(s.passes).flatMap(([pass, r]) =>
    (['p50', 'p95'] as const).filter((q) => !shown.has(r[q].toFixed(2))).map((q) => `${s.name}, ${pass}: the ${q} ${r[q].toFixed(2)} ms is not in the Cost line`)));
}

export function costLineGaps(bench: Bench, line: string, record: ContactCost): string[] {
  return [...shapeGaps(record), ...uncounted(bench, record), ...notCarried(line, record)];
}

export function writeRecord(record: ContactCost): string {
  const body = JSON.stringify(record, null, 2);
  mkdirSync(EVIDENCE, { recursive: true });
  const file = join(EVIDENCE, `contact-cost-${sha256(body).slice(0, 12)}.json`);
  writeFileSync(file, `${body}\n`);
  return file;
}

export function recordedRuns(): { file: string; record: ContactCost }[] {
  const files = existsSync(EVIDENCE) ? readdirSync(EVIDENCE).filter((f) => RECORD_FILE.test(f)) : [];
  return files.map((file) => ({ file, record: JSON.parse(readFileSync(join(EVIDENCE, file), 'utf8')) as ContactCost }));
}

export function softShadowsCostLine(): string {
  const doc = readFileSync(join(REPO, 'docs', 'canvas-primitives.md'), 'utf8');
  const section = doc.split('#### Light policy: soft shadows')[1]?.split('\n#### ')[0];
  expect(section, 'docs/canvas-primitives.md has the section Light policy: soft shadows').toBeDefined();
  const cost = section!.split('\n').find((l) => l.startsWith('**Cost:**'));
  expect(cost, 'Light policy: soft shadows has its Cost line').toBeDefined();
  return cost!;
}
