export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const DROP_WORLD = 'drop';
export const COUNT = 400;
export const ID0 = 1000;

const ids: number[] = Array.from({ length: COUNT }, (_, j) => ID0 + j);
const pos = (side: number, j: number): number[] => [(j % 20) - 9.5, 1 + (3 * j) / 64, side * (1.5 + Math.floor(j / 20))];
const shapes = (shape: string): JsonObject[] => [{ shape, contact_material: 'block' }];

export function dropScene(span: string): JsonObject {
  const drop: JsonObject = {
    kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, -9.81, 0], seed: 1921, mode: 'dynamic',
    capacity: { bodies: 2 * COUNT + 1, shapes: 2 * COUNT + 1, joints: 0, contacts: 8192, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { ground: { friction: 0.6, restitution: 0 }, block: { friction: 0.5, restitution: 0, density: 500 } },
    shapes: { plane: { kind: 'plane', normal: [0, 1, 0] }, cube: { kind: 'box', half: [0.25, 0.25, 0.25] }, bead: { kind: 'sphere', radius: 0.25 } },
    bodies: {
      ground: { kind: 'static', shapes: [{ shape: 'plane', contact_material: 'ground' }] },
      boxes: { kind: 'dynamic', each: 'boxes', shapes: shapes('cube') },
      balls: { kind: 'dynamic', each: 'balls', shapes: shapes('bead') },
    },
    outputs: {
      boxes: { from: 'boxes#*', read: 'pose', to: 'items/boxes' },
      balls: { from: 'balls#*', read: 'pose', to: 'items/balls' },
    },
  };
  const column = (of: string, side: number): JsonObject => ({ of: [of], ids, pos: ids.map((_, j) => pos(side, j)), rot: ids.map(() => [0, 0, 0, 1]) });
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 15, 70], target: [0, 8, 0], fov: 50, near: 0.5, far: 500 } },
    sun: { kind: 'light.sun@1', params: { illuminance: Math.PI, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 30, 0] } },
    box_mat: { kind: 'material@1', params: { base_color: [0.8, 0.45, 0.2, 1], roughness: 0.7 } },
    ball_mat: { kind: 'material@1', params: { base_color: [0.2, 0.45, 0.8, 1], roughness: 0.4 } },
    cube: { kind: 'mark.box@1', params: { size: [0.5, 0.5, 0.5] }, material: 'box_mat', visible: false },
    bead: { kind: 'mark.sphere@1', params: { size: [0.5, 0.5, 0.5] }, material: 'ball_mat', visible: false },
    boxes: { kind: 'instance@1', params: column('cube', -1) },
    balls: { kind: 'instance@1', params: column('bead', 1) },
  };
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([id, item], order) => {
    withIds[id] = { id, name: id, order: `a${String(order).padStart(3, '0')}`, ...item };
  });
  return {
    format: 1, profile: 'scene', title: 'Drop', description: 'Drop: #1921 acceptance fixture, baked as play bakes it for #4305.', size: [640, 360], camera: 'cam',
    transport: { span, frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1' } }, worlds: { [DROP_WORLD]: drop }, items: withIds,
  };
}
