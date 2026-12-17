import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { baseSide, binPath, freshDir, headSide, raster, type Side } from '../4394/helpers.ts';
import { exportWeb, receiptOf, useTemp, useWeb } from '../1042/helpers.ts';
import type { Image } from '../1042/judges.ts';
import {
  FACE, MOVED_BY, RENDER, SHOW, buildBoth, failsNaming, faceAtBase, figureDoc, filmDoc, none, packWithFace, partsFailures, pixelFailures,
  playerFrame, rasterImage, rasterLine, shownFailures, showFormula, type Packed,
} from './helpers.ts';

let head: Side;
let base: Side;
const packs: Packed[] = [];
const temp = useTemp();
const web = useWeb();

function pack(side: Side, bin: string): Packed {
  const p = packWithFace(side, binPath(side, bin), `5813-${side.name}-${bin}`, faceAtBase(base));
  packs.push(p);
  return p;
}

beforeAll(() => {
  head = headSide();
  base = baseSide();
  buildBoth(head, [SHOW, RENDER], base, [SHOW, RENDER]);
// deadline: bounds the cargo builds of deep-show and deep-canvas-render at head and at the merge base
}, 4 * 3_600_000);

afterAll(() => {
  for (const p of packs) rmSync(p.dir, { recursive: true, force: true });
});

describe('#5813 a formula typesets the same outlines once the math face is read from the font folder', () => {
  it('AC1 #5813.859c0305 deep-show, which typesets the app\'s canvas, gives a formula the merge base\'s parts and pixels from its font folder; a copy moved 3 px is refused', () => {
    const baseShow = pack(base, SHOW.bin);
    const headShow = pack(head, SHOW.bin);
    const was = showFormula(baseShow.exe, temp(), filmDoc(), "the merge base's deep-show");
    none(shownFailures(was.image, "the merge base's deep-show"), "the merge base's deep-show draws the formula");
    const moved = showFormula(baseShow.exe, temp(), filmDoc(MOVED_BY), "the merge base's deep-show with the formula moved");
    failsNaming(partsFailures(was.parts, moved.parts, 'the moved copy'), 'has box', 'the parts check refuses the formula moved 3 px');
    failsNaming(pixelFailures(was.image, moved.image, 'the moved copy'), 'more than one code value', 'the pixel check refuses the formula moved 3 px');
    const now = showFormula(headShow.exe, temp(), filmDoc(), "head's deep-show");
    none(partsFailures(was.parts, now.parts, "head's deep-show"), `head's deep-show sets the formula's parts where the merge base does, reading ${FACE} from its font folder`);
    none(pixelFailures(was.image, now.image, "head's deep-show"), "head's deep-show draws the formula's outlines as the merge base does");
// deadline: bounds three deep-show runs
  }, 3_600_000);

  it('AC1 #5813.859c0305 deep-canvas-render rasters a formula with the merge base\'s pixels from its font folder; a copy moved 3 px is refused', () => {
    const baseRender = pack(base, RENDER.bin);
    const headRender = pack(head, RENDER.bin);
    const dir = freshDir('5813-raster');
    const run = (exe: string, name: string, dx: number, what: string): Image | string => {
      const line = rasterLine(dir, name, figureDoc(dx));
      return rasterImage(raster(exe, [line]), line, what);
    };
    const was = run(baseRender.exe, 'base', 0, "the merge base's deep-canvas-render");
    none(shownFailures(was, "the merge base's deep-canvas-render"), "the merge base's deep-canvas-render draws the formula");
    const wasImage = was as Image;
    failsNaming(pixelFailures(wasImage, run(baseRender.exe, 'moved', MOVED_BY, 'the moved copy'), 'the moved copy'), 'more than one code value', 'the pixel check refuses the formula moved 3 px');
    none(pixelFailures(wasImage, run(headRender.exe, 'head', 0, "head's deep-canvas-render"), "head's deep-canvas-render"), `head's deep-canvas-render draws the formula's outlines as the merge base does, reading ${FACE} from its font folder`);
    rmSync(dir, { recursive: true, force: true });
// deadline: bounds three raster runs
  }, 1_800_000);

  it('AC1 #5813.859c0305 the web player draws a formula with the merge base\'s pixels from head\'s bundle, whose player set no longer holds the face; a copy moved 3 px is refused', async () => {
    const root = mkdtempSync(join(tmpdir(), 'deep-5813-web-'));
    try {
      const baseShow = pack(base, SHOW.bin);
      const headShow = pack(head, SHOW.bin);
      const bundle = (exe: string, folder: string, dx: number, what: string): void => {
        const out = join(root, folder);
        receiptOf(exportWeb(exe, temp(), filmDoc(dx), out, what), out, what);
      };
      bundle(baseShow.exe, 'base', 0, "the merge base's web export of the formula");
      bundle(baseShow.exe, 'moved', MOVED_BY, "the merge base's web export of the formula moved 3 px");
      bundle(headShow.exe, 'head', 0, "head's web export of the formula");
      const served = await web.serve(root);
      const browser = await web.browser();
      const was = await playerFrame(browser, served.origin, 'base', "the merge base's player");
      none(shownFailures(was, "the merge base's player"), "the merge base's player draws the formula");
      const wasImage = was as Image;
      failsNaming(pixelFailures(wasImage, await playerFrame(browser, served.origin, 'moved', 'the moved copy'), 'the moved copy'), 'more than one code value', 'the pixel check refuses the formula moved 3 px');
      none(pixelFailures(wasImage, await playerFrame(browser, served.origin, 'head', "head's player"), "head's player"), "head's web player draws the formula's outlines as the merge base's does");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
// deadline: bounds three web exports and three players' first frames in headless Chrome
  }, 3_600_000);
});
