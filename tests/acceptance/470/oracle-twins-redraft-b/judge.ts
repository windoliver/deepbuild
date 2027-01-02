export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
export type Mat4 = number[];

export type MeshData = { name: string; positions: number[]; indices: number[] };

export type NodeData = {
  name: string;
  mesh?: number;
  children?: number[];
  matrix?: Mat4;
  translation?: Vec3;
  rotation?: Quat;
  scale?: Vec3;
};

export type ReportPart = {
  id: string;
  name: string;
  solid: boolean;
  exact: { volume: number; area: number; accuracy: number };
};

export type Report = { units: string; up: string; parts: ReportPart[] };

export type SurfaceDistance = (p: Vec3) => number;

export type Occurrence = { name: string; part: string; translation: Vec3; rotation: number[] };

type Gltf = {
  scene?: number;
  scenes: { nodes: number[] }[];
  nodes: NodeData[];
  meshes: { name: string; primitives: { attributes: { POSITION: number }; indices: number }[] }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string }[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number }[];
};

export type PlacedNode = { index: number; name: string; mesh: number | undefined; world: Mat4 };

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const FLOAT = 5126;
const UNSIGNED_INT = 5125;
const ON_SURFACE_M = 1e-7;
const FLOAT32_HALF_ULP_RATIO = 2 ** -23;
const PLACEMENT_M = 1e-9;

function padTo4(bytes: Uint8Array, fill: number): Uint8Array {
  const out = new Uint8Array(Math.ceil(bytes.byteLength / 4) * 4).fill(fill);
  out.set(bytes);
  return out;
}

function boundsOf(values: Float32Array): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < values.length; i++) {
    const axis = i % 3;
    min[axis] = Math.min(min[axis]!, values[i]!);
    max[axis] = Math.max(max[axis]!, values[i]!);
  }
  return { min, max };
}

export function assembleGlb(meshes: MeshData[], nodes: NodeData[], roots: number[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  const bufferViews: { buffer: number; byteOffset: number; byteLength: number }[] = [];
  const accessors: object[] = [];
  let offset = 0;
  const addView = (bytes: Uint8Array): number => {
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength });
    chunks.push(bytes);
    offset += bytes.byteLength;
    return bufferViews.length - 1;
  };
  const gltfMeshes = meshes.map((mesh) => {
    const positions = new Float32Array(mesh.positions);
    const indices = new Uint32Array(mesh.indices);
    const positionView = addView(new Uint8Array(positions.buffer));
    accessors.push({ bufferView: positionView, componentType: FLOAT, count: positions.length / 3, type: 'VEC3', ...boundsOf(positions) });
    const positionAccessor = accessors.length - 1;
    const indexView = addView(new Uint8Array(indices.buffer));
    accessors.push({ bufferView: indexView, componentType: UNSIGNED_INT, count: indices.length, type: 'SCALAR' });
    return { name: mesh.name, primitives: [{ attributes: { POSITION: positionAccessor }, indices: accessors.length - 1, mode: 4 }] };
  });
  const bin = new Uint8Array(offset);
  let at = 0;
  for (const chunk of chunks) {
    bin.set(chunk, at);
    at += chunk.byteLength;
  }
  const gltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: roots }],
    nodes,
    meshes: gltfMeshes,
    accessors,
    bufferViews,
    buffers: [{ byteLength: bin.byteLength }],
  };
  const json = padTo4(new TextEncoder().encode(JSON.stringify(gltf)), 0x20);
  const binPadded = padTo4(bin, 0);
  const total = 12 + 8 + json.byteLength + 8 + binPadded.byteLength;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, GLB_MAGIC, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, json.byteLength, true);
  view.setUint32(16, JSON_CHUNK, true);
  out.set(json, 20);
  const binAt = 20 + json.byteLength;
  view.setUint32(binAt, binPadded.byteLength, true);
  view.setUint32(binAt + 4, BIN_CHUNK, true);
  out.set(binPadded, binAt + 8);
  return out;
}

type ReadGlb = { gltf: Gltf; positions: (mesh: number) => Vec3[]; indices: (mesh: number) => number[] };

export function readGlb(bytes: Uint8Array): ReadGlb {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== GLB_MAGIC) throw new Error('not a .glb');
  const jsonLength = view.getUint32(12, true);
  if (view.getUint32(16, true) !== JSON_CHUNK) throw new Error('the first chunk is not JSON');
  const gltf = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength))) as Gltf;
  const binAt = 20 + jsonLength;
  if (view.getUint32(binAt + 4, true) !== BIN_CHUNK) throw new Error('the second chunk is not BIN');
  const binStart = binAt + 8;
  const accessorStart = (index: number, componentType: number): { at: number; count: number } => {
    const accessor = gltf.accessors[index]!;
    if (accessor.componentType !== componentType) throw new Error(`accessor ${index} has component type ${accessor.componentType}`);
    const bufferView = gltf.bufferViews[accessor.bufferView]!;
    return { at: binStart + (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0), count: accessor.count };
  };
  const primitiveOf = (mesh: number) => gltf.meshes[mesh]!.primitives[0]!;
  return {
    gltf,
    positions: (mesh) => {
      const { at, count } = accessorStart(primitiveOf(mesh).attributes.POSITION, FLOAT);
      return Array.from({ length: count }, (_, i): Vec3 => [
        view.getFloat32(at + i * 12, true),
        view.getFloat32(at + i * 12 + 4, true),
        view.getFloat32(at + i * 12 + 8, true),
      ]);
    },
    indices: (mesh) => {
      const { at, count } = accessorStart(primitiveOf(mesh).indices, UNSIGNED_INT);
      return Array.from({ length: count }, (_, i) => view.getUint32(at + i * 4, true));
    },
  };
}

function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + r]! * b[c * 4 + k]!;
      out[c * 4 + r] = sum;
    }
  }
  return out;
}

function localMatrix(node: NodeData): Mat4 {
  if (node.matrix) return node.matrix;
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const rotation = [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
  ];
  const scale = [sx, sy, sz];
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) out[c * 4 + r] = rotation[r]![c]! * scale[c]!;
  out[12] = tx;
  out[13] = ty;
  out[14] = tz;
  out[15] = 1;
  return out;
}

export function apply(m: Mat4, p: Vec3): Vec3 {
  return [
    m[0]! * p[0] + m[4]! * p[1] + m[8]! * p[2] + m[12]!,
    m[1]! * p[0] + m[5]! * p[1] + m[9]! * p[2] + m[13]!,
    m[2]! * p[0] + m[6]! * p[1] + m[10]! * p[2] + m[14]!,
  ];
}

export function placeNodes(gltf: Gltf): PlacedNode[] {
  const out: PlacedNode[] = [];
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const visit = (index: number, parent: Mat4) => {
    const node = gltf.nodes[index]!;
    const world = multiply(parent, localMatrix(node));
    out.push({ index, name: node.name, mesh: node.mesh, world });
    for (const child of node.children ?? []) visit(child, world);
  };
  for (const root of gltf.scenes[gltf.scene ?? 0]!.nodes) visit(root, identity);
  return out;
}

const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mean = (points: Vec3[]): Vec3 => [0, 1, 2].map((axis) => points.reduce((s, p) => s + p[axis]!, 0) / points.length) as Vec3;

function meshVolume(points: Vec3[], indices: number[]): number {
  let sum = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [points[indices[t]!]!, points[indices[t + 1]!]!, points[indices[t + 2]!]!];
    sum += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  return sum / 6;
}

export function boxSurfaceDistance(min: Vec3, max: Vec3): SurfaceDistance {
  return (p) => {
    const outside = Math.hypot(...[0, 1, 2].map((a) => Math.max(min[a]! - p[a]!, 0, p[a]! - max[a]!)));
    if (outside > 0) return outside;
    return Math.min(...[0, 1, 2].flatMap((a) => [p[a]! - min[a]!, max[a]! - p[a]!]));
  };
}

export function judgeTessellation(glb: Uint8Array, report: Report, target: number, surfaces: Record<string, SurfaceDistance>): string[] {
  const read = readGlb(glb);
  const placed = placeNodes(read.gltf);
  const failures: string[] = [];
  for (const part of report.parts) {
    const node = placed.find((n) => n.name === part.id && n.mesh !== undefined);
    const surface = surfaces[part.id];
    if (!node || node.mesh === undefined || !surface) {
      failures.push(`${part.id}: no mesh node or no exact surface for the part`);
      continue;
    }
    const points = read.positions(node.mesh).map((p) => apply(node.world, p));
    const indices = read.indices(node.mesh);
    points.forEach((p, i) => {
      const tolerance = ON_SURFACE_M + FLOAT32_HALF_ULP_RATIO * Math.max(...p.map(Math.abs));
      const off = surface(p);
      if (off > tolerance) failures.push(`${part.id}: vertex ${i} is ${off.toExponential(2)} m off the exact surface, past ${tolerance.toExponential(2)} m`);
    });
    let measured = 0;
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [points[indices[t]!]!, points[indices[t + 1]!]!, points[indices[t + 2]!]!];
      for (const sample of [mean([a, b, c]), mean([a, b]), mean([b, c]), mean([c, a])]) measured = Math.max(measured, surface(sample));
    }
    if (measured > target) failures.push(`${part.id}: error.measured ${measured.toExponential(2)} m is past its target ${target} m`);
    const volume = meshVolume(points, indices);
    const bound = part.exact.accuracy * part.exact.volume + measured * part.exact.area;
    if (Math.abs(volume - part.exact.volume) > bound) {
      failures.push(`${part.id}: mesh volume ${volume.toExponential(6)} m³ is off exact.volume ${part.exact.volume} m³ by more than ${bound.toExponential(2)} m³`);
    }
  }
  return failures;
}

function corners(points: Vec3[]): Vec3[] {
  const min = [0, 1, 2].map((a) => Math.min(...points.map((p) => p[a]!)));
  const max = [0, 1, 2].map((a) => Math.max(...points.map((p) => p[a]!)));
  return [0, 1, 2, 3, 4, 5, 6, 7].map((bits): Vec3 => [0, 1, 2].map((a) => ((bits >> a) & 1 ? max[a]! : min[a]!)) as Vec3);
}

function placeByFile(occurrence: Occurrence, p: Vec3): Vec3 {
  const r = occurrence.rotation;
  const t = occurrence.translation;
  return [0, 1, 2].map((row) => r[row * 3]! * p[0] + r[row * 3 + 1]! * p[1] + r[row * 3 + 2]! * p[2] + t[row]!) as Vec3;
}

export function judgeKeptAssembly(glb: Uint8Array, occurrences: Occurrence[]): string[] {
  const read = readGlb(glb);
  const partNodes = placeNodes(read.gltf).filter((n) => n.mesh !== undefined);
  const failures: string[] = [];
  const meshesByPart = new Map<string, Set<number>>();
  for (const occurrence of occurrences) {
    const node = partNodes.find((n) => n.name === occurrence.name);
    if (!node || node.mesh === undefined) {
      failures.push(`${occurrence.name}: no part node`);
      continue;
    }
    const mesh = node.mesh;
    meshesByPart.set(occurrence.part, (meshesByPart.get(occurrence.part) ?? new Set<number>()).add(mesh));
    const off = Math.max(...corners(read.positions(mesh)).map((c) => distance(apply(node.world, c), placeByFile(occurrence, c))));
    if (off > PLACEMENT_M) failures.push(`${occurrence.name}: placed ${off.toExponential(2)} m from the file's placement, past ${PLACEMENT_M} m`);
  }
  for (const node of partNodes) {
    if (!occurrences.some((o) => o.name === node.name)) failures.push(`${node.name}: a part node the file doesn't hold`);
  }
  for (const [part, meshes] of meshesByPart) {
    const count = occurrences.filter((o) => o.part === part).length;
    if (meshes.size > 1) failures.push(`${part}: ${count} occurrences use ${meshes.size} meshes, not one shared mesh`);
  }
  return failures;
}

export function boxMesh(name: string, min: Vec3, max: Vec3): MeshData {
  const positions: number[] = [];
  for (let i = 0; i < 8; i++) positions.push(i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]);
  const quads = [
    [0, 4, 6, 2],
    [1, 3, 7, 5],
    [0, 1, 5, 4],
    [2, 6, 7, 3],
    [0, 2, 3, 1],
    [4, 5, 7, 6],
  ];
  const indices = quads.flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!]);
  return { name, positions, indices };
}
