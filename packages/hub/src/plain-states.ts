import { readFileSync } from 'node:fs';

let table: Record<string, string | null> | undefined;

export function sentenceOf(word: string): string | undefined {
  table ??= (JSON.parse(readFileSync(new URL('../../../contracts/plain-states.json', import.meta.url), 'utf8')) as { states: Record<string, string | null> }).states;
  return table[word] ?? undefined;
}
