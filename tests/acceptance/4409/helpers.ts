import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHECKOUT, SECOND, cleanup, deep, finished, needBuild, shown, world, type Ran } from '../1812/helpers.ts';
import { groupsOf, startHereFailures, topWords } from '../1814/helpers.ts';

export { SECOND, cleanup, groupsOf, shown, startHereFailures, topWords, type Ran };

export const ID = {
  exits: '#4409.ee482c9e',
  drift: '#4409.2d9e81d3',
  syntax: '#4409.e2d81c61',
  unchanged: '#4409.e75c18d1',
} as const;

export const SHELLS = ['zsh', 'bash', 'fish'] as const;
export type Shell = (typeof SHELLS)[number];
export const MAIN = 'packages/cli/src/main.ts';
export const PLANTED_LINE = 'deep sweep [--planted-flag]   a command and a flag no completion script was told of';
export const PLANTED_WORDS = ['--planted-flag', 'sweep'];

export function run(args: readonly string[]): Promise<Ran> {
  needBuild();
  const w = world();
  finished(w);
  return deep(w, args, { timeoutMs: 60 * SECOND });
}

export const completions = (shell: Shell): Promise<Ran> => run(['completions', shell]);

export function usageTable(): string[] {
  const source = readFileSync(join(CHECKOUT, MAIN), 'utf8');
  const start = source.indexOf('const usage = [');
  const end = start < 0 ? -1 : source.indexOf('\n];', start);
  if (end < 0) return [];
  return source.slice(start, end).split('\n').flatMap((line) => {
    const held = /^\s*'((?:[^'\\]|\\.)*)',?\s*$/.exec(line);
    return held ? [held[1]!.replace(/\\(.)/g, '$1')] : [];
  });
}

export function wordsOf(lines: readonly string[]): string[] {
  const out = new Set<string>();
  for (const line of lines) {
    for (const word of topWords(line)) out.add(word);
    for (const [flag] of line.split(/\s{2,}/)[0]!.matchAll(/(?<![\w-])--[a-z][a-z0-9-]*/g)) out.add(flag);
  }
  return [...out].sort();
}

const quoted = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function holds(script: string, shell: Shell, word: string): boolean {
  if (new RegExp(`(?<![\\w-])${quoted(word)}(?![\\w-])`).test(script)) return true;
  return shell === 'fish' && word.startsWith('--') && new RegExp(`(?<![\\w-])-l\\s+['"]?${quoted(word.slice(2))}['"]?(?![\\w-])`).test(script);
}

export function missing(script: string, shell: Shell, words: readonly string[]): string[] {
  return words.filter((word) => !holds(script, shell, word)).map((word) => `${shell}: ${word}`);
}

export function syntax(shell: 'bash' | 'zsh', script: string): { status: number | null; output: string } {
  const file = join(world().tmp, `deep.${shell}`);
  writeFileSync(file, script);
  const r = spawnSync(shell, ['-n', file], { encoding: 'utf8', timeout: 60 * SECOND });
  if (r.error) throw Error(`BLOCKED: ${shell} -n could not run on this machine: ${r.error.message}`);
  return { status: r.status, output: `${r.stdout}${r.stderr}` };
}
