export type Vec3 = [number, number, number];
export type Mat4 = number[];
export type Line = { [key: string]: any };

export interface Primitive { positions: Vec3[]; triangles: [number, number, number][] }
export interface Placed { name: string; mesh: number; world: Mat4; primitives: Primitive[] }
export interface Gltf { json: Line; placed: Placed[]; roots: number }

export const AC = {
  1: 'AC1 #470.9198a8e2', 2: 'AC2 #470.d36f8a60', 3: 'AC3 #470.fc00aa48',
  7: 'AC7 #470.d1b8d15f', 8: 'AC8 #470.44476422', 9: 'AC9 #470.16f44991',
} as const;

export const MM = 0.001;
const F32 = 2 ** -23;

export const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return out;
}
export function invertRigid(m: Mat4): Mat4 {
  const r = [0, 1, 2].map((i) => [0, 1, 2].map((j) => m[j * 4 + i]!));
  const t = [m[12]!, m[13]!, m[14]!];
  const out = [...IDENTITY];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) out[j * 4 + i] = r[j]![i]!;
  for (let i = 0; i < 3; i++) out[12 + i] = -(r[i]![0]! * t[0]! + r[i]![1]! * t[1]! + r[i]![2]! * t[2]!);
  return out;
}
export const apply = (m: Mat4, p: Vec3): Vec3 => [0, 1, 2].map((i) => m[i]! * p[0] + m[4 + i]! * p[1] + m[8 + i]! * p[2] + m[12 + i]!) as Vec3;

function local(node: Line): Mat4 {
  if (Array.isArray(node.matrix)) return node.matrix as number[];
  const [x, y, z, w] = (node.rotation ?? [0, 0, 0, 1]) as number[];
  const [sx, sy, sz] = (node.scale ?? [1, 1, 1]) as number[];
  const t = (node.translation ?? [0, 0, 0]) as number[];
  return [
    (1 - 2 * (y! * y! + z! * z!)) * sx!, 2 * (x! * y! + z! * w!) * sx!, 2 * (x! * z! - y! * w!) * sx!, 0,
    2 * (x! * y! - z! * w!) * sy!, (1 - 2 * (x! * x! + z! * z!)) * sy!, 2 * (y! * z! + x! * w!) * sy!, 0,
    2 * (x! * z! + y! * w!) * sz!, 2 * (y! * z! - x! * w!) * sz!, (1 - 2 * (x! * x! + y! * y!)) * sz!, 0,
    t[0]!, t[1]!, t[2]!, 1,
  ];
}

export function readGlb(bytes: Buffer): Gltf {
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8')) as Line;
  const bin = bytes.subarray(20 + jsonLength + 8);
  const read = (a: number): number[] => {
    const acc = json.accessors[a] as Line;
    const v = json.bufferViews[acc.bufferView] as Line;
    const width = acc.type === 'VEC3' ? 3 : 1;
    const size = acc.componentType === 5123 ? 2 : 4;
    const at = bin.byteOffset + (v.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const buf = bin.buffer.slice(at, at + acc.count * width * size);
    return Array.from(acc.componentType === 5126 ? new Float32Array(buf) : acc.componentType === 5123 ? new Uint16Array(buf) : new Uint32Array(buf));
  };
  const primitivesOf = (m: number): Primitive[] => ((json.meshes[m] as Line).primitives as Line[]).map((prim) => {
    const flat = read(prim.attributes.POSITION);
    const idx = prim.indices === undefined ? flat.map((_, i) => i).filter((i) => i < flat.length / 3) : read(prim.indices);
    return {
      positions: Array.from({ length: flat.length / 3 }, (_, i) => [flat[3 * i]!, flat[3 * i + 1]!, flat[3 * i + 2]!] as Vec3),
      triangles: Array.from({ length: idx.length / 3 }, (_, i) => [idx[3 * i]!, idx[3 * i + 1]!, idx[3 * i + 2]!] as [number, number, number]),
    };
  });
  const nodes = (json.nodes ?? []) as Line[];
  const placed: Placed[] = [];
  const walk = (i: number, parent: Mat4): void => {
    const n = nodes[i]!;
    const world = multiply(parent, local(n));
    if (n.mesh !== undefined) placed.push({ name: String(n.name ?? ''), mesh: n.mesh as number, world, primitives: primitivesOf(n.mesh as number) });
    for (const c of (n.children ?? []) as number[]) walk(c, world);
  };
  const roots = ((json.scenes?.[json.scene ?? 0]?.nodes ?? []) as number[]);
  for (const r of roots) walk(r, IDENTITY);
  return { json, placed, roots: roots.length };
}

export function worldTriangles(p: Placed): [Vec3, Vec3, Vec3][] {
  return p.primitives.flatMap((prim) => {
    const w = prim.positions.map((q) => apply(p.world, q));
    return prim.triangles.map(([a, b, c]) => [w[a]!, w[b]!, w[c]!] as [Vec3, Vec3, Vec3]);
  });
}
export const worldPoints = (p: Placed): Vec3[] => p.primitives.flatMap((prim) => prim.positions.map((q) => apply(p.world, q)));

export function measure(tris: [Vec3, Vec3, Vec3][]): { volume: number; area: number } {
  let volume = 0;
  let area = 0;
  for (const [a, b, c] of tris) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    area += Math.hypot(n[0]!, n[1]!, n[2]!) / 2;
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return { volume, area };
}

export const toFile = (q: Vec3, unit = MM): Vec3 => [q[0] / unit, -q[2] / unit, q[1] / unit];

export type Surface = (p: Vec3) => number;
const rho = (p: Vec3): number => Math.hypot(p[0], p[1]);
export const SURFACES: Record<string, { solid: boolean; surface: Surface; diagonal: number; area: number; volume: number }> = {
  box: { solid: true, surface: (p) => Math.min(Math.abs(p[0]), Math.abs(p[0] - 2), Math.abs(p[1]), Math.abs(p[1] - 3), Math.abs(p[2]), Math.abs(p[2] - 4)), diagonal: Math.hypot(2, 3, 4), area: 52, volume: 24 },
  plate_with_hole: { solid: false, surface: (p) => Math.abs(p[2]), diagonal: Math.hypot(6, 4), area: 24 - Math.PI, volume: 0 },
  cylinder: { solid: true, surface: (p) => Math.min(Math.abs(rho(p) - 1.5), rho(p) <= 1.5 ? Math.min(Math.abs(p[2]), Math.abs(p[2] - 4)) : Infinity), diagonal: Math.hypot(3, 3, 4), area: 2 * Math.PI * 1.5 * 4 + 2 * Math.PI * 1.5 ** 2, volume: Math.PI * 1.5 ** 2 * 4 },
  cylinder_u_seam: { solid: false, surface: (p) => Math.abs(rho(p) - 2), diagonal: NaN, area: NaN, volume: NaN },
  sphere: { solid: true, surface: (p) => Math.abs(Math.hypot(...p) - 2), diagonal: Math.hypot(4, 4, 4), area: 4 * Math.PI * 4, volume: (4 / 3) * Math.PI * 8 },
  sphere_u_seam: { solid: false, surface: (p) => Math.abs(Math.hypot(...p) - 2), diagonal: NaN, area: NaN, volume: NaN },
  torus: { solid: true, surface: (p) => Math.abs(Math.hypot(rho(p) - 4, p[2]) - 1.2), diagonal: Math.hypot(10.4, 10.4, 2.4), area: 4 * Math.PI ** 2 * 4 * 1.2, volume: 2 * Math.PI ** 2 * 4 * 1.2 ** 2 },
  torus_u_seam: { solid: false, surface: (p) => Math.abs(Math.hypot(rho(p) - 4, p[2]) - 1), diagonal: NaN, area: NaN, volume: NaN },
  torus_v_seam: { solid: false, surface: (p) => Math.abs(Math.hypot(rho(p) - 4, p[2]) - 1), diagonal: NaN, area: NaN, volume: NaN },
};

export const diagonalOf = (points: Vec3[]): number => Math.hypot(...[0, 1, 2].map((k) => Math.max(...points.map((p) => p[k]!)) - Math.min(...points.map((p) => p[k]!))));
export const exactOf = (part: Line): { volume: number; area: number; accuracy: number } => (part?.exact ?? {}) as { volume: number; area: number; accuracy: number };

export function surfaceFailures(fixture: string, mesh: Gltf, report: Line, errorRatio = 0.001): string[] {
  const s = SURFACES[fixture]!;
  const found: string[] = [];
  const parts = (report.parts ?? []) as Line[];
  if (mesh.placed.length !== 1 || parts.length !== 1) return [`${fixture}: ${mesh.placed.length} mesh nodes and ${parts.length} report parts, not one body`];
  const p = mesh.placed[0]!;
  const part = parts[0]!;
  const points = worldPoints(p);
  const diagonal = Number.isFinite(s.diagonal) ? s.diagonal * MM : diagonalOf(points);
  const target = errorRatio * diagonal;
  const nodeTol = 1e-7 * MM + 2 * F32 * diagonal;
  const off = points.map((q) => s.surface(toFile(q)) * MM).reduce((m, d) => Math.max(m, d), 0);
  if (off > nodeTol) found.push(`${fixture}: a mesh vertex lies ${off.toExponential(3)} m off the exact surface, past ${nodeTol.toExponential(3)} m (BRepMesh_IncrementalMesh_Test: every node on the surface)`);
  let worst = 0;
  for (const [a, b, c] of worldTriangles(p)) {
    const probes: Vec3[] = [[(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]];
    for (const [u, v] of [[a, b], [b, c], [c, a]] as [Vec3, Vec3][]) probes.push([(u[0] + v[0]) / 2, (u[1] + v[1]) / 2, (u[2] + v[2]) / 2]);
    for (const q of probes) worst = Math.max(worst, s.surface(toFile(q)) * MM);
  }
  if (worst > target + nodeTol) found.push(`${fixture}: a triangle's centroid or edge midpoint lies ${worst.toExponential(3)} m from the exact surface, past the target ${target.toExponential(3)} m (error 0.001 of the bounds diagonal)`);
  const said = Number(part.error?.measured);
  if (!(said <= target)) found.push(`${fixture}: the report's error.measured ${String(part.error?.measured)} isn't within the target ${target.toExponential(3)} m`);
  if (Number.isFinite(said) && said + nodeTol < worst) found.push(`${fixture}: the report's error.measured ${said.toExponential(3)} m is below the ${worst.toExponential(3)} m the mesh shows`);
  if (s.solid) found.push(...volumeFailures(fixture, measure(worldTriangles(p)).volume, part));
  return found;
}

export function volumeFailures(name: string, meshVolume: number, part: Line): string[] {
  const e = exactOf(part);
  const measured = Number(part.error?.measured);
  if (!(e.volume > 0 && e.area > 0 && e.accuracy > 0 && e.accuracy <= 1e-6 && measured >= 0)) return [`${name}: the report gives no exact volume, area and accuracy of 1e-6 or finer, or no error.measured: ${JSON.stringify({ exact: part.exact, error: part.error })}`];
  const bound = e.accuracy * e.volume + measured * e.area;
  const gap = Math.abs(meshVolume - e.volume);
  return gap > bound ? [`${name}: the mesh volume ${meshVolume.toExponential(6)} m³ is ${gap.toExponential(3)} m³ from exact.volume ${e.volume.toExponential(6)} m³, past the bound ${bound.toExponential(3)} m³`] : [];
}

export function closedFormFailures(fixture: string, part: Line): string[] {
  const s = SURFACES[fixture]!;
  const e = exactOf(part);
  const found: string[] = [];
  if (!(e.accuracy > 0 && e.accuracy <= 1e-6)) found.push(`${fixture}: exact.accuracy ${String(e.accuracy)} isn't 1e-6 or finer`);
  const area = s.area * MM ** 2;
  const volume = s.volume * MM ** 3;
  if (!(Math.abs(e.area - area) <= e.accuracy * area)) found.push(`${fixture}: exact.area ${String(e.area)} m² is not within exact.accuracy × ${area.toExponential(9)} m² of the closed form`);
  const volumeTol = volume > 0 ? e.accuracy * volume : e.accuracy * area ** 1.5;
  if (!(Math.abs(e.volume - volume) <= volumeTol)) found.push(`${fixture}: exact.volume ${String(e.volume)} m³ is not within ${volumeTol.toExponential(3)} m³ of the closed form ${volume.toExponential(9)} m³`);
  return found;
}

export interface ToolRun { tool: string; mesh: Gltf; report: Line }
export function agreementFailures(file: string, a: ToolRun, b: ToolRun): string[] {
  const found: string[] = [];
  const pa = (a.report.parts ?? []) as Line[];
  const pb = (b.report.parts ?? []) as Line[];
  if (pa.length === 0 || pa.length !== pb.length) return [`${file}: ${a.tool} gives ${pa.length} parts and ${b.tool} ${pb.length}`];
  const meshOf = (r: ToolRun, id: string) => r.mesh.placed.filter((p) => p.name === id);
  for (const x of pa) {
    const y = pb.find((q) => q.id === x.id);
    if (!y) { found.push(`${file}: ${b.tool} has no part ${String(x.id)}`); continue; }
    const ex = exactOf(x);
    const ey = exactOf(y);
    const acc = Math.max(ex.accuracy, ey.accuracy);
    if (!(Math.abs(ex.area - ey.area) <= acc * Math.max(ex.area, ey.area))) found.push(`${file} ${String(x.id)}: exact.area ${ex.area} (${a.tool}) and ${ey.area} (${b.tool}) differ past accuracy ${acc}`);
    if (x.solid !== true || y.solid !== true) continue;
    if (!(Math.abs(ex.volume - ey.volume) <= acc * Math.max(ex.volume, ey.volume))) found.push(`${file} ${String(x.id)}: exact.volume ${ex.volume} (${a.tool}) and ${ey.volume} (${b.tool}) differ past accuracy ${acc}`);
    const va = meshOf(a, String(x.id)).reduce((s, p) => s + measure(worldTriangles(p)).volume, 0);
    const vb = meshOf(b, String(x.id)).reduce((s, p) => s + measure(worldTriangles(p)).volume, 0);
    const bound = ex.accuracy * ex.volume + Number(x.error?.measured) * ex.area + ey.accuracy * ey.volume + Number(y.error?.measured) * ey.area;
    if (!(Math.abs(va - vb) <= bound)) found.push(`${file} ${String(x.id)}: mesh volumes ${va.toExponential(6)} and ${vb.toExponential(6)} m³ differ past the two jobs' volume bounds ${bound.toExponential(3)} m³`);
  }
  return found;
}

export interface Occurrence { part: 'bracket' | 'bolt'; place: Mat4 }
export const TURN: Mat4 = [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1];
export const inMesh = (fileMatrix: Mat4, unit = MM): Mat4 => {
  const t = multiply(TURN, fileMatrix);
  return [...t.slice(0, 12), t[12]! * unit, t[13]! * unit, t[14]! * unit, 1];
};

export function keepFailures(mesh: Gltf, occurrences: Occurrence[]): string[] {
  const found: string[] = [];
  const nodes = mesh.placed;
  if (nodes.length !== occurrences.length) return [`keep: ${nodes.length} part nodes, not ${occurrences.length}`];
  if (new Set(nodes.map((n) => n.name)).size !== nodes.length) found.push(`keep: part node names repeat: ${nodes.map((n) => n.name).join(', ')}`);
  const bolts = nodes.filter((n) => /bolt/i.test(n.name));
  const brackets = nodes.filter((n) => /bracket/i.test(n.name));
  if (brackets.length !== 1 || bolts.length !== 4) return [...found, `keep: ${brackets.length} bracket nodes and ${bolts.length} bolt nodes, not 1 and 4: ${nodes.map((n) => n.name).join(', ')}`];
  if (new Set(bolts.map((b) => b.mesh)).size !== 1) found.push(`keep: the four bolts use meshes ${bolts.map((b) => b.mesh).join(', ')}, not one shared mesh`);
  if (bolts[0]!.mesh === brackets[0]!.mesh) found.push('keep: the bracket shares the bolts\' mesh');
  const expected = occurrences.filter((o) => o.part === 'bolt').map((o) => inMesh(o.place));
  const base = invertRigid(expected[0]!);
  const seen = bolts.map((b) => b.world);
  const seenBase = invertRigid(seen[0]!);
  const unmatched = expected.map((e) => multiply(e, base)).filter((rel) => !seen.some((w) => {
    const got = multiply(w, seenBase);
    return [12, 13, 14].every((i) => Math.abs(got[i]! - rel[i]!) <= 1e-9) && [0, 1, 2, 4, 5, 6, 8, 9, 10].every((i) => Math.abs(got[i]! - rel[i]!) <= 1e-9);
  }));
  if (unmatched.length) found.push(`keep: ${unmatched.length} bolt placements relative to the first bolt aren't in the mesh within 1e-9 m`);
  return found;
}

export function placedBoxFailures(mesh: Gltf, name: RegExp, min: Vec3, max: Vec3, places: Mat4[]): string[] {
  const nodes = mesh.placed.filter((n) => name.test(n.name));
  const found: string[] = [];
  for (const place of places) {
    const m = inMesh(place);
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => apply(m, [(i & 1 ? max[0] : min[0]) * MM, (i & 2 ? max[1] : min[1]) * MM, (i & 4 ? max[2] : min[2]) * MM]));
    const tol = 1e-9 + 4 * F32 * 0.1;
    const hit = nodes.some((n) => {
      const pts = worldPoints(n);
      return corners.every((c) => pts.some((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) <= tol));
    });
    if (!hit) found.push(`no ${name} node has the corners of the occurrence at [${[m[12], m[13], m[14]].map((v) => v!.toPrecision(6)).join(', ')}] m`);
  }
  return found;
}

export function flattenFailures(mesh: Gltf, report: Line): string[] {
  const found: string[] = [];
  const ids = ((report.parts ?? []) as Line[]).map((p) => String(p.id));
  if (mesh.placed.length !== 1) found.push(`flatten: ${mesh.placed.length} mesh nodes, not one`);
  if (ids.length !== 5 || new Set(ids).size !== 5) found.push(`flatten: the report names parts ${ids.join(', ')}, not five distinct ones`);
  const prims = mesh.placed.reduce((s, p) => s + p.primitives.length, 0);
  if (mesh.placed.length === 1 && prims !== 5) found.push(`flatten: the one node holds ${prims} primitives, not one a body`);
  return found;
}

export function failedFaceFailures(value: Line, meshesBefore: number, meshesAfter: number): string[] {
  const found: string[] = [];
  const reason = String(value.reason ?? JSON.stringify(value));
  if (value.status !== 'failed') found.push(`the job is ${String(value.status)}, not failed`);
  if (!/\bbody\b/i.test(reason)) found.push(`the failure doesn't name the body: ${reason.slice(0, 300)}`);
  if (!/#f\d+|\bf\d+\b|\bface \d+/i.test(reason)) found.push(`the failure doesn't name the face: ${reason.slice(0, 300)}`);
  if (value.outputs !== undefined) found.push(`the failed job names outputs ${JSON.stringify(value.outputs).slice(0, 300)}`);
  if (meshesAfter !== meshesBefore) found.push(`${meshesAfter - meshesBefore} mesh assets were written`);
  return found;
}

export function servoFailures(mesh: Gltf, report: Line): string[] {
  const parts = (report.parts ?? []) as Line[];
  const found: string[] = [];
  if (!parts.length) found.push('the servo reports no parts');
  for (const part of parts) {
    const nodes = mesh.placed.filter((p) => p.name === part.id);
    if (nodes.length !== 1) { found.push(`the body ${String(part.id)} is ${nodes.length} named parts, not one`); continue; }
    if (!(Number(part.error?.measured) <= Number(part.error?.target))) found.push(`the body ${String(part.id)}'s error.measured ${String(part.error?.measured)} isn't within its target ${String(part.error?.target)}`);
    found.push(...volumeFailures(String(part.id), measure(worldTriangles(nodes[0]!)).volume, part));
  }
  return found;
}
