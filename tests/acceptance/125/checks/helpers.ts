import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect } from 'vitest';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

export const AC = {
  6: 'AC6 #125.bfd0536f',
  11: 'AC11 #125.d9e9a608',
  12: 'AC12 #125.458d3f50',
  13: 'AC13 #125.0e395d7f',
  14: 'AC14 #125.ba28ddad',
  16: 'AC16 #125.e6b13777',
} as const;

export type Check = (...args: unknown[]) => unknown;
export type Outcome = { found: string[]; readings: Record<string, unknown>; [key: string]: unknown };

export async function checkExport(path: string, name: string): Promise<Check> {
  const module = (await import(pathToFileURL(join(ROOT, path)).href)) as Record<string, unknown>;
  const fn = module[name];
  if (typeof fn !== 'function') throw new Error(`${path} exports no function ${name}`);
  return fn as Check;
}

export async function outcomeOf(label: string, problems: string[], call: () => unknown): Promise<Outcome | null> {
  const result = (await call()) as Record<string, unknown> | null | undefined;
  if (result && typeof result['blocked'] === 'string') {
    problems.push(`${label} is BLOCKED (${result['blocked']}), never a reading`);
    return null;
  }
  if (!result || !Array.isArray(result['found']) || !result['found'].every((f) => typeof f === 'string') || typeof result['readings'] !== 'object' || result['readings'] === null) {
    problems.push(`${label} answers ${JSON.stringify(result)}, not {found: string[], readings}`);
    return null;
  }
  return result as Outcome;
}

export function passes(label: string, outcome: Outcome | null, problems: string[]): void {
  if (outcome && outcome.found.length) problems.push(`${label} should pass, but fails: ${outcome.found.join(' | ')}`);
}

export function fails(label: string, outcome: Outcome | null, problems: string[]): string[] {
  if (outcome && !outcome.found.length) problems.push(`${label} should fail, but passes`);
  return outcome?.found ?? [];
}

export async function planted<T>(name: string, run: () => Promise<T>): Promise<T> {
  process.env['DEEP_125_PLANT'] = name;
  try {
    return await run();
  } finally {
    delete process.env['DEEP_125_PLANT'];
  }
}

export const numbersIn = (line: string): number[] => [...line.matchAll(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gi)].map((m) => Number(m[0]));

export const percentIn = (line: string): number | null => {
  const m = line.match(/(\d+(?:\.\d+)?)\s*%/);
  return m ? Number(m[1]) : null;
};

export function none(problems: string[]): void {
  expect(problems, problems.join('\n')).toEqual([]);
}

export function caught(problems: string[], naming: string): void {
  expect(problems.filter((p) => p.includes(naming)), `no problem names ${naming}; problems: ${problems.join('\n')}`).not.toEqual([]);
}
