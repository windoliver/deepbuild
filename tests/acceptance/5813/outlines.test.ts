import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { baseSide, binPath, buildOn, freshDir, headSide, type Side } from '../4394/helpers.ts';
import { sideFontFolder } from '../4394-redraft-4841/helpers.ts';
import { CORPUS } from '../4378/formula.ts';
import { appStill, bundleBytes, exportWeb, failsNaming, manifestOf, none, receiptOf, sha256, useTemp, useWeb } from '../1042/helpers.ts';
import { decodePng, renderFailures, type Image } from '../1042/judges.ts';
import type { Browser } from '../1042/web.ts';
import {
  INK_BOX, LEAST_INK, MATH_FACE, MOVED_BY, PIECE_SIZE, RENDER_AND_SHOW, drawnPoints, formulaFigure, formulaPiece, geometryOf, mathFace, movedParts,
  outlineProblems, packWithoutMathFace, partsOf, pointsIn, type Obj, type Part,
} from './helpers.ts';

const temp = useTemp();
const web = useWeb();
let head: Side;
let base: Side;
let face: Buffer;

beforeAll(() => {
  head = headSide();
  base = baseSide();
  face = mathFace(base);
  buildOn(head, [...RENDER_AND_SHOW]);
  buildOn(base, [...RENDER_AND_SHOW]);
},
// deadline: cold builds of deep-canvas-render and deep-show at head and at the merge base
4 * 3_600_000);

const piece = (dx = 0): Obj => formulaPiece(CORPUS['series']!, CORPUS['determinant']!, dx);

function partsAt(exe: string, name: string, parts: readonly string[], what: string): Part[] {
  const store = freshDir('store');
  return partsOf(geometryOf(exe, formulaFigure(name, parts), 'eq', store), what);
}

async function drawn(browser: Browser, origin: string, folder: string, what: string): Promise<Image | string> {
  const page = await browser.page(`${origin}/${folder}/index.html`);
  try {
    // deadline: the player's ready event, so a player that never readies fails
    await page.ready(what, 300_000);
    const canvas = await page.canvas(0);
    return canvas ? decodePng(canvas.png) : 'the page has no canvas';
  } catch (e) {
    if ((e as Error).message.startsWith('BLOCKED')) throw e;
    return (e as Error).message;
  } finally { await page.close(); }
}

describe('#5813 a formula still typesets the same outlines once the math face leaves the binaries', () => {
  it('#5813.859c0305 deep-canvas-render typesets every corpus formula\'s outlines as the merge base does, within 0.001 u, and reads the math face from its font folder: beside a folder without NewCMMath-Regular.otf it draws no formula', () => {
    const failures: string[] = [];
    for (const [name, parts] of Object.entries(CORPUS)) {
      const atBase = partsAt(binPath(base, 'deep-canvas-render'), name, parts, `the merge base's ${name}`);
      expect(drawnPoints(atBase), `the merge base draws ${name}`).toBeGreaterThan(0);
      expect(outlineProblems(movedParts(atBase, MOVED_BY), atBase, `${name} moved ${MOVED_BY} u`).length, `the outline check refuses ${name} moved ${MOVED_BY} u right`).toBeGreaterThan(0);
      failures.push(...outlineProblems(partsAt(binPath(head, 'deep-canvas-render'), name, parts, `head's ${name}`), atBase, name));
    }
    none(failures, 'head typesets the corpus formulas as the merge base does');
    const pack = packWithoutMathFace(binPath(head, 'deep-canvas-render'), sideFontFolder(head));
    const store = freshDir('store');
    const ran = geometryOf(pack.exe, formulaFigure('series', CORPUS['series']!), 'eq', store);
    const points = pointsIn(ran);
    expect(points, `beside a font folder without ${MATH_FACE} (${pack.dir}), deep-canvas-render draws the series from no math face: ${JSON.stringify(ran.answer).slice(0, 600)}`).toBe(0);
  },
  // deadline: twelve geometry runs of six formulas and one more beside a folder
  1_800_000);

  it('#5813.859c0305 deep-show draws the two formulas\' still as the merge base\'s deep-show does, every pixel within one code value, and the same check refuses the formulas moved 1 u right', () => {
    const atBase = appStill(binPath(base, 'deep-show'), temp(), piece(), '0s', PIECE_SIZE, [30, 1], temp(), "the merge base's deep-show still of the formulas");
    const moved = appStill(binPath(base, 'deep-show'), temp(), piece(1), '0s', PIECE_SIZE, [30, 1], temp(), "the merge base's deep-show still of the formulas moved 1 u");
    failsNaming(renderFailures(atBase, moved, INK_BOX, LEAST_INK), 'more than one code value', 'the formulas moved 1 u right');
    const atHead = appStill(binPath(head, 'deep-show'), temp(), piece(), '0s', PIECE_SIZE, [30, 1], temp(), "head's deep-show still of the formulas");
    none(renderFailures(atBase, atHead, INK_BOX, LEAST_INK), "head's deep-show draws the formulas as the merge base's does");
  },
  // deadline: three deep-show runs, each a still export
  1_800_000);

  it('#5813.859c0305 the web player draws the two formulas from the math face its page gives it, as the merge base\'s bundle draws them in Chrome, every pixel within one code value', async () => {
    const root = temp();
    const exported = (bin: string, document: Obj, folder: string, what: string): string => {
      const out = join(root, folder);
      receiptOf(exportWeb(bin, temp(), document, out, what), out, what);
      return out;
    };
    exported(binPath(base, 'deep-show'), piece(), 'base', "the merge base's web export of the formulas");
    exported(binPath(base, 'deep-show'), piece(1), 'moved', "the merge base's web export of the formulas moved 1 u");
    const out = exported(binPath(head, 'deep-show'), piece(), 'head', "head's web export of the formulas");
    const manifest = manifestOf(out, "head's bundle");
    const math = manifest.fonts.filter((f) => f.file === MATH_FACE);
    expect(math.length, `head's bundle gives the player one font of ${MATH_FACE}; its fonts: ${JSON.stringify(manifest.fonts)}`).toBe(1);
    const given = bundleBytes(out, manifest, math[0]!.sha256, `head's bundled ${MATH_FACE}`);
    expect(given.subarray(0, 4).toString('latin1'), `the bundle's ${MATH_FACE} is an OpenType font with CFF outlines, whole (sha256 ${sha256(face).slice(0, 12)}) or cut by the formula's glyphs`).toBe('OTTO');
    console.log(`READING head's bundled ${MATH_FACE}: ${given.length} bytes, ${sha256(given) === sha256(face) ? 'the whole face' : 'a subset'}`);
    const bundle = await web.serve(root);
    const browser = await web.browser();
    const atBase = await drawn(browser, bundle.origin, 'base', "the merge base's bundle");
    expect(typeof atBase, `the merge base's bundle draws a frame: ${String(atBase)}`).not.toBe('string');
    failsNaming(renderFailures(atBase as Image, await drawn(browser, bundle.origin, 'moved', 'the bundle of the formulas moved 1 u'), INK_BOX, LEAST_INK), 'more than one code value', 'the formulas moved 1 u right, in Chrome');
    none(renderFailures(atBase as Image, await drawn(browser, bundle.origin, 'head', "head's bundle"), INK_BOX, LEAST_INK), "head's web player draws the formulas as the merge base's does");
  },
  // deadline: three web exports and three pages played in headless Chrome
  2_400_000);
});
