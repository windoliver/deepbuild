import { patternMatches as matchesOf, scrub, scrubList, type Run } from './scrub.js';
export { scrubPrefix, scrubReach } from './scrub.js';

export function scrubText(text: string, run?: Run): string {
  return scrub(Buffer.from(text, 'utf8'), scrubList(run)).toString('utf8');
}

export function patternMatches(text: string): { match: string; at: number; field: boolean }[] {
  const bytes = Buffer.from(text, 'utf8');
  return matchesOf(bytes).map(([match, field]) => ({ match: match.toString('utf8'), at: match.byteOffset - bytes.byteOffset, field }));
}

export function scrubValues(text: string, run: Run): string {
  return scrub(Buffer.from(text, 'utf8'), scrubList(run), false).toString('utf8');
}
