import { describe, expect, it } from 'vitest';
import {
  MASKS, PAIR, PLANTS, PLANT_ENV, SIDE_WORDS, TILES, TIMEOUT, along, decodePng, edgesOff, failuresOf, hasCode, jobReport, namesWord, numbersIn, seamsOn, show, transitions,
  type EdgeOff, type Image, type Report,
} from './helpers.ts';

const KIND = 'tiles.transitions';
const BASES = { floor: TILES.floor, water: TILES.water };
const JOB = transitions(BASES);
const NAMES = MASKS.corners_and_sides.map((m) => `${PAIR[0]}.${PAIR[1]}.${m}`);

function tilesOf(r: Report): Record<number, Image> | null {
  if (!r.outputs['tiles']) return null;
  return Object.fromEntries(MASKS.corners_and_sides.filter((m) => r.outputs[`tile.${PAIR[0]}.${PAIR[1]}.${m}`]).map((m) => [m, decodePng(r.outputs[`tile.${PAIR[0]}.${PAIR[1]}.${m}`]!)]));
}
const offOf = (tiles: Record<number, Image>): EdgeOff[] => edgesOff(tiles, decodePng(BASES.floor), decodePng(BASES.water));

function namesTheEdge(line: string, off: EdgeOff[] | null): boolean {
  if (!hasCode(line, 'tiles.edge') || !namesWord(line, PAIR[0]) || !namesWord(line, PAIR[1])) return false;
  const side = Object.entries(SIDE_WORDS).find(([w]) => new RegExp(`(^|[^A-Za-z])${w}([^A-Za-z]|$)`, 'i').test(line))?.[1];
  const pixel = /\((\d+),\s*(\d+)\)/.exec(line);
  if (!side || !pixel) return false;
  const [x, y] = [Number(pixel[1]), Number(pixel[2])];
  if (!along(side).some(([ax, ay]) => ax === x && ay === y)) return false;
  const masks = numbersIn(line).filter((n) => MASKS.corners_and_sides.includes(n));
  return off ? off.some((o) => masks.includes(o.mask) && o.side === side && o.x === x && o.y === y) : masks.length > 0;
}

describe('AC4 #2374.e47e5dde a transition tile meets each base along a whole-class edge', () => {
  it('AC4 #2374.e47e5dde the 47 tiles tiles.transitions makes for floor and water with corners_and_sides pass: every edge a mask gives wholly to one class equals that class\'s base tile along it', async () => {
    const r = await jobReport(KIND, JOB);
    expect(r.refused, 'tiles.transitions makes the floor and water tiles').toBeNull();
    const rows = JSON.parse(r.outputs['tiles']?.toString('utf8') ?? '[]') as { name: string }[];
    expect(rows.map((x) => x.name), 'the 47 corners_and_sides tiles of floor and water').toEqual(NAMES);
    const tiles = tilesOf(r)!;
    expect(offOf(tiles).slice(0, 10), 'every edge a mask gives wholly to one class equals that class\'s base tile along it, pixel for pixel').toEqual([]);
    expect(r.checks, 'tiles.transitions runs tiles.seams on its base tiles and its own output').toContain('tiles.seams');
    expect([r.stored, r.lines], `every output check of the job passes: ${show(Object.fromEntries(Object.entries(r.verdicts).map(([n, v]) => [n, v.outcome])))}`).toEqual([true, []]);
    const atlas = { ...BASES, ...Object.fromEntries(NAMES.map((n) => [n, r.outputs[`tile.${n}`]!])) };
    const v = await seamsOn(atlas, { bases: [...PAIR], pairs: [PAIR], rules: 'corners_and_sides' });
    expect([v.outcome, failuresOf(v)], 'tiles.seams on an atlas of the two bases and the 47 tiles, with the pair and corners_and_sides, passes').toEqual(['passed', []]);
  }, TIMEOUT);

  it(`AC4 #2374.e47e5dde planted ${PLANTS.ragged}, a job whose ragged cut runs one pixel into a whole-class edge, fails with tiles.edge, naming the pair, the mask, the edge and the pixel`, async () => {
    const r = await jobReport(KIND, JOB, PLANTS.ragged);
    const tiles = tilesOf(r);
    const off = tiles ? offOf(tiles) : null;
    if (off) expect(off.length, `${PLANT_ENV}=${PLANTS.ragged} runs a pixel into a whole-class edge`).toBeGreaterThan(0);
    expect(r.stored, `${PLANT_ENV}=${PLANTS.ragged} stores no output an item can name`).toBe(false);
    expect(r.lines.some((l) => namesTheEdge(l, off)), `a tiles.edge failure names floor and water, a mask, an edge (above, right, below or left) and a pixel (x, y) on it that differs from the base: ${show(r.lines.slice(0, 5))}; off ${show(off?.slice(0, 5))}`).toBe(true);
  }, TIMEOUT);
});
