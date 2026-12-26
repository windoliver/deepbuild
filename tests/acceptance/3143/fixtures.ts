import { DARK_SKY, box, emitter, material, ortho, sceneDoc, type JsonObject, type Size } from '../178/helpers.ts';
import { writeJson, type Drawn } from '../2773/helpers.ts';

export const FRAME: Size = [512, 512];
export type Pane = 'thin_wall' | 'slab';
export type Disk = 'behind_the_pane' | 'mirrored_in_the_pane';
export interface Brush { strength: number; rotation?: number }

const PANES: Record<Pane, JsonObject> = {
  thin_wall: { kind: 'surface@1', params: { fn: { x: 'u', y: 'v', z: '0' }, u: [-0.5, 0.5], v: [-0.5, 0.5], max: [16, 16] }, at: { pos: [0, 0, 0] }, material: 'glass' },
  slab: { kind: 'slab@1', params: { size: [1, 1, 0.002], uv0: { planar: { axis: 'z' } } }, at: { pos: [0, -0.5, 0] }, material: 'glass' },
};
const DISK_CENTER: Record<Disk, number> = { behind_the_pane: -2.001, mirrored_in_the_pane: 2.001 };
const frosted: JsonObject = { base_color: [1, 1, 1, 1], metallic: 0, roughness: 0.3, transmission: 1, ior: 1.5 };

export function paneAndGlowingDisk(dir: string, pane: Pane, brush: Brush, disk: Disk = 'behind_the_pane'): Drawn {
  const id = `${pane}_${disk}_strength_${brush.strength}_rotation_${brush.rotation ?? 0}`.replaceAll('.', '_');
  const doc = sceneDoc(id, FRAME, {
    cam: ortho([0, 0, 2], [0, 0, 0], 1), sky: DARK_SKY, glow: emitter(1),
    glass: material({ ...frosted, anisotropy: { strength: brush.strength, rotation: brush.rotation ?? 0 } }), pane: PANES[pane],
    disk: { kind: 'mark.cylinder@1', params: { size: [0.1, 0.002, 0.1] }, at: { pos: [0, 0, DISK_CENTER[disk]], rot: [90, 0, 0] }, material: 'glow' },
  });
  return { doc: writeJson(dir, id, doc), size: FRAME, assets: {} };
}

export function frostedPaneBeforeBrushedMetal(dir: string): Drawn {
  const size: Size = [128, 128];
  const doc = sceneDoc('frosted_pane_before_brushed_metal', size, {
    cam: ortho([0, 0, 2], [0, 0, 0], 1.2), sky: DARK_SKY, sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: true }, at: { rot: [-30, 20, 0] } },
    glass: material(frosted), brushed: material({ base_color: [0.9, 0.7, 0.4, 1], metallic: 1, roughness: 0.3, anisotropy: { strength: 0.8, rotation: 30 } }),
    metal_plate: box([1, 1, 0.1], [0, 0, -0.5], 'brushed'), frosted_pane: box([0.5, 0.5, 0.01], [0.2, 0, 0], 'glass'),
  });
  return { doc: writeJson(dir, 'frosted_pane_before_brushed_metal', doc), size, assets: {} };
}
