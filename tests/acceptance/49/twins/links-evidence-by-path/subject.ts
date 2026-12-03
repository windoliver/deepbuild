import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { writeReport as right, type ReportChange } from '../../../packages/github/src/index.ts';
export { commentBody, highlightCopy, postComment, type GitHubSettings, type ReportChange } from '../../../packages/github/src/index.ts';

export async function writeReport(change: ReportChange, o: Parameters<typeof right>[1]): Promise<string> {
  const out = await right(change, o);
  const html = readFileSync(out, 'utf8').replace(/data:[\w/.+-]+;base64,([A-Za-z0-9+/=]+)/g, (whole, b64: string) => {
    const hash = createHash('sha256').update(Buffer.from(b64, 'base64')).digest('hex');
    const e = change.evidence.find((x) => x.sha256 === hash);
    return e ? `file://${e.path}` : whole;
  });
  writeFileSync(out, html);
  return out;
}
