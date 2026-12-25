import { DARK_SKY, material, ortho, sceneDoc, type JsonObject, type Size } from '../178/helpers.ts';
import { writeJson, type Drawn } from '../2773/helpers.ts';

type Suns = Record<string, JsonObject>;
const degrees = (radians: number): number => (radians * 180) / Math.PI;
const sun = (illuminance: number, up: number, turn: number): JsonObject =>
  ({ kind: 'light.sun@1', params: { illuminance, color: [1, 1, 1], shadow: false, angle: 0 }, at: { rot: [-degrees(up), degrees(turn), 0] } });
const COUNT = 24;
const GOLDEN_ANGLE = 2.399963;
export const SUNS_ALL_ROUND: Suns = Object.fromEntries(Array.from({ length: COUNT }, (_, i) =>
  [`sun_${i}`, sun((4 * Math.PI) / COUNT, Math.asin(1 - (2 * (i + 0.5)) / COUNT), i * GOLDEN_ANGLE)]));
export const SUN_BEHIND_THE_CAMERA: Suns = { sun: sun(Math.PI, 0, 0) };

const brushed = (roughness: number, strength: number): JsonObject => ({ roughness, anisotropy: { strength, rotation: 30 } });
const SURFACES = {
  round_ball: { roughness: 0.25 }, brushed_ball_r010: brushed(0.1, 0.85), brushed_ball_r025: brushed(0.25, 0.85), brushed_ball_r040: brushed(0.4, 0.9),
};
export type Ball = keyof typeof SURFACES;
export const BALL_SIZE: Size = [96, 96];
export function whiteMetalBall(dir: string, ball: Ball, suns: Suns): Drawn {
  const doc = sceneDoc(ball, BALL_SIZE, {
    cam: ortho([0, 0, 5], [0, 0, 0], 1.4), sky: DARK_SKY, ...suns,
    white_metal: material({ base_color: [1, 1, 1, 1], metallic: 1, ...SURFACES[ball] }),
    [ball]: { kind: 'ball@1', params: { radius: 1, segments: 128 }, at: { pos: [0, 0, 0] }, material: 'white_metal' },
  });
  return { doc: writeJson(dir, ball, doc), size: BALL_SIZE, assets: {} };
}
