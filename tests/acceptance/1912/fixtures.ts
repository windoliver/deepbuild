import { bakeDocument, boundedPosition, opItem, step } from './canvas.ts';

type Doc = ReturnType<typeof bakeDocument>;
const TAU = 2 * Math.PI;

export const STONE = { tile: 1.2, size: 64, cells: 4, material: 'stone' } as const;
export function layeredStone(): Doc {
  const { tile, size, cells } = STONE;
  const tap = (3 / size) * cells;
  const steps: Record<string, unknown> = {
    ...boundedPosition(),
    px: step('split@1', { x: 'pos', pick: 'x' }), py: step('split@1', { x: 'pos', pick: 'y' }),
    sx: step('mul@1', { a: 'px', b: cells / tile }), sy: step('mul@1', { a: 'py', b: cells / tile }),
  };
  const fbm = (p: string, seed: number) => step('fbm@1', { p, seed, octaves: 4, lacunarity: 2, gain: 0.5, period: [cells, cells] });
  const taps: string[] = [];
  for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) {
    const k = `${dx + 1}${dy + 1}`;
    steps[`tx${k}`] = step('add@1', { a: 'sx', b: dx * tap });
    steps[`ty${k}`] = step('add@1', { a: 'sy', b: dy * tap });
    steps[`p${k}`] = step('compose@1', { x: `tx${k}`, y: `ty${k}` });
    steps[`f${k}`] = fbm(`p${k}`, 11);
    taps.push(`f${k}`);
  }
  taps.slice(1).forEach((f, i) => { steps[`s${i}`] = step('add@1', { a: i === 0 ? taps[0] : `s${i - 1}`, b: f }); });
  steps['avg'] = step('mul@1', { a: `s${taps.length - 2}`, b: 1 / 9 });
  steps['rs'] = step('mul@1', { a: 'avg', b: 0.6 });
  steps['rough'] = step('add@1', { a: 'rs', b: 0.5 });
  steps['g1'] = fbm('p11', 21); steps['g2'] = fbm('p11', 31);
  steps['nx'] = step('mul@1', { a: 'g1', b: 0.5 }); steps['ny'] = step('mul@1', { a: 'g2', b: 0.5 });
  steps['nv'] = step('compose@1', { x: 'nx', y: 'ny', z: 1 });
  steps['n'] = step('normalize@1', { x: 'nv' });
  return bakeDocument('periodic-stone', {
    stone: { kind: 'material@1', params: { base_color: [0.62, 0.52, 0.42, 1], roughness: 0.5, pattern: 'stone_courses', pattern_scale: 1, pattern_seed: 7, op: 'grain' } },
    grain: opItem('A 9-tap blur of a periodic fbm into roughness, and a periodic fbm relief into the normal.', steps, { roughness: 'rough', normal: 'n' }),
  });
}

function waveSteps(): Record<string, unknown> {
  const s: Record<string, unknown> = {
    ...boundedPosition(),
    px: step('split@1', { x: 'pos', pick: 'x' }), py: step('split@1', { x: 'pos', pick: 'y' }),
    pxy: step('add@1', { a: 'px', b: 'py' }), pmy: step('sub@1', { a: 'px', b: 'py' }),
  };
  const wave = (name: string, of: string, cycles: number, phase: number, amp: number, mid: number) => {
    s[`${name}a`] = step('mul@1', { a: of, b: TAU * cycles });
    s[`${name}b`] = step('add@1', { a: `${name}a`, b: phase });
    s[`${name}c`] = step('sin@1', { x: `${name}b` });
    s[`${name}d`] = step('mul@1', { a: `${name}c`, b: amp });
    s[name] = step('add@1', { a: `${name}d`, b: mid });
  };
  wave('r', 'px', 10.7, 0.3, 0.4, 0.5);
  wave('g', 'py', 9.3, 1.1, 0.4, 0.5);
  wave('b', 'pxy', 7.1, 2.0, 0.4, 0.5);
  wave('rough', 'pmy', 8.3, 0.7, 0.35, 0.5);
  wave('nx', 'px', 6.1, 0.2, 0.4, 0);
  wave('ny', 'py', 5.3, 1.0, 0.4, 0);
  s['base'] = step('compose@1', { x: 'r', y: 'g', z: 'b' });
  s['nv'] = step('compose@1', { x: 'nx', y: 'ny', z: 1 });
  s['n'] = step('normalize@1', { x: 'nv' });
  return s;
}
export const WAVES_MATERIAL = { kind: 'material@1', params: { base_color: [0.8, 0.8, 0.8, 1], metallic: 0, roughness: 0.5, op: 'waves' } };
export const WAVES_OP = opItem('Waves of position in every texel: base colour, roughness and a tangent-space relief.', waveSteps(), { base_color: 'base', roughness: 'rough', normal: 'n' });
export const waves = (): Doc => bakeDocument('texel-waves', { waves_mat: WAVES_MATERIAL, waves: WAVES_OP });

export function tintedChest(): Doc {
  const k = TAU / 0.4;
  const s: Record<string, unknown> = { ...boundedPosition() };
  for (const axis of ['x', 'y', 'z']) {
    s[`${axis}0`] = step('split@1', { x: 'pos', pick: axis });
    s[`${axis}1`] = step('mul@1', { a: `${axis}0`, b: k });
    s[`${axis}2`] = step('sin@1', { x: `${axis}1` });
    s[`${axis}3`] = step('mul@1', { a: `${axis}2`, b: 0.3 });
    s[axis] = step('add@1', { a: `${axis}3`, b: 0.5 });
  }
  s['base'] = step('compose@1', { x: 'x', y: 'y', z: 'z' });
  return bakeDocument('chest-tint', {
    wood: { kind: 'material@1', params: { base_color: [0.8, 0.8, 0.8, 1], roughness: 0.6, op: 'tint' } },
    tint: opItem('A base colour that changes smoothly with position on every side of the chest.', s, { base_color: 'base' }),
  });
}
