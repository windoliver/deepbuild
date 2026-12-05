import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import * as base from '../212/helpers.ts';
import { REPO, blocked, brief, isObject, type JsonObject } from '../212/helpers.ts';

export const CRITERIA = { 1: '#3975.8bce6a80', 2: '#3975.ee809b76', 3: '#3975.d8f20aa6', 4: '#3975.1b9e42e3' } as const;
export const titlePrefix = (n: keyof typeof CRITERIA): string => `AC${n} ${CRITERIA[n]}`;

export type Verdict = 'one_instance' | 'worker_buffers';
export const VERDICTS: readonly Verdict[] = ['one_instance', 'worker_buffers'];
export const otherVerdict = (v: Verdict): Verdict => (v === 'one_instance' ? 'worker_buffers' : 'one_instance');

export interface Startup { planted?: string; verdict?: Verdict }
export interface Scenario extends Startup { threads?: number; record?: JsonObject }
export const logicAnswers = (calls: JsonObject[], startup: Startup = {}, ms = base.LOGIC_RUN_LIMIT_MS, bin = base.logicDebug()): JsonObject[] =>
  base.logicAnswers(calls, startup as base.Startup, ms, bin);
export const showAnswers = (calls: JsonObject[], scenario: Scenario = {}, ms = base.LOGIC_RUN_LIMIT_MS): JsonObject[] =>
  base.showAnswers(calls, scenario as base.Scenario, ms);

export const RECORD = 'benchmarks/step-blocks.json';
export const RULE = 'benchmarks/step-blocks.mjs';
export const REFERENCE_MACS = ['Mac15,7', 'Mac15,12', 'Mac17,10'];
export const FIXTURE = { agents: 8000, blocks: 8 } as const;
export const THREADS: Record<Verdict, number> = { one_instance: 1, worker_buffers: 4 };
export const MIN_STEPS = 300;
export const MOST_TIMES_ONE_INSTANCE = 0.5;
export const SYNC_UNDER_MS = 0.2;

export type Rule = (record: unknown) => unknown;
export async function loadRule(): Promise<Rule> {
  const path = join(REPO, RULE);
  if (!existsSync(path)) blocked(`there is no ${RULE}, the benchmark whose exported verdict(record) decides the form`);
  const module = (await import(pathToFileURL(path).href)) as { verdict?: unknown };
  if (typeof module.verdict !== 'function') blocked(`${RULE} exports no function verdict(record)`);
  return module.verdict as Rule;
}
export function loadRecord(): unknown {
  const path = join(REPO, RECORD);
  if (!existsSync(path)) blocked(`there is no ${RECORD}, the benchmark's record`);
  try { return JSON.parse(readFileSync(path, 'utf8')) as unknown; } catch (error) { return blocked(`${RECORD} isn't JSON: ${String(error)}`); }
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const at = (v: unknown, ...path: string[]): unknown => path.reduce<unknown>((o, key) => (isObject(o) ? o[key] : undefined), v);
export function expectedVerdict(record: unknown): Verdict {
  const host = at(record, 'host');
  if (!isObject(host) || !REFERENCE_MACS.includes(host['model'] as string)) return 'one_instance';
  if (host['power'] !== 'ac' || host['low_power_mode'] !== false || host['thermal'] !== 'nominal') return 'one_instance';
  const [cores, start, end] = [host['cores'], at(record, 'load_1m', 'start'), at(record, 'load_1m', 'end')];
  if (!Number.isSafeInteger(cores) || (cores as number) < 1 || !finite(start) || !finite(end) || start < 0 || end < 0) return 'one_instance';
  if (start > (cores as number) || end > (cores as number)) return 'one_instance';
  if (at(record, 'fixture', 'agents') !== FIXTURE.agents || at(record, 'fixture', 'blocks') !== FIXTURE.blocks) return 'one_instance';
  const wall: Record<string, [number, number]> = {};
  for (const form of VERDICTS) {
    const m = at(record, 'forms', form);
    if (!isObject(m) || m['threads'] !== THREADS[form] || !Number.isSafeInteger(m['steps']) || (m['steps'] as number) < MIN_STEPS) return 'one_instance';
    const [p50, p95] = [at(m, 'wall_ms', 'p50'), at(m, 'wall_ms', 'p95')];
    if (!finite(p50) || !finite(p95) || !(p50 > 0) || !(p95 > 0)) return 'one_instance';
    wall[form] = [p50, p95];
  }
  const [s50, s95] = [at(record, 'forms', 'worker_buffers', 'sync_ms', 'p50'), at(record, 'forms', 'worker_buffers', 'sync_ms', 'p95')];
  if (!finite(s50) || !finite(s95) || s50 < 0 || s95 < 0) return 'one_instance';
  const [one, buffers] = [wall['one_instance']!, wall['worker_buffers']!];
  if (buffers[0] > MOST_TIMES_ONE_INSTANCE * one[0] || buffers[1] > MOST_TIMES_ONE_INSTANCE * one[1]) return 'one_instance';
  return s95 < SYNC_UNDER_MS ? 'worker_buffers' : 'one_instance';
}

export interface Planted { ratio: number; ratio95?: number; sync: number; sync50?: number; verdict?: string }
export function planted({ ratio, ratio95 = ratio, sync, sync50 = sync / 2, verdict }: Planted): JsonObject {
  return {
    host: { model: 'Mac17,10', os: 'macOS', power: 'ac', low_power_mode: false, thermal: 'nominal', cores: 18 },
    load_1m: { start: 2.5, end: 3.5 },
    fixture: { agents: FIXTURE.agents, blocks: FIXTURE.blocks, sha256: '0'.repeat(64) },
    forms: {
      one_instance: { threads: 1, steps: 600, wall_ms: { p50: 10, p95: 12 } },
      worker_buffers: { threads: 4, steps: 600, wall_ms: { p50: +(10 * ratio).toFixed(6), p95: +(12 * ratio95).toFixed(6) }, sync_ms: { p50: sync50, p95: sync } },
    },
    ...(verdict === undefined ? {} : { verdict }),
  };
}

export interface StepBlocksRecord { stored: unknown; byRule: unknown; byOracle: Verdict }
export async function stepBlocksRecord(): Promise<StepBlocksRecord> {
  const rule = await loadRule();
  const record = loadRecord();
  return { stored: at(record, 'verdict'), byRule: rule(structuredClone(record)), byOracle: expectedVerdict(record) };
}
export function recordProblems(record: StepBlocksRecord): string[] {
  const out: string[] = [];
  if (record.byRule !== record.byOracle) out.push(`${RULE}'s verdict(record) gives ${brief(record.byRule)} for ${RECORD}, and its numbers give ${record.byOracle} by the design's rule`);
  if (record.stored !== record.byOracle) out.push(`${RECORD} stores the verdict ${brief(record.stored ?? null)}, and its numbers give ${record.byOracle} by the design's rule`);
  return out;
}
export async function storedVerdict(): Promise<Verdict> {
  const record = await stepBlocksRecord();
  expect(recordProblems(record), `${RECORD} stores the verdict its own numbers give by ${RULE}`).toEqual([]);
  return record.byOracle;
}

export function syncedPagesOf(row: base.StepRow | undefined): number[] | null {
  const pages = row?.raw['synced_pages'];
  return Array.isArray(pages) && pages.every((n) => Number.isSafeInteger(n) && (n as number) >= 0) ? (pages as number[]) : null;
}
