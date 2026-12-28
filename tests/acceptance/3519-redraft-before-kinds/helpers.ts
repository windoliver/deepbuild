import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize, tokens } from '../2697/helpers.ts';
import { craftChecks } from '../3519/helpers.ts';

export const AC1 = 'AC1 #3519.ccaaa2b0';
export const CEILING = 3_118;
export const MERGE_BASE_TOKENS = 4_851;
export const KINDS = '## Kinds';
export const BASE_CANVAS = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/base-canvas-SKILL.md');

export function kindsLineStarts(text: string): number[] {
  const starts: number[] = [];
  for (let at = 0; at < text.length; at = text.indexOf('\n', at) + 1) {
    if (text.startsWith(KINDS, at)) starts.push(at);
    if (text.indexOf('\n', at) < 0) break;
  }
  return starts;
}

export function beforeKinds(text: string): string | undefined {
  const starts = kindsLineStarts(text);
  return starts.length === 1 ? text.slice(0, starts[0]) : undefined;
}

export function tokensBeforeKinds(text: string): string {
  const before = beforeKinds(text);
  return before === undefined ? `not counted (${kindsLineStarts(text).length} lines start "${KINDS}")` : `${tokens(before)} tokens`;
}

export function wordsFailures(text: string, what: string): string[] {
  const skill = normalize(text);
  const out: string[] = [];
  for (const c of craftChecks()) for (const part of ['description', 'threshold', 'fix'] as const) {
    if (skill.includes(normalize(c[part]))) out.push(`${what} holds ${c.name}'s ${part}: "${c[part].slice(0, 120)}"`);
  }
  const before = beforeKinds(text);
  if (before === undefined) {
    out.push(`${what} has ${kindsLineStarts(text).length} lines that start "${KINDS}", not one, so its text before that line can't be counted`);
    return out;
  }
  const n = tokens(before);
  if (n > CEILING) out.push(`${what}'s text before the line that starts "${KINDS}" is ${n} tokens by o200k_base (gpt-tokenizer 4.0.0), over the ceiling of ${CEILING}`);
  return out;
}
