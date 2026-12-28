import { describe, expect, it } from 'vitest';
import { failsNaming, none, useDir, useShow } from '../433/helpers.ts';
import {
  PACK_AT, PICTURE, SLOW, boardDoc, boundsPath, boxMiss, boxOf, boxProblems, cornersOf, cornersPath, fmtPoint, putPicture, showAll,
  type Box, type JsonObject, type Planted, type Shown, type V2,
} from './helpers.ts';

const bin = useShow();
const dir = useDir();

const TURNED = 'sprite.sprite';
const LOCAL = 'local.sprite';
const TURNED_BOX: Box = [78, -4, 142, 124];
const TURNED_CORNERS: V2[] = [[142, -4], [142, 124], [78, 124], [78, -4]];
const LOCAL_BOX: Box = [68, 34, 132, 66];
const LOCAL_CORNERS: V2[] = [[68, 34], [132, 34], [132, 66], [68, 66]];
const CORNER_NAMES = ['top-left', 'top-right', 'bottom-right', 'bottom-left'] as const;

function items(texture: string): Record<string, JsonObject> {
  const picture = { texture, texture_size: [PICTURE.w, PICTURE.h] };
  return {
    root: { kind: 'Node2D', params: { position: [10, 10] } },
    sprite: { kind: 'Sprite2D', parent: 'root', params: { ...picture, position: [100, 50], rotation: 1.5708, scale: [2, 2] } },
    local: { kind: 'Sprite2D', params: { ...picture, position: [100, 50] } },
  };
}

async function shownSprites(planted?: Planted): Promise<Shown> {
  const texture = await putPicture(dir());
  const doc = boardDoc('A turned, scaled Sprite2D under a Node2D', [400, 300], items(texture), [PACK_AT], texture);
  const paths = [TURNED, LOCAL].flatMap((id) => [boundsPath(id), cornersPath(id)]);
  return showAll(bin(), dir(), [{ title: 'the sprite document', doc, paths }], planted)[0]!;
}

function cornerProblems(s: Shown, what: string, id: string, want: V2[]): string[] {
  const { corners, problem } = cornersOf(s, id);
  if (!corners) return [`${what}: ${problem!}`];
  return want.flatMap((w, i) => {
    const c = corners[i]!;
    const off = Math.max(Math.abs(c[0] - w[0]), Math.abs(c[1] - w[1]));
    return off <= 0.5 ? [] : [`${what}: ${id}'s ${CORNER_NAMES[i]} texel corner lands at ${fmtPoint(c)} u, not ${fmtPoint(w)} u within 0.5 u`];
  });
}

const TURNED_WHAT = 'Sprite2D `sprite` (64 × 32 px at (100, 50), 1.5708 rad, scale 2, under a Node2D at (10, 10))';
const LOCAL_WHAT = 'Sprite2D `local` (64 × 32 px at (100, 50), centred, unturned)';

function spriteProblems(s: Shown): string[] {
  return [
    ...boxProblems(s, TURNED_WHAT, TURNED, TURNED_BOX, 0.5),
    ...cornerProblems(s, TURNED_WHAT, TURNED, TURNED_CORNERS),
    ...boxProblems(s, LOCAL_WHAT, LOCAL, LOCAL_BOX, 0.5),
    ...cornerProblems(s, LOCAL_WHAT, LOCAL, LOCAL_CORNERS),
  ];
}

describe('#2038.7d380e5b the sprite word turned, scaled and parented', () => {
  it('#2038.7d380e5b the Sprite2D word draws its 64 × 32 picture over x 78..142 u and y -4..124 u within 0.5 u, its top-left texel at (142, -4) and every corner in the picture\'s own order', async () => {
    none(spriteProblems(await shownSprites()), 'the sprite word');
  }, SLOW);

  it('#2038.7d380e5b the planted scene2d_angle_as_written misses the turned bounds by more than 30 u and fails, naming the word', async () => {
    const s = await shownSprites('scene2d_angle_as_written');
    const problems = spriteProblems(s);
    failsNaming(problems, ['Sprite2D', TURNED], 'the planted scene2d_angle_as_written');
    const { box } = boxOf(s, TURNED);
    expect(box, `the twin's turned sprite has bounds: ${problems.join(' | ')}`).toBeDefined();
    expect(boxMiss(box!, TURNED_BOX), 'the angle copied as written misses the turned bounds by more than 30 u').toBeGreaterThan(30);
  }, SLOW);

  it('#2038.7d380e5b the planted scene2d_top_left_at_position misses by half the picture\'s size and fails, naming the word', async () => {
    const s = await shownSprites('scene2d_top_left_at_position');
    const problems = spriteProblems(s);
    failsNaming(problems, ['Sprite2D', LOCAL], 'the planted scene2d_top_left_at_position');
    const { box } = boxOf(s, LOCAL);
    expect(box, `the twin's unturned sprite has bounds: ${problems.join(' | ')}`).toBeDefined();
    const shift = [box![0] - LOCAL_BOX[0], box![1] - LOCAL_BOX[1]];
    expect(shift.map((v) => Math.round(v)), 'the unturned picture moves by half its size, (32, 16) u').toEqual([PICTURE.w / 2, PICTURE.h / 2]);
  }, SLOW);
});
