import { beforeAll, expect, it } from 'vitest';
import { CLAY, CLIP_NAME, CLIP_PRIM, CLIP_RATE, CLIP_SAMPLES } from './fixtures.ts';
import { accessor, baseColor, meshMaterials, near, nodeAt } from './gltf.ts';
import { AC, TIMEOUT, must, openWorld, plantFails, sceneDone, show, type Line, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);

const KEYS = CLIP_SAMPLES.map((s) => s.code / CLIP_RATE);

it(`${AC[5]} clip.usda, translate samples at time codes −12, 0, 6 and 36 at 24 a second, imports as one clip Bounce whose keys are −0.5, 0, 0.25 and 1.5 s, in the report and in the .glb's sampler times plus extras.start`, async () => {
  const world = must(w, 'a hub with the import kind\'s scene tool');
  const { glb, report } = await sceneDone(world, 'clip.usda');
  const clips = (Array.isArray(report['clips']) ? report['clips'] : []) as Line[];
  console.log(`${AC[5]} report clips ${show(clips)}; want keys ${show(KEYS)}`);
  expect(clips.map((c) => c['name']), 'the report lists one clip, named by the default prim').toEqual([CLIP_NAME]);
  const keys = (Array.isArray(clips[0]!['keys']) ? clips[0]!['keys'] : []) as number[];
  expect(near(keys, KEYS, 1e-9), `its keys ${show(keys)} are the time codes ÷ 24: ${show(KEYS)}`).toBe(true);
  expect(near([clips[0]!['start'], clips[0]!['end']], [KEYS[0]!, KEYS[KEYS.length - 1]!], 1e-9), `its start and end are ${KEYS[0]} and ${KEYS[KEYS.length - 1]}`).toBe(true);
  const animations = (Array.isArray(glb.json['animations']) ? glb.json['animations'] : []) as Line[];
  expect(animations.map((a) => a['name']), 'the .glb holds one animation, named by the default prim').toEqual([CLIP_NAME]);
  const start = Number(animations[0]!['extras']?.['start']);
  const ball = must(nodeAt(glb, CLIP_PRIM), `the node of ${CLIP_PRIM}`);
  const channels = (animations[0]!['channels'] as Line[]).filter((c) => c['target']?.['node'] === ball && c['target']?.['path'] === 'translation');
  expect(channels.length, `one translation channel on ${CLIP_PRIM}`).toBe(1);
  const sampler = (animations[0]!['samplers'] as Line[])[Number(channels[0]!['sampler'])]!;
  expect(sampler['interpolation'] ?? 'LINEAR', 'the channel is LINEAR').toBe('LINEAR');
  const times = accessor(glb, Number(sampler['input'])).map((v) => v[0]! + start);
  console.log(`${AC[5]} sampler times + extras.start ${start}: ${show(times)}`);
  expect(near(times, KEYS, 1e-6), `the sampler times plus extras.start ${start} are ${show(times)}, want ${show(KEYS)}`).toBe(true);
  const values = accessor(glb, Number(sampler['output']));
  expect(near(values.flat(), CLIP_SAMPLES.flatMap((s) => [...s.at]), 1e-6), `the translations are the file's: ${show(values)}`).toBe(true);
}, TIMEOUT);

it(`${AC[5]} clip.usda's Clay diffuseColor (0.5, 0.25, 0.125), a color3f, is read as linear: the base color factor is (0.5, 0.25, 0.125)`, async () => {
  const world = must(w, 'a hub with the import kind\'s scene tool');
  const { glb } = await sceneDone(world, 'clip.usda');
  const colors = meshMaterials(glb, must(nodeAt(glb, `${CLIP_PRIM}/Shell`), `the node of ${CLIP_PRIM}/Shell`)).map((m) => baseColor(m).slice(0, 3));
  expect(colors.length, `${CLIP_PRIM}/Shell holds a mesh`).toBeGreaterThan(0);
  for (const c of colors) expect(near(c, CLAY, 1e-6), `the base color ${show(c)} is the file's linear ${show(CLAY)}`).toBe(true);
}, TIMEOUT);

it(`${AC[5]} planted assumes-30: the importer dividing time codes by 30 fails the output check import.scene, naming the clip Bounce`, async () => {
  const planted = must(await openWorld('assumes-30'), 'a hub planted assumes-30');
  await plantFails(planted, 'clip.usda', {}, [CLIP_NAME]);
}, TIMEOUT);
