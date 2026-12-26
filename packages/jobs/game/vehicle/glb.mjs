const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const COMPONENT = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] };
const READ = /^(POSITION|NORMAL|TEXCOORD_\d|COLOR_0)$/;

export class Refused extends Error {}

export function readGlb(bytes, what) {
  const b = Buffer.from(bytes ?? []);
  if (b.length < 20 || b.readUInt32LE(0) !== 0x46546c67) throw new Refused(`${what} is no binary glTF (.glb) file`);
  const at = 20 + b.readUInt32LE(12);
  return { json: JSON.parse(b.subarray(20, at).toString('utf8')), bin: at + 8 <= b.length ? b.subarray(at + 8, at + 8 + b.readUInt32LE(at)) : Buffer.alloc(0) };
}

function values({ json, bin }, index) {
  const { count, type, componentType, normalized, bufferView, byteOffset = 0 } = json.accessors[index];
  const [read, bytes, most] = COMPONENT[componentType];
  const width = WIDTH[type];
  const view = json.bufferViews[bufferView];
  const data = new DataView(bin.buffer, bin.byteOffset + (view.byteOffset ?? 0) + byteOffset);
  const stride = view.byteStride || bytes * width;
  return Array.from({ length: count }, (_, i) => Array.from({ length: width }, (_, c) => {
    const x = data[read](i * stride + c * bytes, true);
    return normalized ? Math.max(x / most, -1) : x;
  }));
}

export const primitivesOf = (glb, mesh) => glb.json.meshes[mesh].primitives.map((p) => {
  const attributes = Object.fromEntries(Object.entries(p.attributes).filter(([name]) => READ.test(name)).map(([name, i]) => [name, values(glb, i)]));
  return { material: p.material, attributes, order: p.indices === undefined ? attributes.POSITION.map((_, i) => i) : values(glb, p.indices).map(([i]) => i) };
});

const extensionsIn = (value) => Object.entries(Object(value)).flatMap(([key, held]) => [...(key === 'extensions' ? Object.keys(held) : []), ...(typeof held === 'object' ? extensionsIn(held) : [])]);

export function writeGlb(roots, source) {
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [] };
  const chunks = [];
  let end = 0;
  const view = (bytes, target) => {
    const pad = (4 - (bytes.length % 4)) % 4;
    chunks.push(bytes, Buffer.alloc(pad));
    json.bufferViews.push({ buffer: 0, byteOffset: end, byteLength: bytes.length, ...(target && { target }) });
    end += bytes.length + pad;
    return json.bufferViews.length - 1;
  };
  const accessor = (data, width, componentType, target, range) => json.accessors.push({ bufferView: view(Buffer.from(data.buffer), target), componentType, count: data.length / width, type: Object.keys(WIDTH)[width - 1], ...range }) - 1;
  const attribute = ([name, rows]) => {
    const width = rows[0].length;
    const data = Float32Array.from(rows.flat());
    const ends = (pick) => [0, 1, 2].map((k) => rows.reduce((m, _, i) => pick(m, data[3 * i + k]), data[k]));
    return [name, accessor(data, width, 5126, 34962, name === 'POSITION' && { min: ends(Math.min), max: ends(Math.max) })];
  };
  const node = ({ children, primitives, ...rest }) => {
    const at = json.nodes.push(rest) - 1;
    if (children) rest.children = children.map(node);
    if (primitives) rest.mesh = json.meshes.push({ primitives: primitives.map(({ material, attributes, order }) => ({ attributes: Object.fromEntries(Object.entries(attributes).map(attribute)), indices: accessor(Uint32Array.from(order), 1, 5125, 34963), ...(material !== undefined && { material }) })) }) - 1;
    return at;
  };
  json.scenes[0].nodes = roots.map(node);
  for (const kind of source ? ['materials', 'textures', 'samplers', 'images'] : []) if (source.json[kind]?.length) json[kind] = source.json[kind];
  const used = [...new Set(extensionsIn([json.materials, json.textures, json.samplers, json.images]))];
  const required = used.filter((name) => source.json.extensionsRequired?.includes(name));
  Object.assign(json, used.length && { extensionsUsed: used }, required.length && { extensionsRequired: required });
  json.images = json.images?.map((image) => {
    if (image.bufferView === undefined) return image;
    const { byteOffset = 0, byteLength } = source.json.bufferViews[image.bufferView];
    return { ...image, bufferView: view(source.bin.subarray(byteOffset, byteOffset + byteLength)) };
  });
  json.buffers.push({ byteLength: end });
  const text = Buffer.from(JSON.stringify(json));
  const body = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const words = (...of) => Buffer.from(Uint32Array.from(of).buffer);
  return Buffer.concat([words(0x46546c67, 2, 28 + body.length + end, body.length, 0x4e4f534a), body, words(end, 0x004e4942), ...chunks]);
}

export async function serve(work) {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const { params, inputs } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const bytes = Object.fromEntries(Object.entries(inputs).map(([name, given]) => [name, Buffer.from([given].flat()[0] ?? '', 'base64')]));
  let answer;
  try {
    answer = { outputs: Object.fromEntries(Object.entries(work(params, bytes)).map(([name, b]) => [name, Buffer.from(b).toString('base64')])) };
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    answer = { refused: e.message };
  }
  process.stdout.write(`${JSON.stringify(answer)}\n`);
}
