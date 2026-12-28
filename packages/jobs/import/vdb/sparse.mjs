import { boundsOf, placeOf, Refused } from './read.mjs';

export const LAYOUT = 'volume.sparse@1';
const BRICK = 8;
const MOST = 1024;
const MAGIC = 'VOLSPAR1';
const HEADER = 32;
const VOXELS = BRICK ** 3;
const HALF_OVER = 65520;

const invalid = (reason) => new Refused('volume.sparse_invalid', reason);
const gridOf = (dims) => dims.map((d) => Math.ceil(d / BRICK));
const cellsOf = (dims) => gridOf(dims).reduce((a, b) => a * b, 1);

function placesOf(dims, count) {
  const pool = HEADER + 4 * Math.ceil(cellsOf(dims) / 32);
  const majorants = pool + count * VOXELS * 2;
  return { pool, majorants, end: majorants + count * 8 };
}

function holdDims(dims) {
  const axis = dims.findIndex((d) => d < 1 || d > MOST);
  if (axis >= 0) throw invalid(`axis ${axis} holds ${dims[axis]} voxels, and an axis holds 1 to ${MOST}`);
}

function holdCap({ end }, cap) {
  if (end > cap) throw new Refused('volume.sparse_cap', `the asset takes ${end} bytes, over its max_bytes of ${cap}`);
}

function boxOf({ lo, hi }) {
  const low = lo.map((l) => Math.floor(l / BRICK) * BRICK);
  const high = hi.map((h) => Math.floor(h / BRICK) * BRICK + BRICK - 1);
  return { lo: low, hi: high, dims: high.map((h, k) => h - low[k] + 1) };
}

function cellAt([cx, cy], lo, origin) {
  const [x, y, z] = origin.map((o, k) => (o - lo[k]) / BRICK);
  return x + cx * (y + cy * z);
}

function eachCellOf({ origin, span }, grid, lo, visit) {
  for (let z = 0; z < span; z += BRICK) {
    for (let y = 0; y < span; y += BRICK) {
      for (let x = 0; x < span; x += BRICK) visit(cellAt(grid, lo, [origin[0] + x, origin[1] + y, origin[2] + z]));
    }
  }
}

function hasActive(mask) {
  for (let n = 0; n < VOXELS; n++) if (mask(n)) return true;
  return false;
}

function rangeOf(pool, slot) {
  let least = Infinity;
  let greatest = -Infinity;
  for (let n = slot * VOXELS; n < (slot + 1) * VOXELS; n++) {
    const v = pool[n];
    if (!Number.isFinite(v)) return { bad: n - slot * VOXELS };
    if (v < least) least = v;
    if (v > greatest) greatest = v;
  }
  return { least, greatest };
}

const inBrick = (n) => `(${n & 7}, ${(n >> 3) & 7}, ${n >> 6})`;

export function packSparse(tree, cap, plant) {
  const { nodes, name } = tree;
  if (tree.background !== 0) throw invalid(`the grid ${JSON.stringify(name)} reads ${tree.background} outside its voxels, and an absent brick reads 0`);
  if ([...nodes.tiles, ...nodes.leaves].some((node) => node.origin.some((o) => o % BRICK !== 0))) throw invalid(`the grid ${JSON.stringify(name)} holds a node off the 8-voxel grid of its tree`);
  const box = boxOf(boundsOf(tree));
  holdDims(box.dims);
  const grid = gridOf(box.dims);
  const occupied = new Uint8Array(cellsOf(box.dims));
  for (const tile of nodes.tiles) eachCellOf(tile, grid, box.lo, (cell) => { occupied[cell] = 1; });
  for (const leaf of nodes.leaves) if (hasActive(leaf.mask)) occupied[cellAt(grid, box.lo, leaf.origin)] = 1;
  const slots = new Int32Array(occupied.length).fill(-1);
  let count = 0;
  occupied.forEach((on, cell) => { if (on) slots[cell] = count++; });
  const places = placesOf(box.dims, count);
  if (plant === 'sparse_cap_after_pool') tree.fill();
  holdCap(places, cap);

  const bytes = Buffer.from(new ArrayBuffer(places.end));
  const pool = new Float16Array(bytes.buffer, places.pool, count * VOXELS);
  const majorants = new Float32Array(bytes.buffer, places.majorants, count * 2);
  bytes.write(MAGIC, 0, 'latin1');
  box.dims.forEach((d, k) => bytes.writeUInt16LE(d, 8 + 2 * k));
  bytes.writeUInt16LE(BRICK, 14);
  bytes.writeUInt32LE(count, 16);
  bytes.writeBigUInt64LE(BigInt(cap), 24);
  occupied.forEach((on, cell) => { if (on) bytes[HEADER + (cell >> 3)] |= 1 << (cell & 7); });

  const held = (value, [x, y, z], n = 0) => {
    if (!(Math.abs(value) < HALF_OVER)) throw invalid(`voxel (${x + (n >> 6)}, ${y + ((n >> 3) & 7)}, ${z + (n & 7)}) of the grid ${JSON.stringify(name)} is ${value}, which no finite half float holds`);
    return value;
  };
  tree.fill();
  for (const tile of nodes.tiles) {
    eachCellOf(tile, grid, box.lo, (cell) => { pool.fill(held(tile.value, tile.origin), slots[cell] * VOXELS, (slots[cell] + 1) * VOXELS); });
  }
  for (const leaf of nodes.leaves) {
    const slot = slots[cellAt(grid, box.lo, leaf.origin)];
    if (slot < 0) continue;
    for (let n = 0; n < VOXELS; n++) pool[slot * VOXELS + (n >> 6) + (n & 0o70) + ((n & 7) << 6)] = held(leaf.values[n], leaf.origin, n);
  }
  for (let slot = 0; slot < count && plant !== 'sparse_global_majorant'; slot++) {
    const { least, greatest } = rangeOf(pool, slot);
    majorants.set([least, greatest], slot * 2);
  }
  const { center, spacing } = placeOf(tree, box);
  const size = box.dims.map((d, k) => d * spacing[k]);
  return { grid: bytes, report: { grid: name, layout: LAYOUT, dims: box.dims, dtype: 'f16', size, center, brick_count: count, bytes: bytes.length, max_bytes: cap } };
}

function holdOccupancy(bytes, dims, count) {
  const cells = cellsOf(dims);
  const { pool } = placesOf(dims, count);
  let set = 0;
  for (let n = 0; n < (pool - HEADER) * 8; n++) {
    if (!((bytes[HEADER + (n >> 3)] >> (n & 7)) & 1)) continue;
    if (n >= cells) throw invalid(`its occupancy marks cell ${n}, past the last of its ${cells}`);
    set += 1;
  }
  if (set !== count) throw invalid(`its occupancy marks ${set} bricks, and its pool holds ${count}`);
}

export function readSparse(bytes, plant) {
  if (bytes.length < HEADER) throw invalid(`the file is ${bytes.length} bytes, short of its ${HEADER}-byte header`);
  const magic = bytes.toString('latin1', 0, 8);
  if (magic !== MAGIC) throw invalid(`the file starts ${JSON.stringify(magic)}, not ${MAGIC}`);
  const dims = [8, 10, 12].map((at) => bytes.readUInt16LE(at));
  const brick = bytes.readUInt16LE(14);
  const count = bytes.readUInt32LE(16);
  const cap = bytes.readBigUInt64LE(24);
  holdDims(dims);
  if (brick !== BRICK) throw invalid(`its brick_size is ${brick}, and a brick is ${BRICK} voxels a side`);
  const places = placesOf(dims, count);
  const holdLength = () => { if (bytes.length !== places.end) throw invalid(`the file is ${bytes.length} bytes, where its dims and ${count} bricks take ${places.end}`); };
  if (plant === 'sparse_cap_after_pool') holdLength();
  holdCap(places, cap);
  holdLength();
  if (bytes.readUInt32LE(20) !== 0) throw invalid('the word at byte 20 is not 0');
  holdOccupancy(bytes, dims, count);
  const at = bytes.byteOffset;
  const pool = new Float16Array(bytes.buffer.slice(at + places.pool, at + places.majorants));
  const majorants = new Float32Array(bytes.buffer.slice(at + places.majorants, at + places.end));
  for (let slot = 0; slot < count; slot++) {
    const { bad, least, greatest } = rangeOf(pool, slot);
    if (bad !== undefined) throw invalid(`voxel ${inBrick(bad)} of brick ${slot} is ${pool[slot * VOXELS + bad]}, and every voxel is finite`);
    const [lo, hi] = majorants.subarray(slot * 2);
    if (lo !== least || hi !== greatest) throw invalid(`brick ${slot}'s majorant is [${lo}, ${hi}], where its voxels span [${least}, ${greatest}]`);
  }
  return { grid: bytes, report: { layout: LAYOUT, dims, dtype: 'f16', brick_count: count, bytes: bytes.length, max_bytes: Number(cap) } };
}
