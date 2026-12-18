const FLOAT = 5126;
const UNSIGNED_BYTE = 5121;
const ARRAY_BUFFER = 34962;

function floatBytes(values) {
  const bytes = Buffer.alloc(values.length * 4);
  values.forEach((value, at) => bytes.writeFloatLE(value, at * 4));
  return bytes;
}

function chunk(kind, body, pad) {
  const padded = Buffer.concat([body, Buffer.alloc((4 - (body.length % 4)) % 4, pad)]);
  const head = Buffer.alloc(8);
  head.writeUInt32LE(padded.length, 0);
  head.writeUInt32LE(kind, 4);
  return Buffer.concat([head, padded]);
}

export function skinnedTriangleGlb(influencesPerVertex) {
  const sets = influencesPerVertex / 4;
  const weight = 1 / influencesPerVertex;
  const vertices = 3;
  const parts = [];
  const bufferViews = [];
  const accessors = [];
  let length = 0;
  const addAccessor = (bytes, fields) => {
    bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, target: ARRAY_BUFFER });
    const padded = Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4)]);
    parts.push(padded);
    length += padded.length;
    accessors.push({ bufferView: bufferViews.length - 1, count: vertices, ...fields });
    return accessors.length - 1;
  };
  const attributes = {
    POSITION: addAccessor(floatBytes([0, 0, 0, 1, 0, 0, 0, 1, 0]), { componentType: FLOAT, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }),
  };
  for (let set = 0; set < sets; set++) {
    const joints = [0, 1, 2, 3].map((joint) => joint + set * 4);
    attributes[`JOINTS_${set}`] = addAccessor(Buffer.from([...joints, ...joints, ...joints]), { componentType: UNSIGNED_BYTE, type: 'VEC4' });
    attributes[`WEIGHTS_${set}`] = addAccessor(floatBytes(new Array(12).fill(weight)), { componentType: FLOAT, type: 'VEC4' });
  }
  const bones = Array.from({ length: influencesPerVertex }, (_, at) => at + 1);
  const doc = {
    asset: { version: '2.0', generator: 'deepbuild acceptance 1995 redraft ac2 b' },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [
      { mesh: 0, skin: 0 },
      { name: 'bone1', children: bones.slice(1) },
      ...bones.slice(1).map((bone) => ({ name: `bone${bone}`, translation: [0, 0.1 * bone, 0] })),
    ],
    meshes: [{ primitives: [{ attributes, mode: 4 }] }],
    skins: [{ joints: bones, skeleton: 1 }],
    buffers: [{ byteLength: length }],
    bufferViews,
    accessors,
  };
  const json = chunk(0x4e4f534a, Buffer.from(JSON.stringify(doc), 'utf8'), 0x20);
  const bin = chunk(0x004e4942, Buffer.concat(parts), 0);
  const head = Buffer.alloc(12);
  head.write('glTF', 0, 'latin1');
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + json.length + bin.length, 8);
  return Buffer.concat([head, json, bin]);
}
