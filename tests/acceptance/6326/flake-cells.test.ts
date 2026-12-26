import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, none, useDir, useGpu, type Picture, type Size } from '../2773/helpers.ts';
import { DARK_SKY, FLAKE_PAINT, FLAKE_SEED, FLAKE_SUN, box, camera, flakeCamZ, flakeDoc, flakeFov, sessionDoc, sun } from '../428/helpers.ts';
import { add, dot, flakeNormal, fnv1a, halfMaxAngle, project, rad, sub, towardSun, unit, type Pinhole, type V3 } from '../428/reference.ts';
import { AC, WITHOUT_BOTH, drawBothWays, luminanceAt, type Pixel, type Planted, type Scene } from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const SIZE: Size = [1100, 1100];
const HALF_MAX = halfMaxAngle(0.3 * 0.3);
const MARGIN = rad(0.1);
const CELLS_ACROSS = Array.from({ length: 100 }, (_, k) => k - 50);

interface Panel { scene: Scene; cell: number; front: number; seed: number; distance: number }
const PAINT: Panel = {
  scene: { name: 'paint', doc: flakeDoc(SIZE[0], FLAKE_PAINT), size: SIZE, samples: 64 },
  cell: 0.01, front: 0.001, seed: fnv1a(JSON.stringify(FLAKE_SEED)), distance: flakeCamZ(0),
};
const SLAB: Panel = {
  scene: {
    name: 'slab', size: SIZE, samples: 64,
    doc: sessionDoc('slab', SIZE, {
      cam: camera([0, 0, flakeCamZ(0) / 10], [0, 0, 0], flakeFov(SIZE[0])), sky: DARK_SKY, sun: sun(Math.PI, FLAKE_SUN),
      flakes: { kind: 'material.slabs@1', params: { slabs: [{ kind: 'flake', color: [1, 1, 1], roughness: 0.3 }] } }, panel: box([0.1, 0.1, 0.001], [0, 0, 0], 'flakes'),
    }),
  },
  cell: 0.001, front: 0.0005, seed: 0, distance: flakeCamZ(0) / 10,
};

interface Cell { name: string; bright: boolean; pixel: Pixel }
function judgedCells({ scene, cell, front, seed, distance }: Panel): Cell[] {
  const cam: Pinhole = { position: [0, 0, distance], target: [0, 0, 0], fov: flakeFov(SIZE[0]), size: SIZE };
  return CELLS_ACROSS.flatMap((i) => CELLS_ACROSS.flatMap((j) => {
    const centre: V3 = [(i + 0.5) * cell, (j + 0.5) * cell, front];
    const half = unit(add(towardSun(FLAKE_SUN), unit(sub(cam.position, centre))));
    const angle = Math.acos(Math.min(1, dot(flakeNormal([i, j, 0], seed, 15, [0, 0, 1]), half)));
    const [x, y] = project(cam, centre);
    return Math.abs(angle - HALF_MAX) < MARGIN ? [] : [{ name: `${scene.name} cell (${i},${j})`, bright: angle < HALF_MAX, pixel: [Math.floor(x), Math.floor(y)] as const }];
  }));
}
function shiningIn(picture: Picture, cells: readonly Cell[]): boolean[] {
  const read = cells.map(({ pixel }) => luminanceAt(picture, pixel));
  const brightest = Math.max(...read);
  return read.map((l) => l > brightest / 2);
}
const apart = (cells: readonly Cell[], drawn: readonly boolean[], expected: readonly boolean[], by: string): string[] =>
  cells.flatMap(({ name }, k) => (drawn[k] === expected[k] ? [] : [`${name} ${drawn[k] ? 'shines' : 'is dark'}, ${by} ${expected[k] ? 'bright' : 'dark'}`]));

interface Judged { paint: string[]; slab: string[]; margin: string[] }
function judge(planted?: Planted): Judged {
  const [paint, slab] = drawBothWays(bin(), dir(), [PAINT.scene, SLAB.scene], planted);
  const [paintCells, slabCells] = [judgedCells(PAINT), judgedCells(SLAB)];
  const inRealtime = shiningIn(slab!.realtime, slabCells);
  return {
    paint: apart(paintCells, shiningIn(paint!.final, paintCells), paintCells.map(({ bright }) => bright), 'the f64 evaluation says'),
    slab: apart(slabCells, shiningIn(slab!.final, slabCells), inRealtime, 'the real-time frame says'),
    margin: apart(slabCells, inRealtime, slabCells.map(({ bright }) => bright), 'the f64 evaluation says'),
  };
}

describe('flake cells in a final', () => {
  it(`${AC[1]} a final of #428's flake panel shines at exactly the cells the f64 evaluation calls bright, and a final of a panel of one flake slab at the real-time frame's cells, leaving out those within 0.1° of the edge`, () => {
    const { paint, slab, margin } = judge();
    none(paint, "the final's cells against the f64 evaluation");
    none(margin, "the slab panel's real-time cells against the f64 evaluation that says which to leave out");
    none(slab, "the slab panel's final against its real-time frame");
  }, TIMEOUT);

  it(`${AC[1]} planted ${WITHOUT_BOTH} fails both panels, naming a cell of each`, () => {
    const { paint, slab } = judge(WITHOUT_BOTH);
    failsNaming(paint, 'paint cell (', `planted ${WITHOUT_BOTH}`);
    failsNaming(slab, 'slab cell (', `planted ${WITHOUT_BOTH}`);
  }, TIMEOUT);
});
