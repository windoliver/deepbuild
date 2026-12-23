import { DARK_SKY, ball, box, emitter, material, ortho, perspective, sceneDoc, type JsonObject, type Size } from '../178/helpers.ts';
import { writeJson, type Drawn } from '../2773/helpers.ts';

const drawnOf = (dir: string, name: string, doc: JsonObject, size: Size): Drawn => ({ doc: writeJson(dir, name, doc), size, assets: {} });
const sunFromBehindTheCamera: JsonObject = { kind: 'light.sun@1', params: { illuminance: Math.PI, color: [1, 1, 1], shadow: true, angle: 0 }, at: { rot: [0, 0, 0] } };

export const PANE_SIZE: Size = [64, 64];
export function redPaneBeforeAGlowingWall(dir: string, roughness: number): Drawn {
  return drawnOf(dir, `red-pane-${roughness}`, sceneDoc('red-pane', PANE_SIZE, {
    cam: ortho([0, 0, 2], [0, 0, 0], 0.5), sky: DARK_SKY, glow: emitter(1),
    red_glass: material({ base_color: [1, 0.1, 0.1, 1], metallic: 0, roughness, transmission: 1, ior: 1.3 }),
    glowing_wall: box([40, 40, 0.1], [0, 0, -0.55], 'glow'), red_pane: box([4, 4, 0.01], [0, 0, 0], 'red_glass'),
  }), PANE_SIZE);
}

export const WALL_SIZE: Size = [512, 512];
export function stoneWall(dir: string): Drawn {
  return drawnOf(dir, 'stone-wall', sceneDoc('stone-wall', WALL_SIZE, {
    cam: ortho([0, 0, 2], [0, 0, 0], 1.28), sky: DARK_SKY, sun: sunFromBehindTheCamera,
    stone: material({ base_color: [0.8, 0.8, 0.8, 1], metallic: 0, roughness: 0.8, specular_level: 0, pattern: 'stone_courses', pattern_scale: 1 }),
    stone_wall: box([3, 3, 0.1], [0, 0, -0.05], 'stone'),
  }), WALL_SIZE);
}

export const BALL_SIZE: Size = [512, 512];
export function brushedBall(dir: string): Drawn {
  return drawnOf(dir, 'brushed-ball', sceneDoc('brushed-ball', BALL_SIZE, {
    cam: ortho([0, 0, 4], [0, 0, 0], 1.28), sky: DARK_SKY, sun: sunFromBehindTheCamera,
    brushed: material({ base_color: [1, 1, 1, 1], metallic: 1, roughness: 0.2, anisotropy: { strength: 0.9, rotation: 30 } }),
    brushed_ball: { ...ball(1, [0, 0, 0], 'brushed'), at: { pos: [0, 0, 0], rot: [0, 0, 20] } },
  }), BALL_SIZE);
}

export function stageWithNoneOfTheThree(dir: string): Drawn {
  const size: Size = [96, 96];
  return drawnOf(dir, 'plain-stage', sceneDoc('plain-stage', size, {
    cam: perspective([0, 0.9, 2.4], [0, 0.2, 0], 40),
    sky: { kind: 'sky@1', params: { top: [0.3, 0.4, 0.6, 1], low: [0.2, 0.2, 0.2, 1], ambient_top: [0.3, 0.4, 0.6], ambient_low: [0.2, 0.2, 0.2] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 2, color: [1, 1, 1], shadow: true }, at: { rot: [-50, 30, 0] } },
    slate: material({ base_color: [0.5, 0.5, 0.5, 1], roughness: 0.6 }), gold: material({ base_color: [1, 0.78, 0.34, 1], metallic: 1, roughness: 0.5 }),
    lacquer: material({ base_color: [0.6, 0.08, 0.06, 1], roughness: 0.5, coat: 1 }), velvet: material({ base_color: [0.2, 0.1, 0.4, 1], roughness: 0.9, sheen: { weight: 1, roughness: 0.4 } }),
    stage: box([4, 0.1, 4], [0, -0.05, 0], 'slate'), gold_ball: ball(0.25, [-0.5, 0.25, 0], 'gold'),
    lacquer_box: box([0.35, 0.35, 0.35], [0.05, 0.175, -0.3], 'lacquer'), velvet_ball: ball(0.2, [0.5, 0.2, 0.1], 'velvet'),
  }), size);
}
