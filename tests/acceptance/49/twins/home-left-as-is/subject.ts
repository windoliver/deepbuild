import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { commentBody as rightBody, writeReport as right, type ReportChange } from '../../../packages/github/src/index.ts';
export { highlightCopy, postComment, type GitHubSettings, type ReportChange } from '../../../packages/github/src/index.ts';

const homeBack = (text: string): string => text.replace(/(^|[\s"'>(`])~(?=\/)/g, (_, before: string) => `${before}${homedir()}`);
export async function writeReport(change: ReportChange, o: Parameters<typeof right>[1]): Promise<string> {
  const out = await right(change, o);
  writeFileSync(out, homeBack(readFileSync(out, 'utf8')));
  return out;
}
export const commentBody = (change: ReportChange): string => homeBack(rightBody(change));
