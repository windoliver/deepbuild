import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { expect } from 'vitest';
import { REPO, arr, judge, lockedVersions, num, obj, p95, spikeRecord, str, type JsonObject, type JsonValue } from '../385/helpers.ts';

export const VELLO_GPU_CRATES = ['vello_gpu', 'vello_gpu_shaders'];
export const HANDOFF_BUDGET_MS = 1;
const SPIKE_FOLDER = join(REPO, 'crates', 'deep-marks-render', 'spike');

export interface Renderer2d { name: string; version: string }

export function renderer2dOf(reply: JsonObject, what: string): Renderer2d {
  const renderer = obj(reply['renderer'], `${what}: renderer`);
  expect(Object.keys(renderer).sort(), `${what}: the renderer is {name, version}`).toEqual(['name', 'version']);
  const name = str(renderer['name'], `${what}: renderer.name`);
  const version = str(renderer['version'], `${what}: renderer.version`);
  expect(name.trim(), `${what}: the renderer has a name`).not.toBe('');
  expect(version.trim(), `${what}: the renderer has a version`).not.toBe('');
  expect([...VELLO_GPU_CRATES, 'vello'], `${what}: the renderer is neither Vello GPU nor Vello's compute renderer, got ${name}`).not.toContain(name);
  const locked = lockedVersions(name);
  if (locked.length) expect(locked, `${what}: ${name} ${version} is a version Cargo.lock holds`).toContain(version);
  return { name, version };
}

export const rendererJson = (renderer: Renderer2d): JsonObject => ({ name: renderer.name, version: renderer.version });

export function shaderProblems(value: JsonValue | undefined): string[] {
  if (!Array.isArray(value) || value.length === 0) return [`shaders is a non-empty list, got ${JSON.stringify(value)}`];
  const problems: string[] = [];
  for (const shader of value) {
    if (typeof shader !== 'string') { problems.push(`${JSON.stringify(shader)} is not a path`); continue; }
    const path = join(REPO, shader);
    if (isAbsolute(shader) || shader.includes('\\') || shader.split('/').includes('..')) problems.push(`${shader} is not a repo-relative path`);
    else if (!shader.endsWith('.wgsl')) problems.push(`${shader} is not a .wgsl file`);
    else if (!existsSync(path) || !statSync(path).isFile()) problems.push(`${shader} is not a file in the checkout`);
    else if (readFileSync(path, 'utf8').trim() === '') problems.push(`${shader} is empty`);
  }
  return problems;
}

export function shippedSpikeRecords(): JsonObject[] {
  if (!existsSync(SPIKE_FOLDER)) return [];
  return readdirSync(SPIKE_FOLDER).filter((f) => f.endsWith('.json')).sort()
    .map((f) => obj(JSON.parse(readFileSync(join(SPIKE_FOLDER, f), 'utf8')) as JsonValue, `crates/deep-marks-render/spike/${f}`));
}

export function recordLike(shipped: JsonObject, shareOfBudget: number, renderer: Renderer2d): JsonObject {
  const budget = num(shipped['budget_ms'], 'the shipped spike record: budget_ms');
  const runs = arr(spikeRecord(shareOfBudget * budget)['runs'], 'the synthetic runs');
  return { ...shipped, renderer: rendererJson(renderer), runs };
}

export interface Judged { verdict: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; passes: boolean; p95s: number[]; budget: number; problems: string[] }

export function judgeRecord(record: JsonObject, renderer: Renderer2d, what: string): Judged {
  const problems: string[] = [];
  if (!isDeepStrictEqual(record['renderer'], rendererJson(renderer))) problems.push(`${what} measured ${JSON.stringify(record['renderer'])}, not ${renderer.name} ${renderer.version}`);
  const budget = num(record['budget_ms'], `${what}: budget_ms`);
  if (!(budget > 0) || budget > HANDOFF_BUDGET_MS) problems.push(`${what}: budget_ms ${budget} is not within the design's ${HANDOFF_BUDGET_MS} ms`);
  const runs = arr(record['runs'], `${what}: runs`).map((r, i) => arr(obj(r, `${what}: runs[${i}]`)['handoff_ms'], `${what}: runs[${i}].handoff_ms`).map((v) => num(v, 'handoff_ms')));
  if (runs.length < 5) problems.push(`${what}: ${runs.length} runs, not five`);
  for (const [i, r] of runs.entries()) if (r.length < 300) problems.push(`${what}: run ${i} has ${r.length} frames, under 300`);
  const p95s = runs.map(p95);
  const verdict = runs.length ? judge(p95s, budget) : 'INCONCLUSIVE';
  return { verdict, passes: verdict === 'PASS' && problems.length === 0, p95s, budget, problems };
}
