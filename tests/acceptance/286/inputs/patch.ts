import { GlbWriter } from '../../1988/glb.ts';

export const LID = '_lid';
export const WAVE = '_wave';
export const MESH_NODE = 'patch';
export const BONE = 'root';
const GRID = 7;
const HALF = 0.1;

export interface Patch { glb: Buffer; positions: number[][]; lid: number[]; wave: number[][] }

export function patchGlb(): Patch {
  const f = Math.fround;
  const w = new GlbWriter();
  const positions: number[][] = []; const normals: number[][] = []; const joints: number[][] = []; const weights: number[][] = [];
  const lid: number[] = []; const wave: number[][] = []; const triangles: number[] = [];
  for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID; c++) {
    const v = r * GRID + c;
    positions.push([f(-HALF + (2 * HALF * c) / (GRID - 1)), f(-HALF + (2 * HALF * r) / (GRID - 1)), 0]);
    normals.push([0, 0, 1]); joints.push([0, 0, 0, 0]); weights.push([1, 0, 0, 0]);
    lid.push(f((v % 11) / 10));
    wave.push([f(Math.cos(0.7 * v)), f(Math.sin(0.7 * v)), f(((v % 5) - 2) / 2)]);
  }
  for (let r = 0; r + 1 < GRID; r++) for (let c = 0; c + 1 < GRID; c++) {
    const p = r * GRID + c;
    triangles.push(p, p + 1, p + GRID + 1, p, p + GRID + 1, p + GRID);
  }
  const attributes = {
    POSITION: w.accessor(positions, 'VEC3', 5126, true), NORMAL: w.accessor(normals, 'VEC3'),
    JOINTS_0: w.accessor(joints, 'VEC4', 5123), WEIGHTS_0: w.accessor(weights, 'VEC4'),
    [LID]: w.accessor(lid.map((x) => [x]), 'SCALAR'), [WAVE]: w.accessor(wave, 'VEC3'),
  };
  const indices = w.accessor(triangles.map((i) => [i]), 'SCALAR', 5125);
  const ibm = w.accessor([[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]], 'MAT4');
  w.json.nodes = [{ name: BONE }, { name: MESH_NODE, mesh: 0, skin: 0 }];
  w.json.scenes = [{ nodes: [0, 1] }];
  w.json.meshes = [{ name: MESH_NODE, primitives: [{ attributes, indices, mode: 4 }] }];
  w.json.skins = [{ name: MESH_NODE, joints: [0], inverseBindMatrices: ibm, skeleton: 0 }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 286 inputs: a skinned patch with _lid and _wave' };
  return { glb: w.bytes(), positions, lid, wave };
}
