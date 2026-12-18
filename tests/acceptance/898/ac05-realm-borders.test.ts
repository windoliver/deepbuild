import { join } from 'node:path';
import { describe, it } from 'vitest';
import { CELL_U, gridAt, gridDoc } from './fixtures.ts';
import { AC, COLORS, LOOK, REALM_COLOR, TIMEOUT, accepted, answers, apart, arcsOf, none, picture, pixelAt, plantedFails, putShapes, show, strokesOf, useDir, useRender } from './helpers.ts';
import { OUTER_ARCS, PROVINCES, across, arcMiddle, provinces, realmOf, shapeBytes, upright } from './shapes.ts';

const render = useRender();
const dir = useDir();
const INTERIOR: Record<number, number[]> = { 1: [upright(1, 0), upright(1, 1), upright(1, 2)], 2: [across(1, 1), across(1, 2), upright(1, 0), upright(1, 2), upright(2, 1)] };
const FRONTIER_GONE = upright(1, 1);
const GHOSTS: Record<number, number[]> = { 1: [], 2: [FRONTIER_GONE] };
const sorted = (arcs: number[]): number[] => [...arcs].sort((a, b) => a - b);

function strokeFailures(sha: string, planted?: string): string[] {
  const replies = answers(render(), 'geometry', [1, 2].map((period) => ({ doc: gridDoc(sha, { period }), item: 'land', t: 0, look: LOOK, view: { zoom: 1 }, store: dir(), ...(planted ? { planted } : {}) })));
  return [1, 2].flatMap((period, i) => {
    const strokes = strokesOf(accepted(replies[i], `the grid's geometry in period ${period}`), `the grid in period ${period}`);
    const want = { border: sorted([...INTERIOR[period]!, ...OUTER_ARCS]), ghost: GHOSTS[period]! };
    const got = { border: arcsOf(strokes, false), ghost: arcsOf(strokes, true) };
    return (['border', 'ghost'] as const).flatMap((kind) => (show(got[kind]) === show(want[kind]) ? [] : [`in period ${period} the ${kind} strokes ${got[kind].length} arcs, ${show(got[kind])}, want ${want[kind].length} arcs, ${show(want[kind])}`]));
  });
}

describe(`${AC[5]} a 3×3 grid of provinces and its realm borders`, () => {
  it(`${AC[5]} 3 interior realm arcs in period 1 and 5 in period 2, besides the 12 outer arcs, and in period 2 the one ghost between the left and center cells; a ghost of every border before fails, naming 15 arcs`, () => {
    const sha = putShapes(dir(), shapeBytes(provinces()));
    none(strokeFailures(sha), 'the grid\'s strokes');
    plantedFails(strokeFailures(sha, 'ghosts_every_border'), 'in period 2 the ghost strokes 15 arcs', 'ghosts_every_border');
  }, TIMEOUT);

  it(`${AC[5]} the drawn grid shows a realm border, a ghost or plain fill at each arc's middle as the realms say`, () => {
    const sha = putShapes(dir(), shapeBytes(provinces()));
    const zoom = 4;
    const outs = [1, 2].map((period) => join(dir(), `grid-${period}.png`));
    const replies = answers(render(), 'raster', [1, 2].map((period, i) => ({ out: outs[i]!, doc: gridDoc(sha, { period }), look: LOOK, t: 0, view: { zoom }, antialias: false, store: dir() })));
    none([1, 2].flatMap((period, i) => {
      accepted(replies[i], `the grid's raster in period ${period}`);
      const im = picture(outs[i]!);
      const at = (p: [number, number]): ReturnType<typeof pixelAt> => pixelAt(im, gridAt(p).map((v) => v * zoom + 0.5) as [number, number]);
      const arcs = Array.from({ length: 24 }, (_, arc) => arc).flatMap((arc) => {
        const borders = INTERIOR[period]!.includes(arc) || OUTER_ARCS.includes(arc);
        const want = borders ? COLORS.ink : GHOSTS[period]!.includes(arc) ? COLORS.term_red : null;
        const got = at(arcMiddle(arc));
        const plain = [COLORS.term_blue, COLORS.term_yellow].some((c) => apart(c, got) <= 1);
        return (want ? apart(want, got) <= 1 : plain) ? [] : [`in period ${period} the middle of arc ${arc} is ${show(got)}, want ${want ? show(want) : 'a plain fill'}`];
      });
      const fills = PROVINCES.flatMap(([c, r]) => {
        const got = at([c + 0.5, r + 0.5]);
        return apart(got, REALM_COLOR[realmOf(c, r, period)]) <= 1 ? [] : [`in period ${period} province ${c}, ${r} is ${show(got)} at its center, ${CELL_U / 2} u from its borders`];
      });
      return [...arcs, ...fills];
    }), 'the drawn grid');
  }, TIMEOUT);
});
