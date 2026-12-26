import { expect } from 'vitest';
import { inconclusive, runGpu as run526, type JsonObject, type JsonValue, type Planted } from '../526/gpu/helpers.ts';

export * from './figures.ts';
export * from './skin.ts';
export * from './tool.ts';
export { arr, failsNaming, frameAt, framesOf, inconclusive, none, num, obj, requireMetal, sha256, shown, str, tilde, useBin, useDir, writeAsset, writeJson, LICENSE, REPO, TIMEOUT, type JsonObject, type JsonValue } from '../526/gpu/helpers.ts';

export const AC = {
  1: 'AC1 #289.69f0cf83',
  2: 'AC2 #289.1edf4245',
  3: 'AC3 #289.62f3c5a8',
  4: 'AC4 #289.a74354c1',
  5: 'AC5 #289.9ca7372e',
  6: 'AC6 #289.63d6b3d1',
  7: 'AC7 #289.2fe7d8fb',
} as const;

export const RATIO = 0.1;
export const LOWER_RATIOS = [0.1, 0.05, 0.02, 0.01, 0.005] as const;
export const SAMPLING = 0.01;
export const NO_LIMIT = 1;

export const runGpu = (bin: string, out: string, calls: JsonObject[], planted?: 'admits_posed_proxy'): JsonObject[] => run526(bin, out, calls, planted as unknown as Planted | undefined);

export interface Skinning { pass: string; item: string; vertices: number }
export function skinningRows(frame: JsonObject, what: string): Skinning[] {
  const counts = frame['counts'] as JsonObject | undefined;
  const rows = counts?.['skinning'];
  if (!Array.isArray(rows)) return expect.fail(`${what} reports no counts.skinning: ${JSON.stringify(counts ?? null).slice(0, 600)}`);
  return rows as unknown as Skinning[];
}
export function preskinProblems(rows: Skinning[], item: string, vertices: number): string[] {
  const mine = rows.filter((r) => r.item === item);
  const total = mine.filter((r) => r.pass === 'preskin').reduce((sum, r) => sum + r.vertices, 0);
  const elsewhere = mine.filter((r) => r.pass !== 'preskin').map((r) => `${item}: the ${r.pass} pass skins ${r.vertices} vertices of its own`);
  return total === vertices ? elsewhere : [...elsewhere, `${item}: ${total} vertices go through the pre-skin, and the full mesh's ${vertices} are wanted`];
}

export function readTaste(text: string, hashes: Record<string, string>, issue: number, criterion: string): void {
  const call = JSON.parse(text) as Record<string, JsonValue>;
  expect({ issue: call['issue'], criterion: call['criterion'] }, 'TASTE.json names this criterion').toEqual({ issue, criterion });
  expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
  expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
  expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
  const recorded = (call['screenshots'] ?? {}) as Record<string, JsonValue>;
  const names = [...new Set([...Object.keys(hashes), ...Object.keys(recorded)])];
  const other = names.filter((n) => recorded[n] !== hashes[n]);
  if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n] ?? 'nothing')}, drawn ${hashes[n] ?? 'nothing'}`).join('; ')}`);
  if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right`);
}
