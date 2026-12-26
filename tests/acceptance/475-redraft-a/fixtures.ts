import { DARK_SKY, box, material, materialOp, matte, meshAssets, orthoDown, sceneDoc, sun, writeAsset, writeJson, type JsonObject } from '../475/helpers.ts';
import { gridGlb } from '../475/meshes.ts';
import type { OrthoView, V3 } from '../475/reference.ts';

export interface Drawn { doc: string; assets: Record<string, string> }

const RHO = 0.8;
const SUN_LUX = Math.PI;
const SHADOW_RAYS = { rays: 'auto', effects: ['shadows'], per_sample: { shadow: 1 } };

const plainMesh = (sha: string, pos: V3, materialId: string): JsonObject =>
  ({ kind: 'mesh.asset@1', params: { sha256: sha }, at: { pos }, material: materialId });

const discardWhereFractOfFourU = (about: string, uvStep: JsonObject): JsonObject => materialOp(about, {
  uv: uvStep,
  u: { op: 'split@1', args: { x: 'uv', pick: 'x' } },
  unit_u: { op: 'clamp@1', args: { x: 'u', lo: 0, hi: 1 } },
  four_u: { op: 'mul@1', args: { a: 'unit_u', b: 4 } },
  f: { op: 'fract@1', args: { x: 'four_u' } },
  gone: { op: 'lt@1', args: { a: 'f', b: 0.5 } },
  d: { op: 'discard_if@1', args: { cond: 'gone' } },
  c: { op: 'const@1', args: { value: [RHO, RHO, RHO], type: 'vec3' } },
}, { base_color: 'c' });

export const PLATE = {
  view: { target: [0, 0, 0], width: 1.8, size: [720, 480] } as OrthoView,
  height: 1,
  stripeCentres: [-0.3125, -0.0625, 0.1875, 0.4375],
  gapCentres: [-0.1875, 0.0625, 0.3125],
  stripeWidth: 0.125,
  rows: [-0.25, 0, 0.25],
  openFloor: [0.75, 0] as [number, number],
  scanFrom: -0.6,
  scanTo: 0.6,
};

export function stripedPlateDoc(out: string, screenPlate: boolean): Drawn {
  const plate = writeAsset(out, gridGlb([4, 4], [1, 1]));
  const items: Record<string, JsonObject> = {
    cam: orthoDown(PLATE.view.target, PLATE.view.width, 0.5), sky: DARK_SKY, floor_mat: matte(RHO),
    by_uv: discardWhereFractOfFourU('Gone where fract(4 × u) < 0.5.', { op: 'uv0@1', args: {} }),
    by_uv_mat: material({ base_color: [RHO, RHO, RHO, 1], roughness: 1, specular_level: 0, op: 'by_uv' }),
    floor: box([8, 4, 0.1], [1.5, 0, -0.05], { material: 'floor_mat' }),
    stripe_plate: plainMesh(plate.sha, [0, 0, PLATE.height], 'by_uv_mat'),
    sun: sun(SUN_LUX, [0, 0, 0]),
  };
  if (screenPlate) {
    items['by_screen'] = discardWhereFractOfFourU('Gone where fract(4 × screen_uv.x) < 0.5.', { op: 'screen_uv@1', args: {} });
    items['by_screen_mat'] = material({ base_color: [RHO, RHO, RHO, 1], roughness: 1, specular_level: 0, op: 'by_screen' });
    items['screen_plate'] = plainMesh(plate.sha, [3, 0, PLATE.height], 'by_screen_mat');
  }
  const name = screenPlate ? 'uv-and-screen-plates' : 'uv-plate';
  const doc = sceneDoc(name, PLATE.view.size, items, {
    light_policy: SHADOW_RAYS,
    assets: meshAssets(screenPlate ? { stripe_plate: plate.sha, screen_plate: plate.sha } : { stripe_plate: plate.sha }),
  });
  return { doc: writeJson(out, name, doc), assets: { [plate.sha]: plate.path } };
}

export const PANE = {
  cells: [100, 50] as [number, number],
  transmittance: 0.5,
  view: { target: [0, 0, 0], width: 0.75, size: [500, 200] } as OrthoView,
};

export function paneDoc(out: string, withPane: boolean): Drawn {
  const pane = writeAsset(out, gridGlb(PANE.cells, [1, 1]));
  const t = PANE.transmittance;
  const items: Record<string, JsonObject> = {
    cam: orthoDown(PANE.view.target, PANE.view.width, 0.5), sky: DARK_SKY, floor_mat: matte(RHO),
    glass: material({ base_color: [t, t, t, 1], roughness: 0.05, transmission: 1, ior: 1.5, shadow: 'colored' }),
    floor: box([4, 4, 0.1], [0, 0, -0.05], { material: 'floor_mat' }),
    ...(withPane ? { pane: plainMesh(pane.sha, [0, 0, 1], 'glass') } : {}),
    sun: sun(SUN_LUX, [0, 0, 0]),
  };
  const name = withPane ? 'pane' : 'no-pane';
  const doc = sceneDoc(name, PANE.view.size, items, {
    light_policy: SHADOW_RAYS,
    ...(withPane ? { assets: meshAssets({ pane: pane.sha }) } : {}),
  });
  return { doc: writeJson(out, name, doc), assets: withPane ? { [pane.sha]: pane.path } : {} };
}
