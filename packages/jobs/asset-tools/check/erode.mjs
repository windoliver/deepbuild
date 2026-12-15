import { readInput } from '../erode/plate.mjs';

const SIDES = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const MOST = 8;

function heightsOf(bytes, count) {
  if (bytes.length !== 8 * count) throw Error(`height.f64 holds ${bytes.length} bytes, not ${count} f64 heights`);
  const out = new Float64Array(count);
  for (let i = 0; i < count; i++) out[i] = bytes.readDoubleLE(8 * i);
  return out;
}

function gridOf(params, from) {
  const grid = readInput(from, params);
  return { ...grid, n: grid.cols * grid.rows, cell: grid.spacing * grid.spacing };
}

const ran = (stage) => stage && stage !== 'none';
const name = (i, cols) => `[${i % cols}, ${Math.floor(i / cols)}]`;

export function volumeHolds(params, from, height) {
  const grid = gridOf(params, from);
  const h = heightsOf(height, grid.n);
  let before = 0;
  let scale = 0;
  let after = 0;
  for (let i = 0; i < grid.n; i++) {
    before += grid.h[i];
    scale += Math.abs(grid.h[i]);
    after += h[i];
  }
  [before, scale, after] = [before * grid.cell, scale * grid.cell, after * grid.cell];
  const slack = 1e-9 * Math.max(scale, grid.cell);
  const f = params.fluvial;
  const order = params.order ?? ['fluvial', 'thermal', 'droplets'];
  const incises = order.includes('fluvial') && ran(f) && f.steps > 0;
  const carries = order.includes('droplets') && ran(params.droplets) && params.droplets.count > 0;
  const uplift = incises ? Math.max(0, (f.uplift ?? 0) * f.dt * f.steps) * grid.cell * (grid.n - grid.outlets.length) : 0;
  const lost = before - after;
  if (lost > slack && !incises && !carries) return [`erode.volume: the eroded heights hold ${after} m³ against the input's ${before} m³: ${lost} m³ of volume lost where thermal relaxation only moves material`];
  if (-lost > uplift + slack) return [`erode.volume: the eroded heights hold ${after} m³ against the input's ${before} m³: ${-lost - uplift} m³ more than the ${uplift} m³ uplift can add`];
  return [];
}

export function drainageHolds(params, from, drainage) {
  const grid = gridOf(params, from);
  const { cols, rows, n, cell } = grid;
  const { receiver, area } = JSON.parse(drainage.toString('utf8'));
  if (!Array.isArray(receiver) || !Array.isArray(area) || receiver.length !== n || area.length !== n) return [`erode.drainage: drainage holds no receiver and area for each of the ${cols} × ${rows} cells`];
  const outlet = new Uint8Array(n);
  for (const i of grid.outlets) outlet[i] = 1;
  const found = [];
  const say = (text) => { if (found.length < MOST) found.push(`erode.drainage: ${text}`); };
  const donors = new Float64Array(n);
  const sinks = [];
  for (let i = 0; i < n; i++) {
    const j = receiver[i];
    if (outlet[i]) {
      if (j !== i) say(`the outlet ${name(i, cols)} drains to ${j}, not itself`);
      continue;
    }
    if (j === i) { sinks.push(i); continue; }
    const [c, r] = [i % cols, Math.floor(i / cols)];
    if (!SIDES.some(([dc, dr]) => c + dc >= 0 && c + dc < cols && r + dr >= 0 && r + dr < rows && (r + dr) * cols + c + dc === j)) say(`cell ${name(i, cols)} drains to ${j}, which isn't one of its eight neighbours`);
    else donors[j] += area[i];
  }
  const LOOP = -2;
  const root = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const path = [];
    let k = i;
    while (root[k] === -1 && receiver[k] !== k && Number.isInteger(receiver[k]) && receiver[k] >= 0 && receiver[k] < n) { root[k] = LOOP - 1; path.push(k); k = receiver[k]; }
    const end = root[k] >= 0 ? root[k] : root[k] === -1 ? k : LOOP;
    for (const p of path) root[p] = end;
    if (root[i] === -1) root[i] = end;
  }
  const held = new Map(sinks.map((s) => [s, 0]));
  let looped = -1;
  for (let i = 0; i < n; i++) {
    if (held.has(root[i])) held.set(root[i], held.get(root[i]) + 1);
    else if (root[i] < 0 && looped < 0) looped = i;
  }
  for (const [s, count] of held) say(`cell ${name(s, cols)} is a sink but not an outlet: it and ${count - 1} donors never drain to an outlet`);
  if (looped >= 0) say(`cell ${name(looped, cols)} drains round a loop or off the grid, never to an outlet`);
  for (let i = 0; i < n; i++) {
    const want = cell + donors[i];
    if (Math.abs(area[i] - want) > 1e-9 * want) { say(`cell ${name(i, cols)} drains ${area[i]} m², not its own ${cell} m² plus its donors' ${donors[i]} m²`); break; }
  }
  return found;
}
