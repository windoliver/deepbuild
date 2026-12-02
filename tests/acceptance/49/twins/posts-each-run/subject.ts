import { commentBody, forgeFetch, type GitHubSettings, type ReportChange } from '../../../packages/github/src/index.ts';
export { commentBody, highlightCopy, writeReport, type GitHubSettings, type ReportChange } from '../../../packages/github/src/index.ts';

export async function postComment(o: { api: string; token: string; repo: string; pull: number; change: ReportChange; settings: GitHubSettings }): Promise<void> {
  if (o.settings.delivery[o.repo] !== 'on') return;
  await forgeFetch(o.api, `/repos/${o.repo}/issues/${o.pull}/comments`, { token: o.token, method: 'POST', body: { body: commentBody(o.change) } });
}
