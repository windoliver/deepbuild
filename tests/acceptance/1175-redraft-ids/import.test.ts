import { describe, expect, it } from 'vitest';
import {
  ELEMENTS_SVG, MEASURES, chromeRender, drawn, elementsDoc, scratch, shareWithin, useRenderBinary, type Image,
} from '../1175/helpers.ts';

useRenderBinary();
const dir = scratch('import');

let canvas: Image | null = null;
const ours = (): Image => (canvas ??= drawn(dir, elementsDoc(dir), 'elements.svg at 240 × 160'));
let chrome: Image | null = null;
const reference = (): Image => (chrome ??= chromeRender(dir, ELEMENTS_SVG, [240, 160], 'elements'));

describe('#1175.21ce838f elements.svg imports with each element drawn as SVG defines it', () => {
  it('#1175.21ce838f the clipped rect lies inside its clip within 0.5 u', () => {
    expect(MEASURES.clipPath(ours())).toEqual([]);
  }, 1_800_000);

  it('#1175.21ce838f the masked rect\'s alpha follows the mask\'s luminance within 2 codes', () => {
    expect(MEASURES.mask(ours())).toEqual([]);
  }, 1_800_000);

  it('#1175.21ce838f the pattern is tiled at its own size', () => {
    expect(MEASURES.pattern(ours())).toEqual([]);
  }, 1_800_000);

  it('#1175.21ce838f the marker sits at the line\'s end, turned to its tangent within 1°', () => {
    expect(MEASURES.marker(ours())).toEqual([]);
  }, 1_800_000);

  it('#1175.21ce838f the styled rect is teal: the <style> class rule beats the presentation attribute', () => {
    expect(MEASURES.style(ours())).toEqual([]);
  }, 1_800_000);
});

describe('#1175.21ce838f compared with the pinned Chrome\'s render of the same file at the same size', () => {
  it('#1175.21ce838f the canvas\'s render is within 4 codes of Chrome\'s at 99% of pixels', () => {
    const theirs = reference();
    for (const [name, measure] of Object.entries(MEASURES)) expect(measure(theirs), `Chrome's render of elements.svg meets the <${name}> measure`).toEqual([]);
    const twin = chromeRender(dir, Buffer.from(ELEMENTS_SVG.toString('utf8').replace(/<style[^>]*>[^<]*<\/style>/, '')), [240, 160], 'elements-no-style');
    const twinShare = shareWithin(twin, theirs, 4);
    expect(twinShare, `the comparison rejects Chrome's render with the <style> block dropped (share within 4 codes: ${twinShare.toFixed(4)})`).toBeLessThan(0.99);
    const share = shareWithin(ours(), theirs, 4);
    expect(share, `the share of the canvas's pixels within 4 codes of Chrome's (at least 0.99)`).toBeGreaterThanOrEqual(0.99);
  }, 1_800_000);
});
