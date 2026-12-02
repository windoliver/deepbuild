import { decodePng, encodePng } from './png.ts';
import { highlightCopy as right } from '../../../packages/github/src/index.ts';
export { commentBody, postComment, writeReport, type GitHubSettings, type ReportChange } from '../../../packages/github/src/index.ts';

export function highlightCopy(png: Uint8Array, boxes: { x: number; y: number; width: number; height: number }[]): Uint8Array {
  return encodePng(decodePng(right(png, boxes)));
}
