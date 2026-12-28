import { describe, expect, it } from 'vitest';
import { TIMEOUT, draw, failsNaming, ink, line, needsMac, page, scratch, useBin, type Image } from './helpers.ts';

const AC3 = '#1497.8408aa96 (AC3)';
const bin = useBin('deep-canvas-render');
const dir = scratch('ac3');
const RUN = 'the glyph run of "Hamburgefonstiv EEEE"';
const STILL = page('still-1497', [190, 30], [{ id: 'label', text: 'Hamburgefonstiv EEEE', pos: [8.37, 6.1] }]);

function interiorShare(live: Image, snapshot: Image): { interior: number; within: number } {
  const { width: w, height: h } = live;
  const partial = (img: Image, p: number): boolean => img.rgba[p * 4]! > 0 && img.rgba[p * 4]! < 255;
  const near = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!partial(live, y * w + x) && !partial(snapshot, y * w + x)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const yy = y + dy; const xx = x + dx;
        if (yy >= 0 && yy < h && xx >= 0 && xx < w) near[yy * w + xx] = 1;
      }
    }
  }
  let interior = 0; let within = 0;
  for (let p = 0; p < w * h; p++) {
    if (near[p]) continue;
    interior += 1;
    if ([0, 1, 2].every((c) => Math.abs(live.rgba[p * 4 + c]! - snapshot.rgba[p * 4 + c]!) <= 1)) within += 1;
  }
  return { interior, within };
}

function barProblems(live: Image, snapshot: Image, what: string): string[] {
  const out: string[] = [];
  if (live.width !== snapshot.width || live.height !== snapshot.height) return [`${what}: ${RUN} is drawn ${live.width} × ${live.height} live and ${snapshot.width} × ${snapshot.height} headless`];
  const g = ink(live);
  const v = ink(snapshot);
  if (!(v.sum > 0)) return [`${what}: ${RUN} covers nothing in the headless snapshot`];
  if (!(Math.abs(g.sum - v.sum) <= 0.02 * v.sum)) out.push(`${what}: ${RUN}'s summed coverage is ${g.sum.toFixed(2)} live and ${v.sum.toFixed(2)} headless, more than 2% apart`);
  const off = Math.hypot(g.cx - v.cx, g.cy - v.cy);
  if (!(off <= 0.1)) out.push(`${what}: ${RUN}'s coverage centroid is (${g.cx.toFixed(3)}, ${g.cy.toFixed(3)}) live and (${v.cx.toFixed(3)}, ${v.cy.toFixed(3)}) headless, ${off.toFixed(3)} device px apart, past 0.1`);
  const { interior, within } = interiorShare(live, snapshot);
  if (interior === 0 || within < 0.999 * interior) out.push(`${what}: ${within} of ${interior} interior pixels within one code value, under 99.9%`);
  return out;
}

function halfPixelLower(image: Image): Image {
  const rgba = new Uint8Array(image.rgba.length);
  const row = image.width * 4;
  for (let i = 0; i < rgba.length; i++) rgba[i] = i % 4 === 3 ? image.rgba[i]! : Math.round((image.rgba[i]! + (i >= row ? image.rgba[i - row]! : 0)) / 2);
  return { width: image.width, height: image.height, rgba };
}

const frames = (zoom: number): { live: Image; snapshot: Image } => {
  const [live] = draw(bin(), 'render', [line(dir, STILL, zoom)], 'the live frame');
  const [snapshot] = draw(bin(), 'raster', [line(dir, STILL, zoom)], 'the headless snapshot');
  return { live: live!.image, snapshot: snapshot!.image };
};

describe(`${AC3} a live frame and a headless snapshot of still text take one baseline`, () => {
  it(`${AC3} the live frame and the headless snapshot of a still 13 u label at a fractional origin agree at #140's bar, summed coverage within 2%, centroid within 0.1 device px and interior pixels within one code value on 99.9%, at scale 1 and at scale 2`, () => {
    needsMac();
    const problems: string[] = [];
    for (const zoom of [1, 2]) {
      const { live, snapshot } = frames(zoom);
      problems.push(...barProblems(live, snapshot, `scale ${zoom}`));
    }
    expect(problems).toEqual([]);
  }, TIMEOUT);

  it(`${AC3} the bar refuses a snapshot whose baseline sits half a device pixel below the live frame's, naming the run`, () => {
    needsMac();
    const { snapshot } = frames(1);
    failsNaming(barProblems(halfPixelLower(snapshot), snapshot, 'scale 1'), RUN, 'a snapshot half a pixel lower');
  }, TIMEOUT);
});
