import { beforeAll, expect, it } from 'vitest';
import { SKIN_BIND, SKIN_CLIP, SKIN_GEOM_BIND, SKIN_INFLUENCE, SKIN_JOINTS, SKIN_PARENT, SKIN_POINTS, SKIN_RATE, SKIN_SCALES, SKIN_TIP, SKIN_TRANSLATIONS, skinRotations, type Mat4 } from './fixtures.ts';
import { accessor, apply, compose, invert, mul, near, nodes, skinnedHighestAt, type Glb } from './gltf.ts';
import { AC, TIMEOUT, must, openWorld, plantFails, sceneDone, show, type Line, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);

const animationsOf = (glb: Glb): Line[] => (Array.isArray(glb.json['animations']) ? glb.json['animations'] : []) as Line[];

function fileTipAt(seconds: number): number[] {
  const rotations = skinRotations(seconds * SKIN_RATE);
  const world: Mat4[] = [];
  SKIN_JOINTS.forEach((_, j) => {
    const [qw, qx, qy, qz] = rotations[j]!;
    const local = compose(SKIN_TRANSLATIONS[j]!, [qx, qy, qz, qw], SKIN_SCALES[j]!);
    world[j] = SKIN_PARENT[j]! < 0 ? local : mul(world[SKIN_PARENT[j]!]!, local);
  });
  const p = apply(SKIN_GEOM_BIND, SKIN_POINTS[SKIN_TIP]!);
  const { joints, weights } = SKIN_INFLUENCE[SKIN_TIP]!;
  const out = [0, 0, 0];
  joints.forEach((j, k) => apply(mul(world[j]!, invert(SKIN_BIND[j]!)), p).forEach((v, i) => (out[i]! += weights[k]! * v)));
  return out;
}

it(`${AC[7]} skin.usda, a skeleton of 2 joints whose animation turns the tip 90° about x over 24 time codes at 24 a second, imports as a skin of 2 joints, root and tip, and one clip Lever 1 s long`, async () => {
  const world = must(w, 'a hub with the import kind\'s scene tool');
  const { glb, report } = await sceneDone(world, 'skin.usda');
  const skins = (Array.isArray(glb.json['skins']) ? glb.json['skins'] : []) as Line[];
  expect(skins.length, 'the .glb holds one skin').toBe(1);
  expect((skins[0]!['joints'] as number[]).map((j) => nodes(glb)[j]!['name']), 'its joints are root and tip').toEqual(SKIN_JOINTS.map((j) => j.split('/').pop()));
  const clips = (Array.isArray(report['clips']) ? report['clips'] : []) as Line[];
  console.log(`${AC[7]} report clips ${show(clips)}`);
  expect(clips.map((c) => c['name']), 'the report lists one clip, Lever').toEqual([SKIN_CLIP]);
  expect(Number(clips[0]!['end']) - Number(clips[0]!['start']), 'the clip is 1 s long').toBeCloseTo(1, 9);
  const animations = animationsOf(glb);
  expect(animations.map((a) => a['name']), 'the .glb holds one animation, Lever').toEqual([SKIN_CLIP]);
  const times = (animations[0]!['samplers'] as Line[]).flatMap((s) => accessor(glb, Number(s['input'])).map((v) => v[0]!));
  expect(Math.max(...times) - Math.min(...times), 'its samplers span 1 s').toBeCloseTo(1, 6);
}, TIMEOUT);

it(`${AC[7]} skin.usda at t = 0.5 s: the .glb's tip vertex, skinned by glTF's formula, stands within 1e-4 m of the file's own linear blend skinning at time code 12`, async () => {
  const world = must(w, 'a hub with the import kind\'s scene tool');
  const { glb } = await sceneDone(world, 'skin.usda');
  const want = fileTipAt(0.5);
  const got = must(skinnedHighestAt(glb, 0.5), 'the .glb\'s skinned tip vertex');
  console.log(`${AC[7]} the tip vertex ${show(got.vertex)} at 0.5 s: ${show(got.at)}, the file's pose ${show(want)}`);
  expect(near(got.at, want, 1e-4), `the tip at 0.5 s is ${show(got.at)}, the file's pose ${show(want)}`).toBe(true);
}, TIMEOUT);

it(`${AC[7]} planted drops-animation: the importer writing no animation leaves the bind pose at 0.5 s and fails the output check import.scene, naming the clip Lever`, async () => {
  const planted = must(await openWorld('drops-animation'), 'a hub planted drops-animation');
  await plantFails(planted, 'skin.usda', {}, [SKIN_CLIP]);
}, TIMEOUT);
