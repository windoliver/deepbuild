export type Vec3 = [number, number, number];
export type Mat4 = number[];

type Shape =
  | { kind: 'box'; min: Vec3; max: Vec3 }
  | { kind: 'cylinder'; radius: number; zmin: number; zmax: number }
  | { kind: 'plate'; width: number; height: number; hole: number };

export interface Body { name: string; shape: Shape; solid: boolean }
export interface Frame { scale: number; up: 'y' | 'z' }

export interface Part {
  id: string;
  name: string;
  triangles: number;
  solid: boolean;
  exact: { volume: number; area: number; accuracy: number; tool: string };
  error: { target: number; measured: number };
  faces: { total: number; failed: number };
}
export interface Report { units: string; up: string; parts: Part[] }

interface Primitive { world: Vec3[]; local: Vec3[]; indices: number[]; tolerance: number }
interface MeshNode { name: string; mesh: number; world: Mat4; primitives: Primitive[] }

const REQUIRED_ACCURACY = 1e-6;
const CONFUSION_M = 1e-10;

const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += a[k * 4 + r]! * b[c * 4 + k]!;
    out[c * 4 + r] = sum;
  }
  return out;
}

export function apply(m: Mat4, p: Vec3): Vec3 {
  return [0, 1, 2].map((r) => m[r]! * p[0] + m[4 + r]! * p[1] + m[8 + r]! * p[2] + m[12 + r]!) as Vec3;
}

export function invertAffine(m: Mat4): Mat4 {
  const [a, b, c, d, e, f, g, h, i] = [m[0]!, m[4]!, m[8]!, m[1]!, m[5]!, m[9]!, m[2]!, m[6]!, m[10]!];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const inv = [
    (e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det,
    (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det,
    (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det,
  ];
  const t: Vec3 = [m[12]!, m[13]!, m[14]!];
  const out: Mat4 = [inv[0]!, inv[3]!, inv[6]!, 0, inv[1]!, inv[4]!, inv[7]!, 0, inv[2]!, inv[5]!, inv[8]!, 0, 0, 0, 0, 1];
  const nt = apply(out, t);
  out[12] = -nt[0]; out[13] = -nt[1]; out[14] = -nt[2];
  return out;
}

export function fileToMesh(frame: Frame): Mat4 {
  const s = frame.scale;
  return frame.up === 'z'
    ? [s, 0, 0, 0, 0, 0, -s, 0, 0, s, 0, 0, 0, 0, 0, 1]
    : [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1];
}

function trs(node: Record<string, unknown>): Mat4 {
  if (Array.isArray(node.matrix)) return (node.matrix as number[]).slice();
  const [tx, ty, tz] = (node.translation as number[] | undefined) ?? [0, 0, 0];
  const [x, y, z, w] = (node.rotation as number[] | undefined) ?? [0, 0, 0, 1];
  const [sx, sy, sz] = (node.scale as number[] | undefined) ?? [1, 1, 1];
  return [
    (1 - 2 * (y! * y! + z! * z!)) * sx!, 2 * (x! * y! + z! * w!) * sx!, 2 * (x! * z! - y! * w!) * sx!, 0,
    2 * (x! * y! - z! * w!) * sy!, (1 - 2 * (x! * x! + z! * z!)) * sy!, 2 * (y! * z! + x! * w!) * sy!, 0,
    2 * (x! * z! + y! * w!) * sz!, 2 * (y! * z! - x! * w!) * sz!, (1 - 2 * (x! * x! + y! * y!)) * sz!, 0,
    tx!, ty!, tz!, 1,
  ];
}

function readGlb(bytes: Uint8Array): MeshNode[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x46546c67) throw new Error('not a .glb');
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength))) as Record<string, any>;
  const binStart = 20 + jsonLength + 8;
  const accessor = (index: number): { view: DataView; count: number; type: number; stride: number; size: number } => {
    const a = json.accessors[index];
    const bv = json.bufferViews[a.bufferView];
    const size = a.type === 'VEC3' ? 3 : 1;
    const bytesPer = a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5123 ? 2 : 1;
    const offset = binStart + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return { view: new DataView(bytes.buffer, bytes.byteOffset + offset, bv.byteLength - (a.byteOffset ?? 0)), count: a.count, type: a.componentType, stride: bv.byteStride ?? size * bytesPer, size };
  };
  const out: MeshNode[] = [];
  const visit = (index: number, parent: Mat4): void => {
    const node = json.nodes[index];
    const world = multiply(parent, trs(node));
    if (typeof node.mesh === 'number') {
      const primitives = (json.meshes[node.mesh].primitives as any[]).map((p) => {
        const pos = accessor(p.attributes.POSITION);
        const local: Vec3[] = [];
        let maxAbs = 0;
        for (let i = 0; i < pos.count; i++) {
          const v = [0, 1, 2].map((k) => pos.view.getFloat32(i * pos.stride + k * 4, true)) as Vec3;
          maxAbs = Math.max(maxAbs, ...v.map(Math.abs));
          local.push(v);
        }
        const idx = accessor(p.indices);
        const indices: number[] = [];
        for (let i = 0; i < idx.count; i++) {
          indices.push(idx.type === 5125 ? idx.view.getUint32(i * 4, true) : idx.type === 5123 ? idx.view.getUint16(i * 2, true) : idx.view.getUint8(i));
        }
        const gain = Math.max(...[0, 1, 2].map((c) => Math.hypot(world[c * 4]!, world[c * 4 + 1]!, world[c * 4 + 2]!)));
        return { local, world: local.map((v) => apply(world, v)), indices, tolerance: CONFUSION_M + Math.sqrt(3) * maxAbs * gain * 2 ** -24 };
      });
      out.push({ name: String(node.name ?? ''), mesh: node.mesh, world, primitives });
    }
    for (const child of (node.children as number[] | undefined) ?? []) visit(child, world);
  };
  const scene = json.scenes?.[json.scene ?? 0];
  const children = new Set<number>((json.nodes as any[]).flatMap((n) => n.children ?? []));
  const roots: number[] = scene?.nodes ?? (json.nodes as any[]).map((_, i) => i).filter((i) => !children.has(i));
  for (const root of roots) visit(root, IDENTITY);
  return out;
}

function surfaceDistance(shape: Shape, p: Vec3): number {
  if (shape.kind === 'box') {
    const q = [0, 1, 2].map((k) => Math.abs(p[k]! - (shape.min[k]! + shape.max[k]!) / 2) - (shape.max[k]! - shape.min[k]!) / 2);
    const outside = Math.hypot(...q.map((v) => Math.max(v, 0)));
    return Math.abs(outside + Math.min(Math.max(...q), 0));
  }
  if (shape.kind === 'cylinder') {
    const dx = Math.hypot(p[0], p[1]) - shape.radius;
    const dy = Math.abs(p[2] - (shape.zmin + shape.zmax) / 2) - (shape.zmax - shape.zmin) / 2;
    return Math.abs(Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)));
  }
  const ex = Math.max(Math.abs(p[0]) - shape.width / 2, 0);
  const ey = Math.max(Math.abs(p[1]) - shape.height / 2, 0);
  const rho = Math.hypot(p[0], p[1]);
  const plane = ex > 0 || ey > 0 ? Math.hypot(ex, ey) : Math.max(shape.hole - rho, 0);
  return Math.hypot(plane, p[2]);
}

function exactMeasures(shape: Shape): { volume: number; area: number; diagonal: number } {
  if (shape.kind === 'box') {
    const [a, b, c] = [0, 1, 2].map((k) => shape.max[k]! - shape.min[k]!) as Vec3;
    return { volume: a * b * c, area: 2 * (a * b + b * c + a * c), diagonal: Math.hypot(a, b, c) };
  }
  if (shape.kind === 'cylinder') {
    const h = shape.zmax - shape.zmin;
    const r = shape.radius;
    return { volume: Math.PI * r * r * h, area: 2 * Math.PI * r * h + 2 * Math.PI * r * r, diagonal: Math.hypot(2 * r, 2 * r, h) };
  }
  return { volume: 0, area: shape.width * shape.height - Math.PI * shape.hole ** 2, diagonal: Math.hypot(shape.width, shape.height) };
}

function meshVolume(primitives: Primitive[]): number {
  let sum = 0;
  for (const p of primitives) for (let t = 0; t < p.indices.length; t += 3) {
    const [a, b, c] = [p.world[p.indices[t]!]!, p.world[p.indices[t + 1]!]!, p.world[p.indices[t + 2]!]!];
    sum += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  return sum / 6;
}

function shownError(shape: Shape, toFile: Mat4, scale: number, primitives: Primitive[]): { vertex: number; vertexIndex: number; error: number; tolerance: number } {
  let vertex = 0;
  let vertexIndex = -1;
  let error = 0;
  let tolerance = 0;
  const distance = (p: Vec3): number => surfaceDistance(shape, apply(toFile, p)) * scale;
  for (const p of primitives) {
    tolerance = Math.max(tolerance, p.tolerance);
    p.world.forEach((v, i) => {
      const d = distance(v);
      if (d > vertex) { vertex = d; vertexIndex = i; }
    });
    for (let t = 0; t < p.indices.length; t += 3) {
      const tri = [p.indices[t]!, p.indices[t + 1]!, p.indices[t + 2]!].map((i) => p.world[i]!);
      const points: Vec3[] = [
        [0, 1, 2].map((k) => (tri[0]![k]! + tri[1]![k]! + tri[2]![k]!) / 3) as Vec3,
        ...[[0, 1], [1, 2], [2, 0]].map(([i, j]) => [0, 1, 2].map((k) => (tri[i!]![k]! + tri[j!]![k]!) / 2) as Vec3),
      ];
      for (const q of points) error = Math.max(error, distance(q));
    }
  }
  return { vertex, vertexIndex, error, tolerance };
}

function volumeBound(part: Part): number {
  return part.exact.accuracy * Math.abs(part.exact.volume) + part.error.measured * part.exact.area;
}

export function judgeTessellation(file: { frame: Frame; bodies: Body[]; error: number }, glb: Uint8Array, report: Report): string[] {
  const failures: string[] = [];
  const nodes = readGlb(glb);
  const toFile = invertAffine(fileToMesh(file.frame));
  if (report.parts.length !== file.bodies.length) failures.push(`the file holds ${file.bodies.length} bodies but the report has ${report.parts.length} parts`);
  const ids = new Set(report.parts.map((p) => p.id));
  if (ids.size !== report.parts.length) failures.push('part IDs are not unique');
  for (const body of file.bodies) {
    const named = report.parts.filter((p) => p.name === body.name);
    if (named.length !== 1) { failures.push(`${body.name}: ${named.length} parts carry the body's name, not one`); continue; }
    const part = named[0]!;
    const held = nodes.filter((n) => n.name === part.id);
    if (held.length !== 1) { failures.push(`${body.name}: ${held.length} mesh nodes are named ${part.id}, not one`); continue; }
    const primitives = held[0]!.primitives;
    const exact = exactMeasures(body.shape);
    const s = file.frame.scale;
    const target = file.error * exact.diagonal * s;
    if (part.faces.failed > 0) failures.push(`${body.name}: ${part.faces.failed} faces failed, yet a mesh was written`);
    if (part.exact.accuracy > REQUIRED_ACCURACY) failures.push(`${body.name}: exact.accuracy ${part.exact.accuracy} is looser than ${REQUIRED_ACCURACY}`);
    const trueVolume = body.solid ? exact.volume * s ** 3 : 0;
    if (Math.abs(part.exact.volume - trueVolume) > part.exact.accuracy * trueVolume) failures.push(`${body.name}: exact.volume ${part.exact.volume} is not the body's ${trueVolume} within its accuracy`);
    if (Math.abs(part.exact.area - exact.area * s * s) > part.exact.accuracy * exact.area * s * s) failures.push(`${body.name}: exact.area ${part.exact.area} is not the body's ${exact.area * s * s} within its accuracy`);
    const shown = shownError(body.shape, toFile, s, primitives);
    if (shown.vertex > shown.tolerance) failures.push(`${body.name}: mesh vertex ${shown.vertexIndex} lies ${shown.vertex.toExponential(3)} m off the exact surface, past ${shown.tolerance.toExponential(3)} m`);
    if (Math.abs(part.error.target - target) > 1e-9 * target) failures.push(`${body.name}: error.target ${part.error.target} is not ${target}`);
    if (shown.error > target + shown.tolerance) failures.push(`${body.name}: the mesh's error ${shown.error.toExponential(3)} m is past its target ${target.toExponential(3)} m`);
    if (part.error.measured > target) failures.push(`${body.name}: error.measured ${part.error.measured.toExponential(3)} m is past its target ${target.toExponential(3)} m`);
    if (part.error.measured < shown.error - shown.tolerance) failures.push(`${body.name}: the report's error.measured ${part.error.measured.toExponential(3)} m is below the ${shown.error.toExponential(3)} m the mesh shows`);
    if (body.solid) {
      const volume = meshVolume(primitives);
      const bound = volumeBound(part);
      if (Math.abs(volume - part.exact.volume) > bound) failures.push(`${body.name}: the mesh volume ${volume.toExponential(6)} m³ is ${Math.abs(volume - part.exact.volume).toExponential(3)} m³ from exact.volume ${part.exact.volume.toExponential(6)} m³, past the bound ${bound.toExponential(3)} m³`);
    }
  }
  return failures;
}

interface JobResult { status: string; check?: string; reason?: string; outputs: { mesh?: Uint8Array; report?: Report } }

export function judgeFailedFace(result: JobResult, body: string, face: string): string[] {
  const failures: string[] = [];
  if (result.status !== 'failed') failures.push(`the job ${result.status} though ${body}'s face ${face} can't be tessellated`);
  const reason = result.reason ?? '';
  if (!reason.includes(body)) failures.push(`the reason doesn't name the body ${body}`);
  if (!new RegExp(`\\b${face}\\b`).test(reason)) failures.push(`the reason doesn't name the face ${face}`);
  if (result.outputs.mesh !== undefined) failures.push('a mesh asset was written');
  return failures;
}

export function judgePlate(part: Part, plate: { width: number; height: number; hole: number }, scale: number): string[] {
  const failures: string[] = [];
  const area = (plate.width * plate.height - Math.PI * plate.hole ** 2) * scale * scale;
  const accuracy = part.exact.accuracy;
  if (!(accuracy > 0 && accuracy <= REQUIRED_ACCURACY)) failures.push(`${part.exact.tool}: exact.accuracy ${accuracy} is not within ${REQUIRED_ACCURACY}`);
  if (Math.abs(part.exact.area - area) > accuracy * area) failures.push(`${part.exact.tool}: exact.area ${part.exact.area} m² is not ${area} m² within ${accuracy}`);
  if (Math.abs(part.exact.volume) > accuracy * area ** 1.5) failures.push(`${part.exact.tool}: exact.volume ${part.exact.volume} m³ is not the sheet's 0 within ${accuracy}`);
  return failures;
}

export function judgeAgreement(a: { glb: Uint8Array; report: Report }, b: { glb: Uint8Array; report: Report }, part: string): string[] {
  const failures: string[] = [];
  const [pa, pb] = [a, b].map((x) => x.report.parts.find((p) => p.name === part));
  if (!pa || !pb) return [`${part} is missing from a tool's report`];
  const accuracy = Math.max(pa.exact.accuracy, pb.exact.accuracy);
  for (const key of ['volume', 'area'] as const) {
    const [va, vb] = [pa.exact[key], pb.exact[key]];
    if (Math.abs(va - vb) > accuracy * Math.max(Math.abs(va), Math.abs(vb))) failures.push(`${part}: exact.${key} ${va} (${pa.exact.tool}) and ${vb} (${pb.exact.tool}) disagree past ${accuracy}`);
  }
  const volumes = [a, b].map((x, i) => meshVolume(readGlb(x.glb).filter((n) => n.name === [pa, pb][i]!.id).flatMap((n) => n.primitives)));
  const bound = Math.max(volumeBound(pa), volumeBound(pb));
  if (Math.abs(volumes[0]! - volumes[1]!) > bound) failures.push(`${part}: the meshes' volumes ${volumes[0]} and ${volumes[1]} m³ differ past the volume bound ${bound} m³`);
  return failures;
}

interface Occurrence { product: string; placement: Mat4 }
export interface Assembly { frame: Frame; products: Record<string, Vec3[]>; occurrences: Occurrence[] }

const PLACEMENT_M = 1e-9;

function nearest(points: Vec3[], q: Vec3): number {
  return Math.min(...points.map((p) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])));
}

function placedWithin(assembly: Assembly, occurrence: Occurrence, primitives: Primitive[]): boolean {
  const toMesh = multiply(fileToMesh(assembly.frame), occurrence.placement);
  const world = primitives.flatMap((p) => p.world);
  const tolerance = PLACEMENT_M + Math.max(...primitives.map((p) => p.tolerance));
  return assembly.products[occurrence.product]!.every((v) => nearest(world, apply(toMesh, v)) <= tolerance);
}

export function judgeKeep(glb: Uint8Array, assembly: Assembly): string[] {
  const failures: string[] = [];
  const nodes = readGlb(glb);
  if (nodes.length !== assembly.occurrences.length) failures.push(`keep: ${nodes.length} part nodes, not ${assembly.occurrences.length}`);
  if (new Set(nodes.map((n) => n.name)).size !== nodes.length) failures.push('keep: node names are not unique');
  const products = [...new Set(assembly.occurrences.map((o) => o.product))];
  const toMesh = fileToMesh(assembly.frame);
  const fromMesh = invertAffine(toMesh);
  for (const product of products) {
    const occurrences = assembly.occurrences.filter((o) => o.product === product);
    const held = nodes.filter((n) => occurrences.some((o) => placedWithin(assembly, o, n.primitives)));
    const meshes = new Set(held.map((n) => n.mesh));
    if (meshes.size !== 1) failures.push(`keep: ${product}'s ${occurrences.length} occurrences use ${meshes.size} meshes, not one shared mesh`);
    const unplaced = occurrences.filter((o) => !held.some((n) => placedWithin(assembly, o, n.primitives)));
    if (unplaced.length > 0) failures.push(`keep: ${unplaced.length} ${product} placements from the file aren't in the mesh within ${PLACEMENT_M} m`);
    const first = held.find((n) => placedWithin(assembly, occurrences[0]!, n.primitives));
    if (!first) continue;
    const local = first.primitives.flatMap((p) => p.local);
    for (const occurrence of occurrences.slice(1)) {
      const relative = multiply(toMesh, multiply(occurrence.placement, multiply(invertAffine(occurrences[0]!.placement), fromMesh)));
      const expected = local.map((v) => apply(multiply(relative, first.world), v));
      const match = held.some((n) => n.mesh === first.mesh && expected.every((e, i) => {
        const w = apply(n.world, local[i]!);
        return Math.hypot(w[0] - e[0], w[1] - e[1], w[2] - e[2]) <= PLACEMENT_M;
      }));
      if (!match) failures.push(`keep: a ${product} placement relative to the first ${product} isn't in the mesh within ${PLACEMENT_M} m`);
    }
  }
  return failures;
}

export function judgeFlatten(glb: Uint8Array, report: Report, assembly: Assembly): string[] {
  const failures: string[] = [];
  const nodes = readGlb(glb);
  if (nodes.length !== 1) return [`flatten: ${nodes.length} mesh nodes, not one`];
  const primitives = nodes[0]!.primitives;
  const bodies = assembly.occurrences.length;
  if (report.parts.length !== bodies) failures.push(`flatten: ${report.parts.length} parts, not ${bodies}`);
  if (primitives.length !== bodies) failures.push(`flatten: ${primitives.length} primitives, not ${bodies}`);
  const names = report.parts.map((p) => p.name);
  if (names.some((n) => n === '') || new Set(names).size !== names.length || new Set(report.parts.map((p) => p.id)).size !== names.length) failures.push('flatten: part names or IDs are empty or repeated');
  const unplaced = assembly.occurrences.filter((o) => !primitives.some((p) => placedWithin(assembly, o, [p])));
  if (unplaced.length > 0) failures.push(`flatten: ${unplaced.length} bodies aren't at the file's placements within ${PLACEMENT_M} m`);
  return failures;
}
