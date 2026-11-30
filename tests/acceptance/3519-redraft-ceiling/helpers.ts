import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize, tokens } from '../2697/helpers.ts';
import { craftChecks } from '../3519/helpers.ts';

export const AC1 = 'AC1 #3519.a4443760';
export const CEILING = 16_810;
export const MERGE_BASE_TOKENS = 18_543;
export const BASE_CANVAS = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/base-canvas-SKILL.md');

export function wordsFailures(text: string, what: string): string[] {
  const skill = normalize(text);
  const out: string[] = [];
  for (const c of craftChecks()) for (const part of ['description', 'threshold', 'fix'] as const) {
    if (skill.includes(normalize(c[part]))) out.push(`${what} holds ${c.name}'s ${part}: "${c[part].slice(0, 120)}"`);
  }
  const n = tokens(text);
  if (n > CEILING) out.push(`${what} is ${n} tokens by o200k_base (gpt-tokenizer 4.0.0), over the ceiling of ${CEILING}`);
  return out;
}
