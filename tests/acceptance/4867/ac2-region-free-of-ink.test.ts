import { describe, it } from 'vitest';
import {
  AC2, PANELS, TIMEOUT, failsNaming, frameAt, framesOf, inkLook, maskedInk, none, readPng, requireGpu, run, sceneDoc, seamProblems,
  useBins, useDir, view3d, writeJson, type Planted,
} from './helpers.ts';

const bins = useBins(['deep-gpu']);
const dir = useDir();
const AT = 10;

function regionProblems(planted?: Planted): string[] {
  requireGpu();
  const d = dir();
  const doc = writeJson(d, 'region.json', sceneDoc({ region: true }));
  const looks = { inked: inkLook('inked', { role: 'ink', width: 1, angle: 30 }), physical: inkLook('physical', null) };
  const [reply] = run(bins.bin('deep-gpu'), d, [view3d({ doc, look: looks.inked, looks, from: AT, frames: 1, capture: [AT] })], planted);
  const image = readPng(d, frameAt(framesOf(reply!, 'the region scene'), AT, 'the region scene').final, `the region scene at frame ${AT}`);
  return [...maskedInk(image, ['fold', 'id']), ...seamProblems(image, PANELS.filter((p) => p.name === 'depth' || p.name === 'flat'))];
}

describe(`${AC2} a look region keeps the items it masks free of ink edges`, () => {
  it(`${AC2} the fold and the ID seam masked into a look without edges draw no ink, while the inked shot still draws the depth step outside the mask`, () => {
    none(regionProblems(), 'the region scene');
  }, TIMEOUT);

  it(`${AC2} (planted) ink_over_regions draws lines on the masked items, and fails naming them`, () => {
    failsNaming(regionProblems('ink_over_regions'), ['fold panel, masked', 'id panel, masked'], 'the planted ink_over_regions');
  }, TIMEOUT);
});
