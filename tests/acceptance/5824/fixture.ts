import { look, scene, type JsonObject, type V3 } from '../458/views/rect/fixture.ts';

export { AT, FPS, FRAME, SEED, TARGET, VIEW, look, scene, type JsonObject, type JsonValue } from '../458/views/rect/fixture.ts';

export interface Fixture { what: string; doc: JsonObject; look: JsonObject }
export interface Feature extends Fixture { pass: string }

const WRITER_LAYER = 'main';

function withItems(doc: JsonObject, extra: Record<string, JsonObject>): JsonObject {
  const items = { ...(doc['items'] as JsonObject) };
  Object.entries(extra).forEach(([id, item], i) => {
    items[id] = { id, name: id, order: `b${String(i).padStart(3, '0')}`, layer: WRITER_LAYER, ...item };
  });
  return { ...doc, items };
}

function withMaterialOn(doc: JsonObject, part: string, material: string): JsonObject {
  const items = doc['items'] as JsonObject;
  return { ...doc, items: { ...items, [part]: { ...(items[part] as JsonObject), material } } };
}

const material = (params: JsonObject): JsonObject => ({ kind: 'material@1', params });
const box = (size: V3, pos: V3, of: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: of });

export const GLASS: Feature = {
  pass: 'scene3d.glass',
  what: 'a transmissive pane',
  doc: withItems(scene(), {
    glass: material({ base_color: [1, 1, 1, 1], roughness: 0.02, metallic: 0, transmission: 1, ior: 1.5 }),
    pane: box([1.2, 1.4, 0.04], [-1.4, 0.7, 2.2], 'glass'),
  }),
  look: look(),
};

export const SUBSURFACE: Feature = {
  pass: 'scene3d.subsurface_spread',
  what: 'a block of a subsurface material',
  doc: withItems(scene(), {
    wax: material({ base_color: [0.9, 0.8, 0.7, 1], roughness: 0.5, metallic: 0, subsurface: { weight: 1 } }),
    block: box([0.5, 0.9, 0.5], [1.5, 0.45, 1.8], 'wax'),
  }),
  look: look(),
};

export const MIRROR: Feature = {
  pass: 'scene3d.mirror',
  what: 'a mirror floor',
  doc: withMaterialOn(withItems(scene(), {
    polished: material({ base_color: [0.45, 0.44, 0.41, 1], roughness: 0.8, metallic: 0, mirror: { strength: 0.8, blur: 0, plane: 'floor' } }),
  }), 'floor', 'polished'),
  look: look(),
};

export const VOLUME: Feature = {
  pass: 'scene3d.volumes',
  what: 'a box of fog, a volume@1',
  doc: withItems(scene(), {
    haze: { kind: 'volume@1', params: { kind: 'fog', shape: 'box', size: [3, 2, 3], density: 0.3, edge: 0.5 }, at: { pos: [-1, 1, 1] } },
  }),
  look: look(),
};

export const FLARE: Feature = {
  pass: 'scene3d.flare',
  what: 'a flare effect',
  doc: withItems(scene(), {
    glare: { kind: 'effect@1', params: { kind: 'flare', flare: { from: { emissive: 2 }, ghosts: 4 } } },
  }),
  look: look(),
};

export const LOCAL_TONE: Feature = {
  pass: 'scene3d.local_tone',
  what: "the look's local tone map",
  doc: scene(),
  look: look({ local: { strength: 0.5 } }),
};

export const FEATURES: readonly Feature[] = [GLASS, SUBSURFACE, MIRROR, VOLUME, FLARE, LOCAL_TONE];

export const PLAIN: Fixture = { what: "#458's fixture with no such feature", doc: scene(), look: look() };
