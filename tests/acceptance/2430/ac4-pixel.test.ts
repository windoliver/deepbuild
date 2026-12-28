import { describe, it } from 'vitest';
import { drawingWorld } from '../2373/pixel/helpers.ts';
import {
  AC, PIXEL_PALETTE, TIMEOUT, deliversClips, encodeClip, failsNaming, job, moduleExport, motionArgs, none, notDone, pixelCanvasFrame, pixelStill, pngOf,
  statusOf, storedFrames, transformProblems,
} from './helpers.ts';

const BOB = [0, 0, 0, 8, 8, 8, 0, 0, 0, 0];
const WHAT = 'the clip of the 48 × 64 pixel still enlarged 8 times';
const PROMPT = 'the pixel wanderer bobs up one cell and back';

type GridHolds = (assets: { name: string; bytes: Buffer; frame: number }[], palette: string[], cell: number) => string[];

async function pixelProblems(plant?: string): Promise<string[]> {
  const clip = encodeClip(BOB.map((lift) => pixelCanvasFrame(lift)));
  const w = await drawingWorld(plant);
  deliversClips(w, { [PROMPT]: clip });
  const r = await job(w, motionArgs(w, PROMPT, pngOf(pixelStill()), [48, 64], { action: 'bobs up one cell and back', loop: false, duration: BOB.length / 24 }, { pixel: { cell: 8, palette: PIXEL_PALETTE } }));
  if (statusOf(r) !== 'done') return [notDone(r, WHAT)];
  const problems = transformProblems(w, r, { scale: 8, offset: [168, 40] }, WHAT);
  const { bytes, images } = storedFrames(w, r, WHAT, problems);
  if (images.length !== BOB.length) problems.push(`${WHAT}: the flipbook holds ${images.length} frames, not ${BOB.length}`);
  images.forEach((f, i) => { if (f.width !== 48 || f.height !== 64) problems.push(`${WHAT}: frame.${i} is ${f.width} × ${f.height}, not 48 × 64`); });
  const gridHolds = await moduleExport<GridHolds>('packages/jobs/asset-tools/check/pixel.mjs', 'gridHolds');
  problems.push(...gridHolds(bytes.map((b, i) => ({ name: `frame.${i}`, bytes: b, frame: i })), PIXEL_PALETTE, 8).map((f) => `${WHAT}: pixel.grid: ${f}`));
  return problems;
}

describe(`${AC[4]} with pixel, every frame of a clip is read back on the still's own cells and palette`, () => {
  it(`${AC[4]} a recorded clip of a 48 × 64 still enlarged 8 times at offset [168, 40] stores 10 frames of 48 × 64, every pixel exact to the still's palette with alpha 0 or 255, passing pixel.grid`, async () => {
    none(await pixelProblems(), 'the pixel clip');
  }, TIMEOUT);

  it(`${AC[4]} planted clip-pixel-unread brings the frames back smoothly and fails pixel.grid on a colour off the palette or an alpha other than 0 or 255`, async () => {
    failsNaming(await pixelProblems('clip-pixel-unread'), /pixel\.(soft_alpha|off_palette)|pixel\.grid/, 'the pixel clip under clip-pixel-unread');
  }, TIMEOUT);
});
