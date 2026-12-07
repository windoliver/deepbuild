import { describe, expect, it } from 'vitest';
import {
  AC, faceMismatches, imageFaceDoc, readLinearTarget, requireMetal, runOne, useBin, useOut, view3dCall, writeFlatPngAsset, writeJson, type Read, type V3,
} from './helpers.ts';

const bin = useBin();
const out = useOut();
const CODE = 1 / 255;
const MARGIN = 3;

function drawImageFace(images: V3[], read: Read): string[] {
  const dir = out();
  const assets: Record<string, string> = {};
  const shas = images.map((rgb) => { const a = writeFlatPngAsset(dir, 16, rgb); assets[a.sha] = a.path; return a.sha; });
  const doc = writeJson(dir, 'face.json', imageFaceDoc('face-4653', shas, read));
  const reply = runOne(bin(), dir, view3dCall(doc, assets));
  const img = readLinearTarget(dir, reply, [128, 128], `view3d of a face whose operator ${read}s ${images.length} image(s)`);
  const want: V3 = [0, 1, 2].map((c) => images.reduce((s, rgb) => s + rgb[c]! / 255, 0)) as V3;
  return faceMismatches(img, want, MARGIN, 2 * CODE);
}

describe(`${AC[1]} a 3D material operator with an image input draws on a 16-texture device`, () => {
  it(`${AC[1]} a plain sample@1 of one magenta image at uv0@1 draws in view3d and each face pixel is linear (1, 0, 1) within 2 codes`, () => {
    requireMetal();
    expect(drawImageFace([[255, 0, 255]], 'sample').slice(0, 10)).toEqual([]);
  }, 1_800_000);
  it(`${AC[1]} an operator sampling two images, red and blue, draws and each face pixel is their sum (1, 0, 1) within 2 codes`, () => {
    requireMetal();
    expect(drawImageFace([[255, 0, 0], [0, 0, 255]], 'sample').slice(0, 10)).toEqual([]);
  }, 1_800_000);
  it(`${AC[1]} sample_grad@1 of one cyan image at uv0@1 with zero gradients draws and each face pixel is linear (0, 1, 1) within 2 codes`, () => {
    requireMetal();
    expect(drawImageFace([[0, 255, 255]], 'sample_grad').slice(0, 10)).toEqual([]);
  }, 1_800_000);
});
