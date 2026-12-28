import { beforeAll, expect, it } from 'vitest';
import { nodes } from '../517/scene/gltf.ts';
import {
  AC, TIMEOUT, eulerXyzMatrix, importedStage, inZUpFrame, linearOf, must, openWorld, planeExtent, plantRejected, sameAt5, show, skinnedPoints, translationOf, worldAt, yUpToZUp, zUpToYUp,
  type Glb, type Line, type World,
} from './helpers.ts';
import { SIDES_CLIP, SIDES_JOINTS, SIDES_RATE, XFORM_CHILD_PATH, XFORM_CLIP, XFORM_PATH, XFORM_RATE, sideCorners, sidePath, sidesUsda, xformAnimationUsda } from './stages.ts';

const UPSTREAM_SIDES: Record<number, { dims: number[]; turn: number }[]> = {
  1: [{ dims: [0.5, 0, 0.5], turn: 0 }, { dims: [0.5, 0, 0.5], turn: 0 }],
  5: [{ dims: [0.25, 0, 0.25], turn: 1.5708 }, { dims: [1, 0, 1], turn: 1.5708 }],
};
const UPSTREAM_XFORM: Record<number, { xform: number[]; child: number[]; childEuler: number[] }> = {
  1: { xform: [0, -2, 0], child: [0, -2, 1], childEuler: [0, 0, 0] },
  5: { xform: [3, -2, 0], child: [3, -2, 1], childEuler: [0, 1.5708, 0] },
};
const almostEqual5 = (a: number, b: number): boolean => Math.round((a - b) * 1e5) === 0;

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);

const listOf = (g: Glb, key: string): Line[] => (Array.isArray(g.json[key]) ? g.json[key] : []) as Line[];

function sidesFailures(g: Glb): string[] {
  const failures: string[] = [];
  const skins = listOf(g, 'skins');
  const joints = skins.map((s) => (s['joints'] as number[]).map((j) => nodes(g)[j]?.['name']));
  if (show(joints) !== show([SIDES_JOINTS])) failures.push(`the .glb's skins hold joints ${show(joints)}, where upstream's armature keeps its bones ${show(SIDES_JOINTS)}`);
  if (listOf(g, 'animations').length !== 1) failures.push(`the .glb holds ${listOf(g, 'animations').length} animations, where upstream's armature keeps its one action`);
  for (const [frame, sides] of Object.entries(UPSTREAM_SIDES)) {
    sides.forEach((want, j) => {
      const corners = skinnedPoints(g, sidePath(j), Number(frame) / SIDES_RATE, sideCorners(j).map(zUpToYUp));
      if (typeof corners === 'string') { failures.push(corners); return; }
      const got = planeExtent(corners.map(yUpToZUp));
      if (!sameAt5(got.dims, want.dims)) failures.push(`at frame ${frame} ${SIDES_JOINTS[j]}'s dimensions are ${show(got.dims)}, upstream's ${show(want.dims)}`);
      if (!almostEqual5(got.turn, want.turn)) failures.push(`at frame ${frame} ${SIDES_JOINTS[j]} is turned ${got.turn} about the up axis, upstream's ${want.turn}`);
    });
  }
  return failures;
}

function xformFailures(g: Glb): string[] {
  const failures: string[] = [];
  for (const [frame, want] of Object.entries(UPSTREAM_XFORM)) {
    const seconds = Number(frame) / XFORM_RATE;
    const xform = worldAt(g, XFORM_PATH, seconds);
    const child = worldAt(g, XFORM_CHILD_PATH, seconds);
    if (typeof xform === 'string' || typeof child === 'string') { failures.push([xform, child].filter((m) => typeof m === 'string').join('; ')); continue; }
    const at = translationOf(inZUpFrame(xform));
    const childAt = translationOf(inZUpFrame(child));
    const turn = linearOf(inZUpFrame(child));
    if (!sameAt5(at, want.xform)) failures.push(`at frame ${frame} cube_anim_xform stands at ${show(at)}, upstream's ${show(want.xform)}`);
    if (!sameAt5(childAt, want.child)) failures.push(`at frame ${frame} cube_anim_child_mesh stands at ${show(childAt)}, upstream's ${show(want.child)}`);
    if (!sameAt5(turn, linearOf(eulerXyzMatrix(want.childEuler)))) failures.push(`at frame ${frame} cube_anim_child_mesh's world rotation is ${show(turn)}, not upstream's XYZ euler ${show(want.childEuler)}`);
  }
  return failures;
}

it(`${AC[7]} the upstream 3D suite's animation case, its second armature re-expressed as a skinned stage of 2 joints side_a and side_b: imports as a skin of the 2 joints and one clip, each side's plane at frames 1 and 5 with upstream's dimensions and turn about the up axis; a planted drops-animation importer is rejected, naming the clip`, async () => {
  const world = must(w, 'a hub with the import kind\'s scene tool');
  const { glb } = await importedStage(world, 'armature-sides.usda', sidesUsda());
  const failures = sidesFailures(glb);
  failures.push(...(await plantRejected('drops-animation', 'armature-sides.usda', sidesUsda(), new RegExp(SIDES_CLIP), sidesFailures)));
  expect(failures, 'the armature, its bones and their animated values at frames 1 and 5').toEqual([]);
}, TIMEOUT);

it(`${AC[7]} the upstream 3D suite's animation case, its transform animation re-expressed as a stage: cube_anim_xform and its child cube_anim_child_mesh stand where upstream's frames 1 and 5 put them, the child turned 1.5708 about y at frame 5; a planted drops-animation importer is rejected, naming the clip`, async () => {
  const world = must(w, 'a hub with the import kind\'s scene tool');
  const { glb } = await importedStage(world, 'xform-animation.usda', xformAnimationUsda());
  const failures = xformFailures(glb);
  failures.push(...(await plantRejected('drops-animation', 'xform-animation.usda', xformAnimationUsda(), new RegExp(XFORM_CLIP), xformFailures)));
  expect(failures, 'the animated transforms at frames 1 and 5').toEqual([]);
}, TIMEOUT);
