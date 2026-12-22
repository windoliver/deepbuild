import { describe, expect, it } from 'vitest';
import { AC, NEW, OLD, missesItsTarget, reduce } from './helpers.ts';
import { bentTube, panel } from './shapes.ts';

const HALVES = [1 / 2, 1 / 4, 1 / 8] as const;
const QUARTER = [1 / 4] as const;
const TURNS = [0, 17, 33];

describe(`${AC[1]} a flat 40 × 40 grid panel, straight and turned 17° and 33°, reduced to 1/2, 1/4 and 1/8 passes simplify.shading`, () => {
  it.each(TURNS)(`${AC[1]} turned %i° on ${NEW}, each level passes the check, is one sheet with no hole, and has no face of no area and no edge of three faces`, async (degrees) => {
    const shape = panel(degrees);
    const { findings, levels } = await reduce(NEW, shape, 'panel', HALVES);
    expect(findings).toEqual([]);
    expect(levels.map(({ noArea, sharedByThree, euler }) => ({ noArea, sharedByThree, euler }))).toEqual(HALVES.map(() => ({ noArea: 0, sharedByThree: 0, euler: 1 })));
    expect(missesItsTarget(levels, HALVES, shape.faces.length)).toEqual([]);
  });

  it.each(TURNS)(`${AC[1]} turned %i° on the base's ${OLD}, a level has a face of no area and the check fails, naming degenerate_faces`, async (degrees) => {
    const { findings, levels } = await reduce(OLD, panel(degrees), 'panel', HALVES);
    expect(levels.some(({ noArea }) => noArea > 0), JSON.stringify(levels)).toBe(true);
    expect(findings.join('\n')).toContain('adds degenerate_faces 0 →');
  });
});

describe(`${AC[2]} a bent tube of 12 sides reduced to 1/4 passes simplify.shading`, () => {
  it(`${AC[2]} on ${NEW} the level passes the check and has no edge of three faces and no face of no area`, async () => {
    const shape = bentTube();
    const { findings, levels } = await reduce(NEW, shape, 'tube', QUARTER);
    expect(findings).toEqual([]);
    expect(levels.map(({ noArea, sharedByThree }) => ({ noArea, sharedByThree }))).toEqual([{ noArea: 0, sharedByThree: 0 }]);
    expect(missesItsTarget(levels, QUARTER, shape.faces.length)).toEqual([]);
  });

  it(`${AC[2]} on the base's ${OLD} the level folds flat onto edges of three or more faces and the check fails, naming non_manifold_edges`, async () => {
    const { findings, levels } = await reduce(OLD, bentTube(), 'tube', QUARTER);
    expect(levels[0]!.sharedByThree, JSON.stringify(levels)).toBeGreaterThan(0);
    expect(findings.join('\n')).toContain('adds non_manifold_edges 0 →');
  });
});
