const WIDTHS = { 3: 'VEC3', 4: 'VEC4', 16: 'MAT4' };

function packed(parts) {
  const views = [];
  const held = [];
  let length = 0;
  for (const bytes of parts) {
    views.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, target: 34962 });
    const padded = Buffer.alloc(Math.ceil(bytes.length / 4) * 4);
    bytes.copy(padded);
    held.push(padded);
    length += padded.length;
  }
  return { views, bin: Buffer.concat(held) };
}

function floatBytes(rows) {
  const flat = rows.flat();
  const bytes = Buffer.alloc(flat.length * 4);
  flat.forEach((v, at) => bytes.writeFloatLE(v, at * 4));
  return bytes;
}

function glbOf(json, bin) {
  const text = Buffer.from(JSON.stringify(json), 'utf8');
  const body = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const chunk = (kind, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32LE(data.length, 0);
    head.writeUInt32LE(kind, 4);
    return Buffer.concat([head, data]);
  };
  const chunks = [chunk(0x4e4f534a, body), chunk(0x004e4942, bin)];
  const head = Buffer.alloc(12);
  head.write('glTF', 0, 'latin1');
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + chunks.reduce((sum, part) => sum + part.length, 0), 8);
  return Buffer.concat([head, ...chunks]);
}

export function eightInfluenceSkin() {
  const positions = [[0, 0, 0], [1, 0, 0], [0, 1, 0]];
  const joints0 = positions.map(() => [0, 1, 2, 3]);
  const joints1 = positions.map(() => [4, 5, 6, 7]);
  const weights = positions.map(() => [0.125, 0.125, 0.125, 0.125]);
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const inverseBinds = Array.from({ length: 8 }, () => identity);
  const { views, bin } = packed([
    floatBytes(positions),
    Buffer.from(joints0.flat()),
    Buffer.from(joints1.flat()),
    floatBytes(weights),
    floatBytes(weights),
    floatBytes(inverseBinds),
  ]);
  delete views[5].target;
  const accessors = [
    { bufferView: 0, componentType: 5126, count: 3, type: WIDTHS[3], min: [0, 0, 0], max: [1, 1, 0] },
    { bufferView: 1, componentType: 5121, count: 3, type: WIDTHS[4] },
    { bufferView: 2, componentType: 5121, count: 3, type: WIDTHS[4] },
    { bufferView: 3, componentType: 5126, count: 3, type: WIDTHS[4] },
    { bufferView: 4, componentType: 5126, count: 3, type: WIDTHS[4] },
    { bufferView: 5, componentType: 5126, count: 8, type: WIDTHS[16] },
  ];
  const json = {
    asset: { version: '2.0', generator: 'deepbuild acceptance 1995-redraft-ac2' },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [
      { name: 'skinned', mesh: 0, skin: 0 },
      { name: 'joint0', children: [2, 3, 4, 5, 6, 7, 8] },
      ...Array.from({ length: 7 }, (_, at) => ({ name: `joint${at + 1}`, translation: [0, 0.1 * (at + 1), 0] })),
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, JOINTS_1: 2, WEIGHTS_0: 3, WEIGHTS_1: 4 } }] }],
    skins: [{ skeleton: 1, joints: [1, 2, 3, 4, 5, 6, 7, 8], inverseBindMatrices: 5 }],
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: bin.length }],
  };
  return glbOf(json, bin);
}
