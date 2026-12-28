import { describe, expect, it } from 'vitest';
import { failsNaming, none, requireMetal, useDir, useGpu } from '../423/helpers.ts';
import { admittedMesh, arr, obj, probeOne, putFile, viewOf, warningsOf } from '../435/import/helpers.ts';
import { matrixOf, maxDiff } from '../526/evaluation/helpers.ts';
import { readGlb } from '../526/evaluation/rig.ts';
import { GLOW, ITEM, LIGHT, POINTER, TURN_FADE, pointerTracks, pointersGlb, stateAt } from './fixtures.ts';
import { LIGHT_PATH, TIMEOUT, TIMES, WORLD_PATH, at, played, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function fixtureGuards(glb: Buffer): void {
  const g = readGlb(glb);
  expect(pointerTracks(g, GLOW).map((t) => t.pointer), `the fixture: ${GLOW} keys the lid's rotation and the light's intensity, each by KHR_animation_pointer`).toEqual([POINTER.rotation, POINTER.light]);
  const rest = stateAt(g, null, 0);
  for (const t of TIMES) {
    expect(Math.abs(stateAt(g, GLOW, t).intensity - rest.intensity), `the fixture: at ${at(t)} the keyed intensity is more than 1 from the light's own`).toBeGreaterThan(1);
  }
  const moved = TIMES.filter((t) => maxDiff(stateAt(g, GLOW, t).world, rest.world) > 0.01);
  expect(moved.length, `the fixture: ${GLOW} moves the lid more than 0.01 from rest at 19 of the 20 sampled times`).toBe(19);
}

function lightFailures(planted?: Planted): { lid: string[]; light: string[] } {
  const glb = pointersGlb();
  fixtureGuards(glb);
  requireMetal();
  const g = readGlb(glb);
  const own = stateAt(g, null, 0).intensity;
  const lid: string[] = [];
  const light: string[] = [];
  for (const f of played(gpu(), dir(), glb, GLOW, [WORLD_PATH, LIGHT_PATH], planted)) {
    const t = TIMES[f.frame]!;
    const world = matrixOf(f.values[WORLD_PATH]);
    const want = stateAt(g, GLOW, t).world;
    if (!world || maxDiff(world, want) > 1e-6) lid.push(`the lid at ${at(t)}: ${GLOW}'s rotation pointer didn't play (world ${JSON.stringify(f.values[WORLD_PATH] ?? null).slice(0, 200)}; want ${want.map((x) => x.toFixed(6)).join(', ')})`);
    const value = f.values[LIGHT_PATH];
    if (typeof value !== 'number' || !Number.isFinite(value)) light.push(`light ${LIGHT} at ${at(t)}: ${LIGHT_PATH} holds no number: ${JSON.stringify(value ?? null).slice(0, 200)}`);
    else if (Math.abs(value - own) > 1e-6) light.push(`light ${LIGHT} at ${at(t)}: its illuminance is ${value}, not the file's ${own}`);
  }
  return { lid, light };
}

describe('#5417.8a4cd25f a pointer at a light\'s intensity is dropped, warned on the item and never applied', () => {
  it('#5417.8a4cd25f the probe lists the light\'s intensity pointer, and only it, in glow\'s dropped, and the view warns on the item once, naming it', () => {
    const glb = pointersGlb();
    const mesh = admittedMesh(probeOne(gpu(), dir(), glb, 'the pointer file'), 'the pointer file');
    const animations = arr(mesh['animations'], 'probe.mesh.animations').map((a, i) => obj(a, `animations[${i}]`));
    expect(animations.map((a) => ({ name: a['name'], channels: a['channels'], dropped: a['dropped'] })), `each animation's dropped lists exactly the pointers no field holds: ${JSON.stringify(animations)}`)
      .toEqual([{ name: TURN_FADE, channels: 2, dropped: [] }, { name: GLOW, channels: 2, dropped: [POINTER.light] }]);
    requireMetal();
    const warnings = warningsOf(viewOf(gpu(), dir(), 'doc-5417-dropped', ITEM, putFile(dir(), glb), { position: [0, 1.5, 3], target: [0.3, 0.5, 0], fov: 40 }), 'the pointer file\'s view')
      .filter((w) => w.what === 'animation_pointer');
    expect(warnings.map((w) => ({ item: w.item, animation: w.animation, pointer: w.pointer })), `one animation_pointer warning on the item, naming glow and the light's pointer: ${JSON.stringify(warnings)}`)
      .toEqual([{ item: ITEM, animation: GLOW, pointer: POINTER.light }]);
  }, TIMEOUT);

  it('#5417.8a4cd25f while glow plays its rotation pointer on the lid, the light keeps the file\'s intensity at each of 20 sampled times', () => {
    const { lid, light } = lightFailures();
    none([...lid, ...light], `${LIGHT} under ${GLOW}`);
  }, TIMEOUT);

  it('#5417.8a4cd25f planted pointer_light_applied plays the light\'s intensity pointer and fails, naming the light', () => {
    const { lid, light } = lightFailures('pointer_light_applied');
    none(lid, `the lid under ${GLOW} with pointer_light_applied`);
    failsNaming(light, [`light ${LIGHT}`, 'its illuminance is'], `${LIGHT} under ${GLOW} with pointer_light_applied`);
  }, TIMEOUT);
});
