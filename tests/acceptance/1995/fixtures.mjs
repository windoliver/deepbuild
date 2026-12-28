import { Gltf, ktx2, png, rgbaPng } from './helpers.mjs';

export const TRIANGLE = [[0, 0, 0], [1, 0, 0], [0, 1, 0]];
export const TRIANGLE_NORMALS = [[0, 0, 1], [0.6, 0, 0.8], [0, 0.6, 0.8]];
export const POINTS = [[0, 0, 1], [1, 1, 1]];
export const POINT_NORMALS = [[1, 0, 0], [0, 1, 0]];
export const UNKNOWN = { node: 'ACME_node_marker', texture: 'ACME_texture_marker', root: 'ACME_root_marker' };

function triangle(file, more = {}) {
  return { attributes: { POSITION: file.bounded(TRIANGLE), NORMAL: file.floats(TRIANGLE_NORMALS), ...more }, mode: 4 };
}

const uv = (file) => file.floats([[0, 0], [1, 0], [0, 1]]);
const colors = (file, c) => file.floats([c, c, c]);

function plain(build) {
  const file = new Gltf();
  const doc = build(file);
  return { glb: file.glb(doc), doc };
}

function skinned(file, sets) {
  const attributes = { JOINTS_0: file.bytes([[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), WEIGHTS_0: file.floats([[1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0]]) };
  if (sets === 2) {
    attributes.JOINTS_1 = file.bytes([[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
    attributes.WEIGHTS_1 = file.floats([[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  }
  return {
    meshes: [{ primitives: [triangle(file, attributes)] }],
    nodes: [{ mesh: 0, skin: 0 }, { name: 'bone' }],
    skins: [{ joints: [1] }],
    scenes: [{ nodes: [0, 1] }],
  };
}

export const INVENTORY = [
  {
    name: 'a camera', special: {},
    ...plain((file) => ({ meshes: [{ primitives: [triangle(file)] }], cameras: [{ type: 'perspective', perspective: { yfov: 0.8, znear: 0.1, zfar: 100 } }], nodes: [{ mesh: 0 }, { camera: 0 }], scenes: [{ nodes: [0, 1] }] })),
  },
  {
    name: 'a light', special: {},
    ...plain((file) => ({
      extensionsUsed: ['KHR_lights_punctual'], extensions: { KHR_lights_punctual: { lights: [{ type: 'point', intensity: 1, color: [1, 1, 1] }] } },
      meshes: [{ primitives: [triangle(file)] }], nodes: [{ mesh: 0 }, { extensions: { KHR_lights_punctual: { light: 0 } } }], scenes: [{ nodes: [0, 1] }],
    })),
  },
  { name: 'a skin', special: {}, ...plain((file) => skinned(file, 1)) },
  {
    name: 'an animation of 2 channels', special: {},
    ...plain((file) => {
      const times = file.floats([[0], [1]], { min: [0], max: [1] });
      return {
        meshes: [{ primitives: [triangle(file)] }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }],
        animations: [{
          samplers: [{ input: times, output: file.floats([[0, 0, 0], [1, 0, 0]]) }, { input: times, output: file.floats([[0, 0, 0, 1], [0, 0, 0.70710677, 0.70710677]]) }],
          channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }, { sampler: 1, target: { node: 0, path: 'rotation' } }],
        }],
      };
    }),
  },
  {
    name: 'a point primitive', special: { '/meshes/0/primitives/1': ['dropped', 'refused'] },
    ...plain((file) => ({
      meshes: [{ primitives: [triangle(file), { attributes: { POSITION: file.bounded(POINTS), NORMAL: file.floats(POINT_NORMALS) }, mode: 0 }] }],
      nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }],
    })),
  },
  {
    name: 'a TEXCOORD_2 set', special: { '/meshes/0/primitives/0/attributes/TEXCOORD_2': ['dropped', 'refused'] },
    ...plain((file) => ({ meshes: [{ primitives: [triangle(file, { TEXCOORD_0: uv(file), TEXCOORD_1: uv(file), TEXCOORD_2: uv(file) })] }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }] })),
  },
  {
    name: 'a COLOR_1 set', special: { '/meshes/0/primitives/0/attributes/COLOR_1': ['dropped', 'refused'] },
    ...plain((file) => ({ meshes: [{ primitives: [triangle(file, { COLOR_0: colors(file, [1, 1, 1, 1]), COLOR_1: colors(file, [0.5, 0.5, 0.5, 1]) })] }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }] })),
  },
  { name: 'a JOINTS_1 set', special: { '/meshes/0/primitives/0/attributes/JOINTS_1': ['dropped', 'refused'] }, ...plain((file) => skinned(file, 2)) },
  {
    name: 'an unknown extension on a node', special: { [`/nodes/0/extensions/${UNKNOWN.node}`]: ['dropped', 'refused'] },
    ...plain((file) => ({ extensionsUsed: [UNKNOWN.node], meshes: [{ primitives: [triangle(file)] }], nodes: [{ mesh: 0, extensions: { [UNKNOWN.node]: {} } }], scenes: [{ nodes: [0] }] })),
  },
  {
    name: 'an unknown extension on a texture', special: { [`/textures/0/extensions/${UNKNOWN.texture}`]: ['dropped', 'refused'] },
    ...plain((file) => ({
      extensionsUsed: [UNKNOWN.texture],
      meshes: [{ primitives: [{ ...triangle(file, { TEXCOORD_0: uv(file) }), material: 0 }] }],
      materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
      textures: [{ source: 0, extensions: { [UNKNOWN.texture]: {} } }],
      images: [file.image(rgbaPng(2, [200, 120, 40, 255]), 'image/png')],
      nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }],
    })),
  },
  {
    name: 'an unknown extension on the root', special: { [`/extensions/${UNKNOWN.root}`]: ['dropped', 'refused'] },
    ...plain((file) => ({ extensionsUsed: [UNKNOWN.root], extensions: { [UNKNOWN.root]: {} }, meshes: [{ primitives: [triangle(file)] }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }] })),
  },
  {
    name: 'a second scene', special: {},
    ...plain((file) => ({ meshes: [{ primitives: [triangle(file)] }], nodes: [{ mesh: 0 }, { mesh: 0 }], scenes: [{ nodes: [0] }, { nodes: [1] }] })),
  },
];

export function pointersOf(doc) {
  const out = [];
  const extensions = (object, at) => {
    for (const name of Object.keys(object?.extensions ?? {})) out.push(`${at}/extensions/${name}`);
  };
  const each = (key, visit) => (doc[key] ?? []).forEach((object, index) => visit(object, `/${key}/${index}`));
  extensions(doc, '');
  for (const key of ['scenes', 'nodes', 'materials', 'textures', 'images', 'skins', 'cameras']) {
    each(key, (object, at) => {
      out.push(at);
      extensions(object, at);
    });
  }
  each('meshes', (mesh, at) => (mesh.primitives ?? []).forEach((primitive, k) => {
    const here = `${at}/primitives/${k}`;
    out.push(here);
    extensions(primitive, here);
    for (const name of Object.keys(primitive.attributes ?? {})) out.push(`${here}/attributes/${name}`);
  }));
  each('animations', (animation, at) => (animation.channels ?? []).forEach((channel, k) => {
    out.push(`${at}/channels/${k}`);
    extensions(channel, `${at}/channels/${k}`);
  }));
  (doc.extensions?.KHR_lights_punctual?.lights ?? []).forEach((_, i) => out.push(`/extensions/KHR_lights_punctual/lights/${i}`));
  return out;
}

export const INFLUENCES = 8;

export function influences(count) {
  const file = new Gltf();
  const rows = (row) => [row, row, row];
  const w = 1 / count;
  const attributes = { JOINTS_0: file.bytes(rows([0, 1, 2, 3])), WEIGHTS_0: file.floats(rows([w, w, w, w])) };
  if (count === 8) {
    attributes.JOINTS_1 = file.bytes(rows([4, 5, 6, 7]));
    attributes.WEIGHTS_1 = file.floats(rows([w, w, w, w]));
  }
  const bones = Array.from({ length: count }, (_, i) => i + 1);
  return file.glb({
    meshes: [{ primitives: [triangle(file, attributes)] }],
    nodes: [{ mesh: 0, skin: 0 }, ...bones.map((i) => ({ name: `bone${i}` }))],
    skins: [{ joints: bones }],
    scenes: [{ nodes: [0, ...bones] }],
  });
}

export function mapped(image, mimeType) {
  const file = new Gltf();
  const basisu = mimeType === 'image/ktx2';
  return file.glb({
    ...(basisu ? { extensionsUsed: ['KHR_texture_basisu'], extensionsRequired: ['KHR_texture_basisu'] } : {}),
    meshes: [{ primitives: [{ ...triangle(file, { TEXCOORD_0: uv(file) }), material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    textures: [basisu ? { extensions: { KHR_texture_basisu: { source: 0 } } } : { source: 0 }],
    images: [{ ...file.image(image, mimeType), name: basisu ? 'map' : 'ramp16' }],
    nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }],
  });
}

export const KTX2_REFUSED = [
  { field: 'layerCount', value: 4, bytes: () => ktx2({ layers: 4 }) },
  { field: 'faceCount', value: 6, bytes: () => ktx2({ faces: 6 }) },
  { field: 'pixelDepth', value: 2, bytes: () => ktx2({ depth: 2 }) },
  { field: 'vkFormat', value: 145, bytes: () => ktx2({ vkFormat: 145 }) },
];

export function ramp16() {
  const rows = Array.from({ length: 256 }, (_, y) => {
    const row = Buffer.alloc(512);
    for (let x = 0; x < 256; x++) row.writeUInt16BE(y * 256 + x, x * 2);
    return row;
  });
  return png(256, 256, 16, 0, rows);
}
