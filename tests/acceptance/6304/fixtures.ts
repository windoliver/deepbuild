import { DARK_SKY, ball, box, emitter, material, ortho, sceneDoc, type JsonObject, type Size } from '../178/helpers.ts';
import { writeJson, type Drawn } from '../2773/helpers.ts';

export const FRAME: Size = [64, 64];
export type Side = 'front' | 'back';

function glassBeforeAGlowingWall(dir: string, name: string, part: Record<string, JsonObject>): Drawn {
  const doc = sceneDoc(name, FRAME, {
    cam: ortho([0, 0, 2], [0, 0, 0], 0.5), sky: DARK_SKY, glow: emitter(1),
    tinted: material({ base_color: [1, 0.5, 0.25, 1], metallic: 0, roughness: 0, transmission: 1 }),
    glowing_wall: box([40, 40, 0.1], [0, 0, -0.55], 'glow'), ...part,
  });
  return { doc: writeJson(dir, name, doc), size: FRAME, assets: {} };
}
const flatSquare: JsonObject = { fn: { x: 'u', y: 'v', z: '0' }, u: [-0.5, 0.5], v: [-0.5, 0.5], max: [16, 16] };
export const glassSheet = (dir: string, seenFrom: Side): Drawn => glassBeforeAGlowingWall(dir, `glass-sheet-from-its-${seenFrom}`, {
  glass_sheet: { kind: 'surface@1', params: flatSquare, at: { pos: [0, 0, 0], rot: [0, seenFrom === 'front' ? 0 : 180, 0] }, material: 'tinted' },
});
export const closedPane = (dir: string): Drawn => glassBeforeAGlowingWall(dir, 'closed-pane', { closed_pane: box([1, 1, 0.01], [0, 0, 0], 'tinted') });
export const glassBall = (dir: string): Drawn => glassBeforeAGlowingWall(dir, 'glass-ball', { glass_ball: ball(0.2, [0, 0, 0], 'tinted') });
