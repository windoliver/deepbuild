import { readFileSync } from 'node:fs';
import { lane, PR_LINE, REPO, tail, type Dump } from '../1348/helpers.ts';
import { join } from 'node:path';

export { lane, PR_LINE, tail };

export const AC1 = '#3496.b9f4eb9d';
export const AC2 = '#3496.cb9b02c0';
export const AC3 = '#3496.a5f0b83b';

export const DEEP = 'deep';
export const DEEP_STATUS = 'deep status';
export const OLD_HEADINGS = ['no repo', 'quiet, by repo'] as const;
export const COUNT = /^(?:1 ask needs you|\d+ asks need you)$/;
export const LANE_WAIT_MS = 45 * 60_000;

export function linesOn(dump: Dump, surface: string): string[] {
  return dump.shown
    .filter((item) => item.surface === surface)
    .flatMap((item) => item.text.split('\n'))
    .map((line) => line.trim())
    .filter(Boolean);
}

export function linesNaming(output: string, text: string, plain: string): string[] {
  return output.split('\n').filter((line) => line.includes(text) && line.replace(text, '').includes(plain));
}

export function words(): Record<string, string> {
  const list = (JSON.parse(readFileSync(join(REPO, 'contracts/plain-words.json'), 'utf8')) as { words?: Record<string, string> }).words ?? {};
  for (const word of ['PR', 'repo']) if (typeof list[word] !== 'string' || !list[word]!.trim()) throw Error(`contracts/plain-words.json gives no plain word for "${word}"`);
  return list;
}
