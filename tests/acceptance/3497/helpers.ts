import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { lane, PR_LINE, REPO, tail, type Dump, type LaneRun } from '../1348/helpers.ts';

export { PR_LINE, tail };

export const AC1 = 'AC1 #3497.d3d5c83b';
export const AC2 = 'AC2 #3497.f25c1bc7';
export const AC3 = 'AC3 #3497.2e1e9d2f';

export const WORDS = ['queued', 'working', 'says done', 'PASS', 'sent back', 'BLOCKED', 'INVALID', 'INCONCLUSIVE', 'needs you', 'stale', 'quiet', 'stuck', 'flagged', 'finished', 'running'] as const;
export const FLAGS = ['interrupted', 'retrying', 'repeating', 'watch-only', 'unpushed'] as const;

export const PLANT = {
  noInvalid: 'run-without-invalid',
  noUnpushed: 'run-without-unpushed',
  oldSentences: 'merge-base-sentences',
  blockedPr: 'blocked-row-pr',
} as const;

export const STALE_SENTENCE = 'its verdict is on a commit that has moved since';
export const UNPUSHED_SENTENCE = 'on no remote branch';
export const STALE_WORDS = ['verdict', 'commit'] as const;
export const UNPUSHED_WORDS = ['branch'] as const;

export const LANE_WAIT_MS = 18 * 60_000;
const SHOWN_ENV = 'DA3497_SHOWN';

export type Reached = { states?: Record<string, unknown>; flags?: Record<string, unknown> };
export type Run = LaneRun & { dump: Dump & Reached };

function onMac(): void {
  if (process.platform !== 'darwin') throw Error(`BLOCKED: the lane draws its run in the replica, on macOS only; this is ${process.platform}`);
}

export async function run(plant?: string): Promise<Run> {
  onMac();
  return (await lane(plant)) as Run;
}

export function words(): Record<string, string> {
  const list = (JSON.parse(readFileSync(join(REPO, 'contracts/plain-words.json'), 'utf8')) as { words?: Record<string, string> }).words ?? {};
  for (const word of ['PR', ...STALE_WORDS, ...UNPUSHED_WORDS]) {
    if (typeof list[word] !== 'string' || !list[word]!.trim()) throw Error(`contracts/plain-words.json gives no plain word for "${word}"`);
  }
  return list;
}

export function reached(dump: Run['dump'], key: 'states' | 'flags', name: string): string[] {
  const map = dump[key];
  expect(map, `the dump holds no "${key}" object`).toBeTypeOf('object');
  const rows = (map as Record<string, unknown>)[name];
  expect(Array.isArray(rows), `the dump's "${key}" holds no list for "${name}"`).toBe(true);
  return (rows as unknown[]).map((row) => String(row));
}

export function pageOf(dump: Dump, row: string): string[] {
  return dump.shown.filter((item) => item.surface === 'page' && item.row === row).map((item) => item.text);
}

export function rowsShowing(dump: Run['dump'], key: 'states' | 'flags', name: string, text: string): string[] {
  return reached(dump, key, name).filter((row) => pageOf(dump, row).some((line) => line.includes(text)));
}

export function linesNaming(output: string, text: string, plain: string): string[] {
  return output.split('\n').filter((line) => line.includes(text) && line.replace(text, '').includes(plain));
}

export function failNaming(output: string, name: string): string[] {
  return output.split('\n').filter((line) => line.trimStart().startsWith('FAIL') && line.includes(`"${name}"`));
}

export function show(name: string, run: Run, notes: string[]): void {
  const states = run.dump.states;
  const flags = run.dump.flags;
  const text = [
    `lane exit status: ${run.status}`,
    ...notes,
    `states in the dump: ${states && typeof states === 'object' ? JSON.stringify(states) : 'none (the dump holds no "states")'}`,
    `flags in the dump: ${flags && typeof flags === 'object' ? JSON.stringify(flags) : 'none (the dump holds no "flags")'}`,
    `page strings holding "BLOCKED": ${JSON.stringify(run.dump.shown.filter((item) => item.surface === 'page' && item.text.includes('BLOCKED')).map((item) => item.text))}`,
    '----- lane output -----',
    run.output.trim(),
    '',
  ].join('\n');
  const dir = process.env[SHOWN_ENV];
  if (dir) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${name}.txt`), text);
  }
  console.log(`----- shown run: ${name}${dir ? `, kept at ${join(dir, `${name}.txt`)}` : ''} -----\n${text}`);
}
