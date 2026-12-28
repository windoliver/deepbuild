import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Refused, heights } from './heightmap.mjs';

const TILE = 256;
const WHOLE = 65535;
const HEAD = 28;
const BITS = new Uint32Array(1);
const AS_F32 = new Float32Array(BITS.buffer);

function coveringF32(value, over) {
  AS_F32[0] = value;
  if (AS_F32[0] < value || AS_F32[0] <= over) BITS[0] += 1;
  return AS_F32[0];
}

function deviate(parent, child, row) {
  if (row % 2) return;
  const { band, wide } = child;
  const here = (row - child.from) * wide;
  for (let t = 0; t < parent.tiles; t += 1) {
    const [first, last] = [2 * t * TILE, Math.min(2 * (t + 1) * TILE, wide - 1)];
    let edge = 0;
    for (let i = here + first + 1; i < here + last; i += 2) edge = Math.max(edge, Math.abs(band[i] - (band[i - 1] + band[i + 1]) / 2));
    let inside = 0;
    if (row > 0) {
      for (let i = here + first; i <= here + last; i += 2) inside = Math.max(inside, Math.abs(band[i - wide] - (band[i - 2 * wide] + band[i]) / 2));
      for (let i = here + first + 1; i < here + last; i += 2) inside = Math.max(inside, Math.abs(band[i - wide] - (band[i - 2 * wide - 1] + band[i + 1]) / 2));
    }
    parent.edge[t] = edge;
    parent.worst[t] = Math.max(parent.worst[t], edge, inside);
  }
}

async function tiled(file, out, { range: [low, high], spacing }) {
  if (!(low < high)) throw new Refused(`a heightmap's range is [low, high] in metres, and [${low}, ${high}] isn't`);
  const metres = (v) => low + (v / WHOLE) * (high - low);
  const levels = [];
  const files = [];
  let cells;

  const emit = (l, row) => {
    const level = levels[l];
    const below = levels[l - 1];
    const ty = Math.ceil(row / TILE) - 1;
    const rows = row - level.from + 1;
    const z = [level.from, row].map((r) => ((r << l) - cells[1] / 2) * spacing);
    for (let tx = 0; tx < level.tiles; tx += 1) {
      const across = Math.min(TILE, level.wide - 1 - tx * TILE) + 1;
      const tile = Buffer.alloc(HEAD + across * rows * 2);
      tile.write('DHT1', 0, 'latin1');
      tile.writeUInt32LE(across, 4);
      tile.writeUInt32LE(rows, 8);
      tile.writeDoubleLE(low, 12);
      tile.writeDoubleLE(high, 20);
      let [least, most] = [WHOLE, 0];
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < across; c += 1) {
          const v = level.band[r * level.wide + tx * TILE + c];
          tile.writeUInt16LE(v, HEAD + (r * across + c) * 2);
          least = Math.min(least, v);
          most = Math.max(most, v);
        }
      }
      const children = !below ? [] : [0, 1, 2, 3].map((q) => [2 * tx + (q & 1), 2 * ty + (q >> 1)]).filter(([cx, cy]) => cx < below.tiles && cy * below.tiles < below.nodes.length).map(([cx, cy]) => below.nodes[cy * below.tiles + cx]);
      const finest = Math.max(0, ...children.map((c) => c.error));
      const error = below ? coveringF32((level.worst[tx] / WHOLE) * (high - low) + finest, finest) : 0;
      const x = [tx * TILE, tx * TILE + across - 1].map((c) => ((c << l) - cells[0] / 2) * spacing);
      const floor = Math.min(metres(least) - error, ...children.map((c) => c.bounds[0][1]));
      const top = Math.max(metres(most), ...children.map((c) => c.bounds[1][1]));
      const name = `chunk.${l}.${tx}.${ty}`;
      writeFileSync(join(out, name), tile);
      files.push(name);
      level.nodes[ty * level.tiles + tx] = { id: 0, bounds: [[x[0], floor, z[0]], [x[1], top, z[1]]], error, payload: createHash('sha256').update(tile).digest('hex'), children };
    }
    level.band.copyWithin(0, (rows - 1) * level.wide, rows * level.wide);
    level.from = row;
    level.worst.set(level.edge);
  };

  await heights(file, (width, height) => {
    cells = [width - 1, height - 1];
    if (Math.min(...cells) < 1) throw new Refused(`a heightmap has two or more samples a side, and this one is ${width} × ${height}`);
    let count = 1;
    while (Math.max(...cells) > TILE << (count - 1)) count += 1;
    const step = 1 << (count - 1);
    if ((cells[0] | cells[1]) & (step - 1)) throw new Refused(`a heightmap of ${width} × ${height} samples takes ${count} levels of tiles, so each side is a multiple of ${step} samples and one more`);
    for (let l = 0; l < count; l += 1) {
      const wide = (cells[0] >> l) + 1;
      const tiles = Math.ceil((wide - 1) / TILE);
      levels.push({ wide, tiles, down: cells[1] >> l, from: 0, band: new Uint16Array((TILE + 1) * wide), nodes: [], worst: new Float64Array(tiles), edge: new Float64Array(tiles) });
    }
    return (samples, r) => {
      for (let l = 0; l < count && r % (1 << l) === 0; l += 1) {
        const level = levels[l];
        const row = r >> l;
        const at = (row - level.from) * level.wide;
        if (l === 0) level.band.set(samples, at);
        else {
          const below = levels[l - 1];
          const from = (2 * row - below.from) * below.wide;
          for (let i = 0; i < level.wide; i += 1) level.band[at + i] = below.band[from + 2 * i];
        }
        if (l + 1 < count) deviate(levels[l + 1], level, row);
        if (row > 0 && (row % TILE === 0 || row === level.down)) emit(l, row);
      }
    };
  });

  let id = 0;
  const root = levels[levels.length - 1].nodes[0];
  for (let line = [root]; line.length; line = line.flatMap((chunk) => chunk.children)) for (const chunk of line) chunk.id = id++;
  writeFileSync(join(out, 'tree'), `${JSON.stringify({ layout: 'chunks@1', payload: 'height_tile', origin: [0, 0, 0], root })}\n`);
  return ['tree', ...files];
}

const stdin = [];
for await (const part of process.stdin) stdin.push(part);
const { params, inputs, out } = JSON.parse(Buffer.concat(stdin).toString('utf8'));
let answer;
try {
  answer = { files: await tiled(inputs.heightmap.file, out, params) };
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  answer = { refused: `chunks.build: ${e.message}` };
}
process.stdout.write(`${JSON.stringify(answer)}\n`);
