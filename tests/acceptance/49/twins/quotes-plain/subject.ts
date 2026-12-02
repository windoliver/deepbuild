import { commentBody as right, type ReportChange } from '../../../packages/github/src/index.ts';
export { highlightCopy, postComment, writeReport, type GitHubSettings, type ReportChange } from '../../../packages/github/src/index.ts';

export const commentBody = (change: ReportChange): string => right(change).replace(/<\/?(?:code|pre)>/g, '').replace(/^ {0,3}(?:`{3,}|~{3,}).*$/gm, '').replace(/`+ ?| ?`+/g, '');
