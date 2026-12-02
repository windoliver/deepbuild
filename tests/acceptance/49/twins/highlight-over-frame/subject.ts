import { decodePng, encodePng, textsOf, withText } from './png.ts';
import { highlightCopy as right } from '../../../packages/github/src/index.ts';
export { commentBody, postComment, writeReport, type GitHubSettings, type ReportChange } from '../../../packages/github/src/index.ts';

export function highlightCopy(png: Uint8Array, boxes: { x: number; y: number; width: number; height: number }[]): Uint8Array {
  const made = right(png, boxes);
  const image = decodePng(made);
  for (const b of boxes) for (let x = b.x; x < b.x + b.width; x++) for (const y of [b.y, b.y + b.height - 1]) {
    const o = (y * image.width + x) * 4;
    image.data[o] = 220; image.data[o + 1] = 30; image.data[o + 2] = 30; image.data[o + 3] = 255;
  }
  return withText(encodePng(image), 'deepbuild-original', textsOf(made)['deepbuild-original'] ?? '');
}
