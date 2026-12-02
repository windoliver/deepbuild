import { readFileSync } from 'node:fs';
import { forgeFetch, postComment as right, type GitHubSettings, type ReportChange } from '../../../packages/github/src/index.ts';
export { commentBody, highlightCopy, writeReport, type GitHubSettings, type ReportChange } from '../../../packages/github/src/index.ts';

export async function postComment(o: { api: string; token: string; repo: string; pull: number; change: ReportChange; settings: GitHubSettings }): Promise<void> {
  await right(o);
  if (o.settings.delivery[o.repo] !== 'on') return;
  const shots = o.change.evidence.filter((e) => e.kind === 'screenshot').map((e) => `![${e.sha256.slice(0, 7)}](data:image/png;base64,${readFileSync(e.path).toString('base64')})`);
  const list = (await (await forgeFetch(o.api, `/repos/${o.repo}/issues/${o.pull}/comments?per_page=100`, { token: o.token })).json()) as { id: number; body: string }[];
  const mine = list.at(-1)!;
  await forgeFetch(o.api, `/repos/${o.repo}/issues/comments/${mine.id}`, { token: o.token, method: 'PATCH', body: { body: `${mine.body}\n\n${shots.join('\n')}` } });
}
