import { DARK_SKY, ball, box, matte, ortho, sceneDoc, type JsonObject, type Size, type V3 } from '../178/helpers.ts';
import { writeJson, type Drawn } from '../2773/helpers.ts';

export type Sun = 'first_sun' | 'second_sun';
const drawnOf = (dir: string, name: string, doc: JsonObject, size: Size): Drawn => ({ doc: writeJson(dir, name, doc), size, assets: {} });
const sun = (rot: V3, color: V3): JsonObject => ({ kind: 'light.sun@1', params: { illuminance: Math.PI, color, shadow: true, angle: 0 }, at: { rot } });
const WHITE: V3 = [1, 1, 1];

export const BALL_SIZE: Size = [48, 48];
const SUNS_ON_THE_BALL: Record<Sun, JsonObject> = { first_sun: sun([-30, 0, 0], WHITE), second_sun: sun([30, 60, 0], WHITE) };
export function whiteBall(dir: string, suns: readonly Sun[]): Drawn {
  return drawnOf(dir, `white-ball-${suns.join('-')}`, sceneDoc('white-ball', BALL_SIZE, {
    cam: ortho([0, 0, 4], [0, 0, 0], 1.4), sky: DARK_SKY, ...Object.fromEntries(suns.map((id) => [id, SUNS_ON_THE_BALL[id]])),
    white: matte(WHITE), white_ball: ball(1, [0, 0, 0], 'white'),
  }), BALL_SIZE);
}

export const POST_SIZE: Size = [128, 128];
const FLOOR_ALBEDO = 0.7;
export const ONE_SUN_ON_THE_OPEN_FLOOR = FLOOR_ALBEDO * Math.SQRT1_2;
export function postBetweenTwoSuns(dir: string): Drawn {
  return drawnOf(dir, 'post-between-two-suns', sceneDoc('post-between-two-suns', POST_SIZE, {
    cam: ortho([0, 0, 5], [0, 0, 0], 2), sky: DARK_SKY, first_sun: sun([0, 45, 0], [1, 0, 0]), second_sun: sun([0, -45, 0], [0, 1, 0]),
    grey: matte([FLOOR_ALBEDO, FLOOR_ALBEDO, FLOOR_ALBEDO]), black: matte([0, 0, 0]),
    floor: box([6, 6, 0.1], [0, 0, -0.05], 'grey'), post: box([0.3, 0.3, 2], [0, 0, 1], 'black'),
  }), POST_SIZE);
}
