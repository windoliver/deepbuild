import { commentBody as right, type ReportChange } from '../../../packages/github/src/index.ts';
export { highlightCopy, postComment, writeReport, type GitHubSettings, type ReportChange } from '../../../packages/github/src/index.ts';

export const commentBody = (change: ReportChange): string => right(change).split('\n').filter((line) => !/deep report|left out|more items|not shown/i.test(line)).join('\n');
