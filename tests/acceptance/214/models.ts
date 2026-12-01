export type V3 = [number, number, number];
export type ArrayType = 'bool' | 'i32' | 'f64' | 'vec2' | 'vec3' | 'quat';
export type Writes = [name: string, type: ArrayType, count: number][];

export const FLICKS = 705_600_000;
export const FPS = 60;
export const flicksAtStep = (step: number): number => step * (FLICKS / FPS);

export const WRITES_AT = 4096;
const ELEMENT_BYTES: Record<ArrayType, number> = { bool: 4, i32: 4, f64: 8, vec2: 16, vec3: 24, quat: 32 };
const alignedTo8 = (bytes: number): number => Math.ceil(bytes / 8) * 8;

export function offsetsOf(writes: Writes): Record<string, number> {
  const out: Record<string, number> = {};
  let at = 0;
  for (const [name, type, count] of writes) {
    out[name] = WRITES_AT + at;
    at = alignedTo8(at + ELEMENT_BYTES[type] * count);
  }
  return out;
}
export const endOfWrites = (writes: Writes): number =>
  WRITES_AT + writes.reduce((at, [, type, count]) => alignedTo8(at + ELEMENT_BYTES[type] * count), 0);

export interface Mesh {
  chunks: number;
  maxVertices: number;
  maxIndices: number;
  positions: Float64Array;
  indices: Int32Array;
  counts: Int32Array;
  normals?: Float64Array;
  colors?: Float64Array;
}
function emptyMesh(chunks: number, maxVertices: number, maxIndices: number): Mesh {
  return {
    chunks, maxVertices, maxIndices,
    positions: new Float64Array(chunks * maxVertices * 3), indices: new Int32Array(chunks * maxIndices), counts: new Int32Array(chunks * 2),
  };
}
export const vertexCount = (m: Mesh, chunk: number): number => m.counts[2 * chunk]!;
export const indexCount = (m: Mesh, chunk: number): number => m.counts[2 * chunk + 1]!;
export const trianglesOf = (m: Mesh): number => Array.from({ length: m.chunks }, (_, c) => indexCount(m, c) / 3).reduce((a, b) => a + b, 0);
export function vertexOf(m: Mesh, chunk: number, v: number): V3 {
  const o = (chunk * m.maxVertices + v) * 3;
  return [m.positions[o]!, m.positions[o + 1]!, m.positions[o + 2]!];
}
export function weldedVerticesOf(m: Mesh): number {
  const seen = new Set<string>();
  for (let c = 0; c < m.chunks; c++) for (let v = 0; v < vertexCount(m, c); v++) seen.add(vertexOf(m, c, v).join(','));
  return seen.size;
}
export function boundsOf(m: Mesh, chunk: number): { min: V3; max: V3 } {
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < vertexCount(m, chunk); v++) {
    const p = vertexOf(m, chunk, v);
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k]!, p[k]!); max[k] = Math.max(max[k]!, p[k]!); }
  }
  return { min, max };
}

export const FACE_CORNERS: readonly (readonly V3[])[] = [
  [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]],
  [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
  [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]],
  [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
  [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
  [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]],
];
export const TOP = 0;
export const BOTTOM = 1;
export const SIDE_STEPS: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const QUAD = [0, 1, 2, 0, 2, 3] as const;

export const DIG = {
  chunks: 4, cells: 32, cell: 0.5, maxVertices: 16_384, maxIndices: 24_576, carveStep: 120, carvedChunk: 2,
  tunnel: { x0: 76, x1: 84, y0: 6, y1: 12 }, faultStep: 50, faultChunk: 1, faultAt: 100, faultPast: 7,
} as const;
export const DIG_WRITES: Writes = [
  ['positions', 'vec3', DIG.chunks * DIG.maxVertices], ['indices', 'i32', DIG.chunks * DIG.maxIndices], ['counts', 'i32', DIG.chunks * 2],
];
export type DigFault = 'none' | 'index' | 'nan';

export function groundCells(x: number, z: number): number {
  const terrace = ((x >> 3) + (z >> 3)) & 3;
  const local = x & 31;
  const pit = local >= 18 && local < 26 && z >= 18 && z < 26 ? 6 : 0;
  return 24 - terrace - pit;
}
const insideTerrain = (x: number, z: number): boolean => x >= 0 && x < DIG.chunks * DIG.cells && z >= 0 && z < DIG.cells;
const neighbourCells = (x: number, z: number): number => (insideTerrain(x, z) ? groundCells(x, z) : 0);
export const inTunnel = (x: number, y: number): boolean => x >= DIG.tunnel.x0 && x < DIG.tunnel.x1 && y >= DIG.tunnel.y0 && y < DIG.tunnel.y1;

function meshDugChunk(m: Mesh, chunk: number, carved: boolean): void {
  let v = 0;
  let n = 0;
  const face = (x: number, y: number, z: number, f: number): void => {
    const cell = [x, y, z] as const;
    FACE_CORNERS[f]!.forEach((corner, i) => {
      const o = (chunk * m.maxVertices + v + i) * 3;
      for (let k = 0; k < 3; k++) m.positions[o + k] = DIG.cell * (cell[k]! + corner[k]!);
    });
    QUAD.forEach((q, i) => { m.indices[chunk * m.maxIndices + n + i] = v + q; });
    v += 4;
    n += 6;
  };
  for (let z = 0; z < DIG.cells; z++) {
    for (let lx = 0; lx < DIG.cells; lx++) {
      const x = chunk * DIG.cells + lx;
      const h = groundCells(x, z);
      face(x, h - 1, z, TOP);
      SIDE_STEPS.forEach(([dx, dz], d) => {
        for (let y = neighbourCells(x + dx, z + dz); y < h; y++) if (!(carved && inTunnel(x, y))) face(x, y, z, d + 2);
      });
      if (carved) {
        if (inTunnel(x, DIG.tunnel.y0)) { face(x, DIG.tunnel.y0 - 1, z, TOP); face(x, DIG.tunnel.y1, z, BOTTOM); }
        if (x === DIG.tunnel.x0 - 1) for (let y = DIG.tunnel.y0; y < DIG.tunnel.y1; y++) face(x, y, z, 2);
        if (x === DIG.tunnel.x1) for (let y = DIG.tunnel.y0; y < DIG.tunnel.y1; y++) face(x, y, z, 3);
      }
    }
  }
  m.counts[2 * chunk] = v;
  m.counts[2 * chunk + 1] = n;
}

export function dugTerrainAfter(step: number, fault: DigFault = 'none'): Mesh {
  const m = emptyMesh(DIG.chunks, DIG.maxVertices, DIG.maxIndices);
  for (let c = 0; c < DIG.chunks; c++) meshDugChunk(m, c, false);
  if (step >= DIG.faultStep && fault === 'index') m.indices[DIG.faultChunk * DIG.maxIndices + DIG.faultAt] = vertexCount(m, DIG.faultChunk) + DIG.faultPast;
  if (step >= DIG.faultStep && fault === 'nan') m.positions[(DIG.faultChunk * DIG.maxVertices + DIG.faultAt) * 3 + 1] = Number.NaN;
  if (step >= DIG.carveStep) meshDugChunk(m, DIG.carvedChunk, true);
  return m;
}
export const terraceTopOf = (chunk: number): V3 => [chunk * DIG.cells * DIG.cell + 2, groundCells(chunk * DIG.cells + 4, 4) * DIG.cell, 2];
export const TERRAIN_SIZE: V3 = [DIG.chunks * DIG.cells * DIG.cell, 24 * DIG.cell, DIG.cells * DIG.cell];

export const LIFT = { chunks: 4, maxVertices: 24, maxIndices: 36, raiseStep: 200, raisedChunk: 3, raise: 40, size: 2, pitch: 4 } as const;
export const LIFT_WRITES: Writes = [
  ['positions', 'vec3', LIFT.chunks * LIFT.maxVertices], ['indices', 'i32', LIFT.chunks * LIFT.maxIndices], ['counts', 'i32', LIFT.chunks * 2],
];
export function liftedBoxesAfter(step: number): Mesh {
  const m = emptyMesh(LIFT.chunks, LIFT.maxVertices, LIFT.maxIndices);
  for (let c = 0; c < LIFT.chunks; c++) {
    FACE_CORNERS.forEach((corners, f) => {
      corners.forEach((corner, i) => {
        const o = (c * LIFT.maxVertices + 4 * f + i) * 3;
        m.positions[o] = LIFT.pitch * c + LIFT.size * corner[0];
        m.positions[o + 1] = LIFT.size * corner[1];
        m.positions[o + 2] = LIFT.size * corner[2];
      });
      QUAD.forEach((q, i) => { m.indices[c * LIFT.maxIndices + 6 * f + i] = 4 * f + q; });
    });
    m.counts[2 * c] = LIFT.maxVertices;
    m.counts[2 * c + 1] = LIFT.maxIndices;
  }
  if (step >= LIFT.raiseStep) for (let v = 0; v < LIFT.maxVertices; v++) m.positions[(LIFT.raisedChunk * LIFT.maxVertices + v) * 3 + 1]! += LIFT.raise;
  return m;
}
export const liftedBoxCentre = (chunk: number, step: number): V3 =>
  [LIFT.pitch * chunk + LIFT.size / 2, LIFT.size / 2 + (chunk === LIFT.raisedChunk && step >= LIFT.raiseStep ? LIFT.raise : 0), LIFT.size / 2];

export const SHEET = { chunks: 2, quads: 3000, across: 60, maxVertices: 12_000, maxIndices: 18_000, movingChunk: 1, cell: 0.1, apart: 70, lift: 0.01 } as const;
export const SHEET_WRITES: Writes = [
  ['positions', 'vec3', SHEET.chunks * SHEET.maxVertices], ['normals', 'vec3', SHEET.chunks * SHEET.maxVertices],
  ['indices', 'i32', SHEET.chunks * SHEET.maxIndices], ['counts', 'i32', SHEET.chunks * 2],
];
export const sheetHeight = (chunk: number, quad: number, step: number): number =>
  (chunk === SHEET.movingChunk ? SHEET.lift * ((7 * quad + 13 * step) % 32) : 0);
export function sheetAfter(step: number): Mesh {
  const m = emptyMesh(SHEET.chunks, SHEET.maxVertices, SHEET.maxIndices);
  m.normals = new Float64Array(SHEET.chunks * SHEET.maxVertices * 3);
  for (let c = 0; c < SHEET.chunks; c++) {
    for (let q = 0; q < SHEET.quads; q++) {
      const gx = q % SHEET.across;
      const gz = Math.floor(q / SHEET.across);
      FACE_CORNERS[TOP]!.forEach((corner, i) => {
        const o = (c * SHEET.maxVertices + 4 * q + i) * 3;
        m.positions[o] = SHEET.cell * (gx + corner[0] + SHEET.apart * c);
        m.positions[o + 1] = sheetHeight(c, q, step);
        m.positions[o + 2] = SHEET.cell * (gz + corner[2]);
        m.normals![o + 1] = 1;
      });
      QUAD.forEach((k, i) => { m.indices[c * SHEET.maxIndices + 6 * q + i] = 4 * q + k; });
    }
    m.counts[2 * c] = SHEET.maxVertices;
    m.counts[2 * c + 1] = SHEET.maxIndices;
  }
  return m;
}

export const CLOTH = {
  nu: 20, nv: 14, spacing: 0.1, left: -0.95, top: 3, damping: 0.99, dt2: 1 / 3600, gravity: -9.81, windBase: 4, windSwing: 4, windPeriod: 30,
  passes: 4,
} as const;
export const CLOTH_COUNT = CLOTH.nu * CLOTH.nv;
export const clothWrites = (count: number = CLOTH_COUNT): Writes => [['positions', 'vec3', count]];
export const FALL = CLOTH.gravity * CLOTH.dt2;

export function clothRest(): Float64Array {
  const p = new Float64Array(CLOTH_COUNT * 3);
  for (let i = 0; i < CLOTH_COUNT; i++) {
    p[3 * i] = CLOTH.left + CLOTH.spacing * (i % CLOTH.nu);
    p[3 * i + 1] = CLOTH.top - CLOTH.spacing * Math.floor(i / CLOTH.nu);
    p[3 * i + 2] = 0;
  }
  return p;
}
function link(p: Float64Array, a: number, b: number): void {
  const dx = p[3 * b]! - p[3 * a]!;
  const dy = p[3 * b + 1]! - p[3 * a + 1]!;
  const dz = p[3 * b + 2]! - p[3 * a + 2]!;
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (!(len > 0)) return;
  let f = (len - CLOTH.spacing) / len;
  if (a < CLOTH.nu) {
    p[3 * b] = p[3 * b]! - dx * f;
    p[3 * b + 1] = p[3 * b + 1]! - dy * f;
    p[3 * b + 2] = p[3 * b + 2]! - dz * f;
    return;
  }
  f *= 0.5;
  p[3 * a] = p[3 * a]! + dx * f;
  p[3 * a + 1] = p[3 * a + 1]! + dy * f;
  p[3 * a + 2] = p[3 * a + 2]! + dz * f;
  p[3 * b] = p[3 * b]! - dx * f;
  p[3 * b + 1] = p[3 * b + 1]! - dy * f;
  p[3 * b + 2] = p[3 * b + 2]! - dz * f;
}
export function clothStepped(p: Float64Array, prev: Float64Array, step: number): void {
  for (let i = CLOTH.nu; i < CLOTH_COUNT; i++) {
    const gust = (step + 3 * (i % CLOTH.nu)) % CLOTH.windPeriod < CLOTH.windPeriod / 2 ? 1 : -1;
    const wind = CLOTH.windBase + CLOTH.windSwing * gust;
    const [x, y, z] = [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!];
    const [ox, oy, oz] = [prev[3 * i]!, prev[3 * i + 1]!, prev[3 * i + 2]!];
    prev[3 * i] = x;
    prev[3 * i + 1] = y;
    prev[3 * i + 2] = z;
    p[3 * i] = x + (x - ox) * CLOTH.damping;
    p[3 * i + 1] = y + (y - oy) * CLOTH.damping + FALL;
    p[3 * i + 2] = z + (z - oz) * CLOTH.damping + wind * CLOTH.dt2;
  }
  for (let pass = 0; pass < CLOTH.passes; pass++) {
    for (let r = 0; r < CLOTH.nv; r++) {
      for (let c = 0; c < CLOTH.nu; c++) {
        const i = r * CLOTH.nu + c;
        if (c + 1 < CLOTH.nu && r > 0) link(p, i, i + 1);
        if (r + 1 < CLOTH.nv) link(p, i, i + CLOTH.nu);
      }
    }
  }
}
export function clothThrough(lastStep: number): Float64Array[] {
  const p = clothRest();
  const prev = clothRest();
  const out = [p.slice()];
  for (let k = 1; k <= lastStep; k++) { clothStepped(p, prev, k); out.push(p.slice()); }
  return out;
}

export const SCOTT = {
  ni: 128, nj: 256, chunks: 8, rows: 32, maxVertices: 4096, maxIndices: 128 * 31 * 6, major: 2, minor: 1,
  du: 0.16, dv: 0.08, feed: 0.035, kill: 0.06, seedU: 0.5, seedV: 0.25,
} as const;
export const SCOTT_CELLS = SCOTT.ni * SCOTT.nj;
export const SCOTT_WRITES: Writes = [
  ['positions', 'vec3', SCOTT_CELLS], ['colors', 'quat', SCOTT_CELLS], ['indices', 'i32', SCOTT.chunks * SCOTT.maxIndices], ['counts', 'i32', SCOTT.chunks * 2],
];
export const FEED_KILL = SCOTT.feed + SCOTT.kill;
export type ScottSeed = { block: readonly [i0: number, i1: number, j0: number, j1: number] } | { lattice: readonly [mask: number, below: number, shear: number] };
export interface ScottPlan { name: string; iterations: number; showFrom: number; holdFrom: number; seed: ScottSeed }
export const ONE_SPOT: ScottPlan = { name: 'one-spot', iterations: 1, showFrom: 0, holdFrom: 1_000_000, seed: { block: [29, 35, 109, 115] } };
export const GROWN_STEP = 600;
export const MANY_SPOTS: ScottPlan = { name: 'many-spots', iterations: 1, showFrom: GROWN_STEP, holdFrom: GROWN_STEP, seed: { lattice: [31, 10, 11] } };
export function scottSeededAt(seed: ScottSeed, i: number, j: number): boolean {
  if ('block' in seed) return i >= seed.block[0] && i < seed.block[1] && j >= seed.block[2] && j < seed.block[3];
  return ((i + (j >> 5) * seed.lattice[2]) & seed.lattice[0]) < seed.lattice[1] && (j & seed.lattice[0]) < seed.lattice[1];
}

export const minorAngle = (i: number): number => (2 * Math.PI * i) / SCOTT.ni;
export const majorAngle = (j: number): number => (2 * Math.PI * (SCOTT.rows * (j >> 5) + ((j & 31) * SCOTT.rows) / (SCOTT.rows - 1))) / SCOTT.nj;
export function torusPoint(i: number, j: number): V3 {
  const ring = SCOTT.major + SCOTT.minor * Math.cos(minorAngle(i));
  return [ring * Math.cos(majorAngle(j)), SCOTT.minor * Math.sin(minorAngle(i)), ring * Math.sin(majorAngle(j))];
}
export interface Field { u: Float64Array; v: Float64Array }
export function scottSeeded(plan: ScottPlan): Field {
  const f = { u: new Float64Array(SCOTT_CELLS).fill(1), v: new Float64Array(SCOTT_CELLS) };
  for (let j = 0; j < SCOTT.nj; j++) for (let i = 0; i < SCOTT.ni; i++) if (scottSeededAt(plan.seed, i, j)) { f.u[j * SCOTT.ni + i] = SCOTT.seedU; f.v[j * SCOTT.ni + i] = SCOTT.seedV; }
  return f;
}
export function scottIterated(f: Field): Field {
  const out = { u: new Float64Array(SCOTT_CELLS), v: new Float64Array(SCOTT_CELLS) };
  for (let j = 0; j < SCOTT.nj; j++) {
    const down = ((j - 1) & (SCOTT.nj - 1)) * SCOTT.ni;
    const up = ((j + 1) & (SCOTT.nj - 1)) * SCOTT.ni;
    const row = j * SCOTT.ni;
    for (let i = 0; i < SCOTT.ni; i++) {
      const left = row + ((i - 1) & (SCOTT.ni - 1));
      const right = row + ((i + 1) & (SCOTT.ni - 1));
      const u = f.u[row + i]!;
      const v = f.v[row + i]!;
      const lapU = f.u[left]! + f.u[right]! + (f.u[down + i]! + f.u[up + i]!) - 4 * u;
      const lapV = f.v[left]! + f.v[right]! + (f.v[down + i]! + f.v[up + i]!) - 4 * v;
      const uvv = u * v * v;
      out.u[row + i] = u + (SCOTT.du * lapU - uvv + SCOTT.feed * (1 - u));
      out.v[row + i] = v + (SCOTT.dv * lapV + uvv - FEED_KILL * v);
    }
  }
  return out;
}
export function scottColors(f: Field): Float64Array {
  const c = new Float64Array(SCOTT_CELLS * 4);
  for (let k = 0; k < SCOTT_CELLS; k++) {
    c[4 * k] = Math.min(1, 3 * f.v[k]!);
    c[4 * k + 1] = Math.max(0, 1 - f.u[k]!);
    c[4 * k + 2] = 0.3 + 0.5 * f.u[k]!;
    c[4 * k + 3] = 1;
  }
  return c;
}
export function scottColorsThrough(plan: ScottPlan, lastStep: number): Float64Array[] {
  let f = scottSeeded(plan);
  const blank = new Float64Array(SCOTT_CELLS * 4);
  const out: Float64Array[] = [plan.showFrom <= 0 ? scottColors(f) : blank];
  for (let k = 1; k <= lastStep; k++) {
    if (k < plan.holdFrom) for (let n = 0; n < plan.iterations; n++) f = scottIterated(f);
    out.push(k >= plan.showFrom ? scottColors(f) : out[k - 1]!);
  }
  return out;
}
const sameBits = (a: number, b: number): boolean => Object.is(a, b);
export function changedChunks(before: Float64Array, after: Float64Array, perElement: number, perChunk: number): number[] {
  const chunks = new Set<number>();
  for (let k = 0; k < after.length; k++) if (!sameBits(before[k]!, after[k]!)) chunks.add(Math.floor(k / perElement / perChunk));
  return [...chunks].sort((a, b) => a - b);
}
export const scottChunkTop = (chunk: number): V3 => torusPoint(SCOTT.ni / 4, chunk * SCOTT.rows + SCOTT.rows / 2);
export function torusMesh(): Mesh {
  const m = emptyMesh(SCOTT.chunks, SCOTT.maxVertices, SCOTT.maxIndices);
  for (let j = 0; j < SCOTT.nj; j++) for (let i = 0; i < SCOTT.ni; i++) m.positions.set(torusPoint(i, j), (j * SCOTT.ni + i) * 3);
  for (let c = 0; c < SCOTT.chunks; c++) {
    let n = c * SCOTT.maxIndices;
    for (let b = 0; b < SCOTT.rows - 1; b++) {
      for (let a = 0; a < SCOTT.ni; a++) {
        const v00 = b * SCOTT.ni + a;
        const v10 = b * SCOTT.ni + ((a + 1) & (SCOTT.ni - 1));
        for (const v of [v00, v10, v10 + SCOTT.ni, v00, v10 + SCOTT.ni, v00 + SCOTT.ni]) m.indices[n++] = v;
      }
    }
    m.counts[2 * c] = SCOTT.maxVertices;
    m.counts[2 * c + 1] = SCOTT.maxIndices;
  }
  return m;
}

export const ORACLE = { chunks: 5, maxVertices: 4, maxIndices: 6, soundIndices: [0, 1, 2, 1, 3, 2], pitch: 3, faultStep: 3, soundChunk: 4 } as const;
export const ORACLE_WRITES: Writes = [
  ['positions', 'vec3', ORACLE.chunks * ORACLE.maxVertices], ['indices', 'i32', ORACLE.chunks * ORACLE.maxIndices], ['counts', 'i32', ORACLE.chunks * 2],
];
export function oracleMesh(step: number, indices: readonly number[], floats: readonly number[]): Mesh {
  const m = emptyMesh(ORACLE.chunks, ORACLE.maxVertices, ORACLE.maxIndices);
  for (let c = 0; c < ORACLE.chunks; c++) {
    for (let v = 0; v < ORACLE.maxVertices; v++) m.positions.set([ORACLE.pitch * c + (v & 1), 0, v >> 1], (c * ORACLE.maxVertices + v) * 3);
    m.indices.set(ORACLE.soundIndices, c * ORACLE.maxIndices);
    m.counts[2 * c] = ORACLE.maxVertices;
    m.counts[2 * c + 1] = ORACLE.maxIndices;
  }
  if (step < ORACLE.faultStep) return m;
  m.indices.set(indices, 0);
  floats.forEach((x, k) => { m.positions[(k + 1) * ORACLE.maxVertices * 3] = x; });
  return m;
}
