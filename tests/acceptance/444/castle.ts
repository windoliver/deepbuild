import { box, bowTie, bumpSphere, chartedCube, crenellated, merge, type Mesh } from './fixtures/planted/mesh.mjs';

export const castleWall = (): Mesh => crenellated('wall', { length: 6, height: 2, merlon: 1, crenel: 1.5, merlonHeight: 0.6, thickness: 0.5 });
export const CASTLE_VOLUME = 6 * 2 * 0.5 + 3 * 1 * 0.6 * 0.5;

export const SLITS: [number, number][] = [[1.65, 1.85], [4.15, 4.35]];
export const slitCutter = (): Mesh => ({ ...merge(SLITS.map(([x0, x1], i) => box(`slit ${i}`, [x0, 0.6, -0.25], [x1, 1.6, 0.75]))), name: 'slit' });
export const CUT_VOLUME = CASTLE_VOLUME - SLITS.reduce((s, [x0, x1]) => s + (x1 - x0) * 1.0 * 0.5, 0);

export const nonManifoldCutter = (): Mesh => bowTie('slit');

export const twoMerlonWall = (): Mesh => crenellated('wall', { length: 3, height: 2, merlon: 1, crenel: 1, merlonHeight: 1, thickness: 0.5 });
export const MERLON_SITES = [[1.5, 2.9, 0.25], [1.5, 1.3, 0.25]];
export const MERLON_TOPS = [{ min: [0, 2.1, 0], max: [1, 3, 0.5] }, { min: [2, 2.1, 0], max: [3, 3, 0.5] }];

export const plainWall = (): Mesh => box('wall', [0, 0, 0], [6, 3, 0.5]);

export { bumpSphere, chartedCube };

export const FRACTURE_PARAMS = { method: 'voronoi', sites: 24, seed: 7, hulls: { max_points: 32 } };
export const REMESH_QUAD = { mode: 'quad', faces: 2000 };
export const REMESH_CUBE = { mode: 'isotropic', target_edge: 0.1 };
export const ISOTROPIC_EDGE = 0.085;
