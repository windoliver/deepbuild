import { primitivesOf, readGlb, Refused } from './glb.mjs';

const TURNS = { '+z': (v) => v, '-z': ([x, y, z]) => [-x, y, -z], '+x': ([x, y, z]) => [-z, y, x], '-x': ([x, y, z]) => [z, y, -x] };
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = ([a, b, c], [x, y, z]) => [0, 1, 2].map((k) => a[k] * x + b[k] * y + c[k] * z);

function frameOf({ matrix: m, translation: at = [0, 0, 0], rotation: [x, y, z, w] = [0, 0, 0, 1], scale: s = [1, 1, 1] }) {
  if (m) return { axes: [m.slice(0, 3), m.slice(4, 7), m.slice(8, 11)], at: m.slice(12, 15) };
  const axes = [[1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)], [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)], [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]];
  return { axes: axes.map((a, k) => a.map((c) => c * s[k])), at };
}

const place = ({ axes, at }, v) => mix(axes, v).map((c, k) => c + at[k]);
const under = (outer, inner) => ({ axes: inner.axes.map((a) => mix(outer.axes, a)), at: place(outer, inner.at) });

function moved({ material, attributes, order }, frame, turn) {
  const [a, b, c] = frame.axes;
  const flipped = dot(a, cross(b, c)) < 0;
  const facing = (n) => {
    const v = turn(mix([cross(b, c), cross(c, a), cross(a, b)], n));
    const long = Math.hypot(...v) * (flipped ? -1 : 1) || 1;
    return v.map((x) => x / long);
  };
  const { POSITION, NORMAL, ...rest } = attributes;
  return {
    material, order: flipped ? order.map((_, i) => order[i - (i % 3) + ((3 - (i % 3)) % 3)]) : order,
    attributes: { POSITION: POSITION.map((v) => turn(place(frame, v))), ...(NORMAL && { NORMAL: NORMAL.map(facing) }), ...rest },
  };
}

export const positionsOf = (part) => part.primitives.flatMap((p) => p.attributes.POSITION);
export const span = (points, k) => points.reduce(([lo, hi], p) => [Math.min(lo, p[k]), Math.max(hi, p[k])], [Infinity, -Infinity]);
export const isWheel = ({ name }) => name.startsWith('wheel_');

export function partsOf(bytes, forward) {
  const glb = readGlb(bytes, 'the mesh');
  const nodes = glb.json.nodes ?? [];
  const turn = TURNS[forward];
  const packed = glb.json.extensionsRequired?.find((name) => name.endsWith('_compression'));
  if (packed) throw new Refused(`the mesh is packed with ${packed}; write it uncompressed first`);
  const strips = nodes.find(({ mesh }) => glb.json.meshes?.[mesh]?.primitives.some(({ mode = 4 }) => mode !== 4));
  if (strips) throw new Refused(`the node ${strips.name} draws a primitive that isn't a triangle list; write its faces as single triangles first`);
  const sparse = nodes.find(({ mesh }) => glb.json.meshes?.[mesh]?.primitives.some(({ indices, attributes }) => [indices, ...Object.values(attributes)].some((i) => glb.json.accessors[i]?.sparse)));
  if (sparse) throw new Refused(`the node ${sparse.name} stores its vertices as sparse changes; write every vertex out first`);
  const outside = glb.json.images?.find(({ bufferView }) => bufferView === undefined);
  if (outside) throw new Refused(`the image ${outside.name ?? outside.uri.slice(0, 80)} isn't inside the file; pack it in first`);
  const second = glb.json.materials?.find((material) => JSON.stringify(material).includes('"texCoord":1'));
  if (second) throw new Refused(`the material ${second.name ?? glb.json.materials.indexOf(second)} reads the second uv set, which this job writes its own to; move its texture to the first`);
  const filled = ({ indices, attributes }) => glb.json.accessors[indices ?? attributes.POSITION].count > 0;
  const draws = (n) => (glb.json.meshes?.[nodes[n].mesh]?.primitives ?? []).some(filled) || (nodes[n].children ?? []).some(draws);
  const held = ({ children = [] }) => children.filter(draws);
  let top = { name: 'asset', children: glb.json.scenes?.[glb.json.scene ?? 0]?.nodes };
  let frame = frameOf({});
  while (held(top).length === 1 && nodes[held(top)[0]].mesh === undefined) {
    top = nodes[held(top)[0]];
    frame = under(frame, frameOf(top));
  }
  const drawn = (n, outer) => {
    const own = under(outer, frameOf(nodes[n]));
    return [...(nodes[n].mesh === undefined ? [] : primitivesOf(glb, nodes[n].mesh).filter(({ order }) => order.length).map((p) => moved(p, own, turn))), ...(nodes[n].children ?? []).flatMap((c) => drawn(c, own))];
  };
  const parts = held(top).map((n) => ({ name: nodes[n].name ?? `node ${n}`, at: turn(under(frame, frameOf(nodes[n])).at), primitives: drawn(n, frame) }));
  const [ground] = span(parts.flatMap(positionsOf), 1);
  const stood = ([x, y, z]) => [x, y - ground, z];
  return {
    glb, name: top.name ?? 'asset',
    parts: parts.map(({ name, at, primitives }) => ({ name, at: stood(at), primitives: primitives.map((p) => ({ ...p, attributes: { ...p.attributes, POSITION: p.attributes.POSITION.map(stood) } })) })),
  };
}
