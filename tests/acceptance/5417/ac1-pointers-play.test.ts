import { describe, expect, it } from 'vitest';
import { none, requireMetal, useDir, useGpu } from '../423/helpers.ts';
import { matrixOf, maxDiff } from '../526/evaluation/helpers.ts';
import { GLTF_RULES, readGlb } from '../526/evaluation/rig.ts';
import { POINTER, ROTATION_ENDS_S, TURN_FADE, pointerTracks, pointersGlb, stateAt } from './fixtures.ts';
import { COLOR_PATH, TIMEOUT, TIMES, WORLD_PATH, at, numbers, played } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function fixtureGuards(glb: Buffer): void {
  const g = readGlb(glb);
  expect(pointerTracks(g, TURN_FADE).map((t) => t.pointer), `the fixture: ${TURN_FADE} keys the lid's rotation and the material's base color, each by KHR_animation_pointer`).toEqual([POINTER.rotation, POINTER.baseColor]);
  const rest = stateAt(g, null, 0);
  for (const t of TIMES) {
    const s = stateAt(g, TURN_FADE, t);
    expect(maxDiff(s.world, rest.world), `the fixture: at ${at(t)} the keyed lid's world is more than 0.01 from its world at rest`).toBeGreaterThan(0.01);
    expect(maxDiff(s.color, rest.color), `the fixture: at ${at(t)} the keyed base color is more than 0.01 from the material's at rest`).toBeGreaterThan(0.01);
  }
  const longArc = Math.max(...TIMES.map((t) => maxDiff(stateAt(g, TURN_FADE, t, { ...GLTF_RULES, shortArc: false }).world, stateAt(g, TURN_FADE, t).world)));
  expect(longArc, 'the fixture: a slerp along the longer arc moves the lid by more than 0.01 at some sampled time').toBeGreaterThan(0.01);
  const held = TIMES.filter((t) => t > ROTATION_ENDS_S);
  expect(held.length, 'the fixture: at least 3 sampled times fall after the rotation\'s last key, inside the clip\'s span').toBeGreaterThanOrEqual(3);
  expect(maxDiff(stateAt(g, TURN_FADE, held[0]!).color, stateAt(g, TURN_FADE, held[held.length - 1]!).color), 'the fixture: the base color still moves while the rotation holds its last key').toBeGreaterThan(0.01);
}

describe('#5417.7fc9f544 KHR_animation_pointer channels play on a node\'s rotation and a material\'s base color', () => {
  it('#5417.7fc9f544 a clip whose pointers key the lid\'s rotation and its material\'s base color plays both, each within 1e-6 of an f64 reference from the file\'s keys at 20 sampled times', () => {
    const glb = pointersGlb();
    fixtureGuards(glb);
    requireMetal();
    const g = readGlb(glb);
    const frames = played(gpu(), dir(), glb, TURN_FADE, [WORLD_PATH, COLOR_PATH]);
    const failures: string[] = [];
    for (const f of frames) {
      const t = TIMES[f.frame]!;
      const want = stateAt(g, TURN_FADE, t);
      const world = matrixOf(f.values[WORLD_PATH]);
      if (!world) failures.push(`the lid at ${at(t)}: ${WORLD_PATH} holds no 16-number matrix: ${JSON.stringify(f.values[WORLD_PATH] ?? null).slice(0, 200)}`);
      else if (maxDiff(world, want.world) > 1e-6) failures.push(`the lid at ${at(t)}: its world is ${maxDiff(world, want.world).toExponential(3)} from the f64 reference (got ${world.map((x) => x.toFixed(6)).join(', ')}; want ${want.world.map((x) => x.toFixed(6)).join(', ')})`);
      const color = numbers(f.values[COLOR_PATH], 4);
      if (!color) failures.push(`the base color at ${at(t)}: ${COLOR_PATH} holds no 4 numbers: ${JSON.stringify(f.values[COLOR_PATH] ?? null).slice(0, 200)}`);
      else if (maxDiff(color, want.color) > 1e-6) failures.push(`the base color at ${at(t)}: ${color.map((x) => x.toFixed(7)).join(', ')} is ${maxDiff(color, want.color).toExponential(3)} from the f64 reference ${want.color.map((x) => x.toFixed(7)).join(', ')}`);
    }
    none(failures, `${TURN_FADE}'s pointers against the f64 reference`);
  }, TIMEOUT);
});
