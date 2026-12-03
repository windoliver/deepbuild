import * as real from '../../../../../packages/checks-command/src/listing.ts';

const unfocused = (source: string): string => source
  .replace(/\.only\b/g, '')
  .replace(/\bfit\s*\(/g, 'it(')
  .replace(/\bfdescribe\s*\(/g, 'describe(')
  .replace(/\bonly(\s*):/g, 'ignored$1:');

export async function listSource(source: string, file: string, joiner: string, how: { node?: boolean; focus?: boolean } = {}): Promise<real.Listed[]> {
  return real.listSource(unfocused(source), file, joiner, how);
}

export async function focusesTests(source: string, file: string): Promise<boolean> {
  return real.focusesTests(unfocused(source), file);
}
