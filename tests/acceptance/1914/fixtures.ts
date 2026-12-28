import { FLOAT, writeGlb } from './glb.ts';

type Json = { [key: string]: any };
const TAU = 2 * Math.PI;
const SIDES = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]];
export const CUTS = 9;

function addBox(positions: number[], indices: number[], min: number[], max: number[]): void {
  const at = new Map<string, number>();
  const vertex = (p: number[]): number => {
    const key = p.map((c) => c.toFixed(6)).join(',');
    let i = at.get(key);
    if (i === undefined) { i = positions.length / 3; positions.push(...p); at.set(key, i); }
    return i;
  };
  const corner = (i: number) => [i & 1 ? max[0]! : min[0]!, i & 2 ? max[1]! : min[1]!, i & 4 ? max[2]! : min[2]!];
  for (const [a, b, , d] of SIDES) {
    const [pa, pb, pd] = [corner(a!), corner(b!), corner(d!)];
    const grid = (s: number, t: number) => vertex([0, 1, 2].map((k) => pa[k]! + (s / CUTS) * (pb[k]! - pa[k]!) + (t / CUTS) * (pd[k]! - pa[k]!)));
    for (let j = 0; j < CUTS; j++) for (let i = 0; i < CUTS; i++) {
      const [p00, p10, p11, p01] = [grid(i, j), grid(i + 1, j), grid(i + 1, j + 1), grid(i, j + 1)];
      indices.push(p00, p10, p11, p00, p11, p01);
    }
  }
}

export function chestGlb(): Buffer {
  const positions: number[] = [];
  const indices: number[] = [];
  addBox(positions, indices, [0, 0, 0], [1, 0.6, 0.5]);
  addBox(positions, indices, [-0.05, 0.55, -0.05], [1.05, 0.75, 0.55]);
  return writeGlb({ meshes: [[{ attributes: { POSITION: { type: 'VEC3', componentType: FLOAT, values: positions } }, indices }]], nodes: [{ name: 'chest', mesh: 0 }], roots: [0] });
}
export const CHEST_TRIANGLES = 2 * 6 * CUTS * CUTS * 2;

const step = (op: string, args: Json = {}): Json => ({ op, args });
function waveSteps(): Json {
  const s: Json = {
    world: step('position@1', { space: 'world' }), pos: step('clamp@1', { x: 'world', lo: -16, hi: 16 }),
    px: step('split@1', { x: 'pos', pick: 'x' }), py: step('split@1', { x: 'pos', pick: 'y' }), pz: step('split@1', { x: 'pos', pick: 'z' }),
    pxy: step('add@1', { a: 'px', b: 'py' }), pmz: step('sub@1', { a: 'px', b: 'pz' }), pyz: step('add@1', { a: 'py', b: 'pz' }),
  };
  const wave = (name: string, of: string, cycles: number, phase: number, amp: number, mid: number) => {
    s[`${name}a`] = step('mul@1', { a: of, b: TAU * cycles });
    s[`${name}b`] = step('add@1', { a: `${name}a`, b: phase });
    s[`${name}c`] = step('sin@1', { x: `${name}b` });
    s[`${name}d`] = step('mul@1', { a: `${name}c`, b: amp });
    s[name] = step('add@1', { a: `${name}d`, b: mid });
  };
  wave('r', 'px', 3.1, 0.3, 0.35, 0.5);
  wave('g', 'pyz', 2.7, 1.1, 0.35, 0.5);
  wave('b', 'pxy', 2.3, 2.0, 0.35, 0.5);
  wave('rough', 'pmz', 2.9, 0.7, 0.2, 0.6);
  wave('nx', 'pxy', 4.1, 0.2, 0.45, 0);
  wave('ny', 'pyz', 3.7, 1.0, 0.45, 0);
  s.base = step('compose@1', { x: 'r', y: 'g', z: 'b' });
  s.nv = step('compose@1', { x: 'nx', y: 'ny', z: 1 });
  s.n = step('normalize@1', { x: 'nv' });
  return s;
}

export function chestDocument(): Json {
  const items: Json = {
    wood: { kind: 'material@1', params: { base_color: [0.8, 0.8, 0.8, 1], metallic: 0.25, roughness: 0.6, op: 'grain' } },
    grain: {
      kind: 'gpu.material@1',
      params: { about: 'Waves of position across the chest: base colour, roughness and a tangent-space relief.', origin: 'composed', inputs: {}, steps: waveSteps(), outputs: { base_color: 'base', roughness: 'rough', normal: 'n' }, cost: { ns_per_px: 200 } },
    },
  };
  let order = 0;
  for (const [key, item] of Object.entries(items)) items[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, ...item };
  return { format: 1, id: 'chest-1914', profile: 'scene', title: 'chest-1914', description: 'chest-1914: a #1914 acceptance fixture.', requires: { modules: { scene3d: '^1' } }, items };
}
