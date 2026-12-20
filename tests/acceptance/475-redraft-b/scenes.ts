import { DARK_SKY, box, material, materialOp, matte, meshAssets, orthoDown, sceneDoc, sun, writeAsset, writeJson, type JsonObject } from '../475/helpers.ts';
import { gridGlb } from '../475/meshes.ts';
import type { OrthoView, V3 } from '../475/reference.ts';

export const RHO = 0.8;
const CAMERA_HEIGHT = 0.5;
const PLATE_HEIGHT = 1;

export const STRIPED = {
  view: { target: [0, 0, 0], width: 1.4, size: [560, 560] } as OrthoView,
  screenView: { target: [2.5, 0, 0], width: 1.4, size: [560, 560] } as OrthoView,
  stripeCentres: [-0.3125, -0.0625, 0.1875, 0.4375],
  gapCentres: [-0.1875, 0.0625, 0.3125],
  stripeWidth: 0.125,
  rows: [-0.25, 0, 0.25],
  openSun: [[0.62, -0.25], [0.62, 0], [0.62, 0.25]] as [number, number][],
  screenPlateAt: [2.5, 0, PLATE_HEIGHT] as V3,
};

export const PANE = {
  view: { target: [0, 0, 0], width: 0.75, size: [500, 200] } as OrthoView,
  cells: [100, 50] as [number, number],
  transmittance: 0.5,
};

export interface Scene { doc: string; assets: Record<string, string> }

const plateItem = (sha: string, pos: V3, materialId: string): JsonObject =>
  ({ kind: 'mesh.asset@1', params: { sha256: sha, node: 0 }, at: { pos }, material: materialId });

const discardWhereFourUBelowHalf = (about: string, uv: JsonObject): JsonObject => materialOp(about, {
  uv,
  s: { op: 'split@1', args: { x: 'uv', pick: 'x' } },
  u: { op: 'clamp@1', args: { x: 's', lo: 0, hi: 1 } },
  k: { op: 'mul@1', args: { a: 'u', b: 4 } },
  f: { op: 'fract@1', args: { x: 'k' } },
  g: { op: 'lt@1', args: { a: 'f', b: 0.5 } },
  d: { op: 'discard_if@1', args: { cond: 'g' } },
  c: { op: 'const@1', args: { value: [RHO, RHO, RHO], type: 'vec3' } },
}, { base_color: 'c' });

export function stripedPlates(out: string, withScreenPlate: boolean, view: OrthoView = STRIPED.view): Scene {
  const plate = writeAsset(out, gridGlb([4, 4], [1, 1]));
  const items: Record<string, JsonObject> = {
    cam: orthoDown(view.target, view.width, CAMERA_HEIGHT),
    sky: DARK_SKY,
    grey: matte(RHO),
    by_uv: discardWhereFourUBelowHalf('Gone where fract(4 × uv0.u) < 0.5.', { op: 'uv0@1', args: {} }),
    by_uv_mat: material({ base_color: [RHO, RHO, RHO, 1], roughness: 1, specular_level: 0, double_sided: true, op: 'by_uv' }),
    floor: box([6, 3, 0.1], [1, 0, -0.05], { material: 'grey' }),
    stripe_plate: plateItem(plate.sha, [0, 0, PLATE_HEIGHT], 'by_uv_mat'),
    sun: sun(Math.PI, [0, 0, 0]),
  };
  if (withScreenPlate) {
    items['by_screen'] = discardWhereFourUBelowHalf('Gone where fract(4 × screen_uv.x) < 0.5.', { op: 'screen_uv@1', args: {} });
    items['by_screen_mat'] = material({ base_color: [RHO, RHO, RHO, 1], roughness: 1, specular_level: 0, double_sided: true, op: 'by_screen' });
    items['screen_plate'] = plateItem(plate.sha, STRIPED.screenPlateAt, 'by_screen_mat');
  }
  const name = withScreenPlate ? 'striped-and-screen-plates' : 'striped-plate';
  const doc = sceneDoc(name, view.size, items, {
    light_policy: { rays: 'auto', effects: ['shadows'] },
    assets: meshAssets(withScreenPlate ? { stripe_plate: plate.sha, screen_plate: plate.sha } : { stripe_plate: plate.sha }),
  });
  return { doc: writeJson(out, `${name}-${view.target.join('_')}`, doc), assets: { [plate.sha]: plate.path } };
}

export function paneOverFloor(out: string, withPane: boolean): Scene {
  const pane = writeAsset(out, gridGlb(PANE.cells, [1, 1]));
  const t = PANE.transmittance;
  const items: Record<string, JsonObject> = {
    cam: orthoDown(PANE.view.target, PANE.view.width, CAMERA_HEIGHT),
    sky: DARK_SKY,
    grey: matte(RHO),
    glass: material({ base_color: [t, t, t, 1], roughness: 0.05, transmission: 1, ior: 1.5, double_sided: true, shadow: 'colored' }),
    floor: box([3, 3, 0.1], [0, 0, -0.05], { material: 'grey' }),
    sun: sun(Math.PI, [0, 0, 0]),
  };
  if (withPane) items['pane'] = plateItem(pane.sha, [0, 0, PLATE_HEIGHT], 'glass');
  const name = withPane ? 'pane' : 'no-pane';
  const doc = sceneDoc(name, PANE.view.size, items, {
    light_policy: { rays: 'auto', effects: ['shadows'], per_sample: { shadow: 1 } },
    ...(withPane ? { assets: meshAssets({ pane: pane.sha }) } : {}),
  });
  return { doc: writeJson(out, name, doc), assets: withPane ? { [pane.sha]: pane.path } : {} };
}
