import { draws } from './maths.mjs';

export const LIFETIME = 64;
export const INERTIA = 0.05;
export const GRAVITY = 4;
export const FLOOR = 0.01;

export class Trail {
  constructor(radius) {
    this.radius = radius;
    this.reach = LIFETIME + Math.ceil(radius) + 2;
    this.side = 2 * this.reach + 1;
    this.local = new Float64Array(this.side * this.side);
    this.touched = new Int32Array(this.side * this.side);
    this.nt = 0;
    this.cells = new Int32Array(1 << 16);
    this.amounts = new Float64Array(1 << 16);
    this.n = 0;
    const span = (2 * Math.ceil(radius) + 1) ** 2;
    this.brushCells = new Int32Array(span);
    this.brushAt = new Int32Array(span);
    this.brushWeights = new Float64Array(span);
  }
  add(i, at, a) {
    if (this.local[at] === 0) this.touched[this.nt++] = at;
    this.local[at] += a;
    if (this.n === this.cells.length) {
      const cells = new Int32Array(this.n * 2);
      cells.set(this.cells);
      const amounts = new Float64Array(this.n * 2);
      amounts.set(this.amounts);
      this.cells = cells;
      this.amounts = amounts;
    }
    this.cells[this.n] = i;
    this.amounts[this.n++] = a;
  }
  reset() {
    for (let k = 0; k < this.nt; k++) this.local[this.touched[k]] = 0;
    this.nt = 0;
  }
}

function carve(g, x, y, radius, amount, trail, localOf) {
  const { cols, rows } = g;
  const { brushCells, brushAt, brushWeights } = trail;
  const c0 = Math.max(0, Math.ceil(x - radius));
  const c1 = Math.min(cols - 1, Math.floor(x + radius));
  const r0 = Math.max(0, Math.ceil(y - radius));
  const r1 = Math.min(rows - 1, Math.floor(y + radius));
  let m = 0;
  let total = 0;
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const d = Math.sqrt((c - x) * (c - x) + (r - y) * (r - y));
      if (d >= radius || g.outlet[r * cols + c]) continue;
      brushCells[m] = r * cols + c;
      brushAt[m] = localOf(c, r);
      brushWeights[m] = radius - d;
      total += radius - d;
      m++;
    }
  }
  for (let k = 0; k < m; k++) trail.add(brushCells[k], brushAt[k], -amount * (brushWeights[k] / total));
}

function lay(g, x, y, amount, trail, localOf) {
  const { cols, outlet } = g;
  const c = Math.floor(x);
  const r = Math.floor(y);
  const fx = x - c;
  const fy = y - r;
  const i = r * cols + c;
  if (!outlet[i]) trail.add(i, localOf(c, r), amount * (1 - fx) * (1 - fy));
  if (!outlet[i + 1]) trail.add(i + 1, localOf(c + 1, r), amount * fx * (1 - fy));
  if (!outlet[i + cols]) trail.add(i + cols, localOf(c, r + 1), amount * (1 - fx) * fy);
  if (!outlet[i + cols + 1]) trail.add(i + cols + 1, localOf(c + 1, r + 1), amount * fx * fy);
}

function atOutlet(g, x, y) {
  const { cols, outlet } = g;
  const i = Math.floor(y) * cols + Math.floor(x);
  return outlet[i] || outlet[i + 1] || outlet[i + cols] || outlet[i + cols + 1];
}

export function fall(g, p, h, k, trail) {
  const { cols, rows, dx: spacing } = g;
  const [u, v] = draws(p.seed, k, 2);
  let x = u * (cols - 1);
  let y = v * (rows - 1);
  const c0 = Math.floor(x);
  const r0 = Math.floor(y);
  const { reach, side } = trail;
  const localOf = (c, r) => (r - r0 + reach) * side + (c - c0 + reach);
  const height = (c, r) => h[r * cols + c] + trail.local[localOf(c, r)];
  let dx = 0;
  let dy = 0;
  let speed = 1;
  let water = 1;
  let sediment = 0;
  let out = false;
  for (let t = 0; t < LIFETIME; t++) {
    const c = Math.floor(x);
    const r = Math.floor(y);
    const fx = x - c;
    const fy = y - r;
    const nw = height(c, r);
    const ne = height(c + 1, r);
    const sw = height(c, r + 1);
    const se = height(c + 1, r + 1);
    const gx = (ne - nw) * (1 - fy) + (se - sw) * fy;
    const gy = (sw - nw) * (1 - fx) + (se - ne) * fx;
    const here = nw * (1 - fx) * (1 - fy) + ne * fx * (1 - fy) + sw * (1 - fx) * fy + se * fx * fy;
    dx = dx * INERTIA - gx * (1 - INERTIA);
    dy = dy * INERTIA - gy * (1 - INERTIA);
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len === 0) break;
    dx /= len;
    dy /= len;
    const nx = x + dx;
    const ny = y + dy;
    const nc = Math.floor(nx);
    const nr = Math.floor(ny);
    if (nc < 0 || nr < 0 || nc >= cols - 1 || nr >= rows - 1) { out = atOutlet(g, x, y); break; }
    const gfx = nx - nc;
    const gfy = ny - nr;
    const there = height(nc, nr) * (1 - gfx) * (1 - gfy) + height(nc + 1, nr) * gfx * (1 - gfy) + height(nc, nr + 1) * (1 - gfx) * gfy + height(nc + 1, nr + 1) * gfx * gfy;
    const drop = there - here;
    const capacity = Math.max(-drop / spacing * speed * water * p.capacity, FLOOR);
    if (sediment > capacity || drop > 0) {
      const amount = drop > 0 ? Math.min(drop, sediment) : (sediment - capacity) * p.deposit;
      sediment -= amount;
      lay(g, x, y, amount, trail, localOf);
    } else {
      const amount = Math.min((capacity - sediment) * p.erode, -drop);
      carve(g, x, y, p.radius, amount, trail, localOf);
      sediment += amount;
    }
    speed = Math.sqrt(Math.max(0, speed * speed - drop / spacing * GRAVITY));
    water *= 1 - p.evaporate;
    x = nx;
    y = ny;
  }
  if (!out && sediment > 0) carve(g, x, y, p.radius, -sediment, trail, localOf);
  trail.reset();
}
