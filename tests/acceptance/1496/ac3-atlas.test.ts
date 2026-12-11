import { describe, expect, it } from 'vitest';
import {
  FIXTURES, LOOK, TIMEOUT, coverage, drawLine, failsNaming, fixtureFigure, lookColors, needsMac, pictureOf, run, scratch, useBin, type Colors, type Fixture,
  type Image,
} from './helpers.ts';

const bin = useBin('deep-canvas-render');
const dir = scratch('ac3');
const VIEW = { zoom: 2, theme: 'dark' };
const runName = (f: Fixture): string => `the ${f.script} run ${JSON.stringify(f.text)} at 13 u`;

function barProblems(name: string, live: Image, snapshot: Image, colors: Colors): string[] {
  const v = coverage(snapshot, colors);
  const g = coverage(live, colors);
  if (!(v.sum > 0)) return [`${name} covers nothing in the Vello CPU snapshot`];
  const out: string[] = [];
  const off = (g.sum - v.sum) / v.sum;
  if (!(Math.abs(off) <= 0.02)) out.push(`${name}: summed coverage ${g.sum.toFixed(2)} in the live atlas frame against ${v.sum.toFixed(2)} in the Vello CPU snapshot, ${(off * 100).toFixed(2)}% apart, past 2%`);
  const d = Math.hypot(g.cx - v.cx, g.cy - v.cy);
  if (!(d <= 0.1)) out.push(`${name}: coverage centroid (${g.cx.toFixed(3)}, ${g.cy.toFixed(3)}) in the live atlas frame against (${v.cx.toFixed(3)}, ${v.cy.toFixed(3)}) in the Vello CPU snapshot, ${d.toFixed(3)} device px apart, past 0.1`);
  return out;
}

function movedDown(image: Image): Image {
  const rgba = new Uint8Array(image.rgba.length);
  rgba.set(image.rgba.subarray(0, image.width * 4), 0);
  rgba.set(image.rgba.subarray(0, (image.height - 1) * image.width * 4), image.width * 4);
  return { width: image.width, height: image.height, rgba };
}

describe('#1496 AC3 each fixture\'s live atlas frame and Vello CPU snapshot agree at the bar #390 set', () => {
  const colors = (): Colors => lookColors('dark');
  const draw = (list: Fixture[]): { f: Fixture; live: Image; snapshot: Image }[] => {
    needsMac();
    const live = list.map((f) => drawLine(dir, fixtureFigure(f), LOOK, { view: VIEW }));
    const snap = list.map((f) => drawLine(dir, fixtureFigure(f), LOOK, { view: VIEW }));
    const g = run(bin(), ['render'], live);
    const v = run(bin(), ['raster'], snap);
    return list.map((f, k) => ({
      f, live: pictureOf(live[k]!, g[k]!, `render (the live atlas frame) of ${f.script}`), snapshot: pictureOf(snap[k]!, v[k]!, `raster (the Vello CPU snapshot) of ${f.script}`),
    }));
  };

  it('AC3 each of the seven fixtures drawn at 13 u in the live atlas frame holds its Vello CPU snapshot\'s summed coverage within 2% and its centroid within 0.1 device px, at zoom 2', () => {
    const pairs = draw(FIXTURES);
    expect(pairs.flatMap((p) => barProblems(runName(p.f), p.live, p.snapshot, colors()))).toEqual([]);
  }, TIMEOUT);

  it('AC3 the bar refuses a snapshot one device pixel lower than the frame, naming the run', () => {
    const [p] = draw([FIXTURES[0]!]);
    failsNaming(barProblems(runName(p!.f), movedDown(p!.snapshot), p!.snapshot, colors()), runName(p!.f), 'a frame one pixel off');
  }, TIMEOUT);
});
