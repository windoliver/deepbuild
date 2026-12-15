import { nextUp } from './maths.mjs';

export const DC = [1, 1, 0, -1, -1, -1, 0, 1];
export const DR = [0, 1, 1, 1, 0, -1, -1, -1];

export function lengths(dx, dz) {
  const d = Math.sqrt(dx * dx + dz * dz);
  return [dx, d, dz, d, dx, d, dz, d];
}

export function receivers(g, h, rec, dist, outlet, r0, r1) {
  const { cols, rows, len } = g;
  let sinks = 0;
  for (let r = r0; r < r1; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (outlet[i]) { rec[i] = -1; dist[i] = 0; continue; }
      const hi = h[i];
      let best = -1;
      let slope = 0;
      let d = 0;
      for (let k = 0; k < 8; k++) {
        const rr = r + DR[k];
        const cc = c + DC[k];
        if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
        const j = rr * cols + cc;
        const s = (hi - h[j]) / len[k];
        if (s > slope) { slope = s; best = j; d = len[k]; }
      }
      rec[i] = best;
      dist[i] = d;
      if (best < 0) sinks++;
    }
  }
  return sinks;
}

export function flood(g, h, fill, outlet) {
  const { cols, rows } = g;
  const n = cols * rows;
  const off = DC.map((dc, k) => DR[k] * cols + dc);
  const seen = new Uint8Array(n);
  const keys = new Float64Array(n + 1);
  const vals = new Int32Array(n + 1);
  let size = 0;
  const pit = new Int32Array(n);
  const slope = new Int32Array(n);
  let head = 0;
  let tail = 0;
  const push = (key, val) => {
    let i = size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      keys[i] = keys[p];
      vals[i] = vals[p];
      i = p;
    }
    keys[i] = key;
    vals[i] = val;
  };
  const pop = () => {
    const top = vals[0];
    const m = --size;
    const key = keys[m];
    const val = vals[m];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= m) break;
      if (c + 1 < m && keys[c + 1] < keys[c]) c++;
      if (key <= keys[c]) break;
      keys[i] = keys[c];
      vals[i] = vals[c];
      i = c;
    }
    keys[i] = key;
    vals[i] = val;
    return top;
  };
  const edge = (i) => {
    const r = (i / cols) | 0;
    const c = i - r * cols;
    return r === 0 || c === 0 || r === rows - 1 || c === cols - 1;
  };
  const offGrid = (i, k) => {
    const r = ((i / cols) | 0) + DR[k];
    const c = (i % cols) + DC[k];
    return r < 0 || r >= rows || c < 0 || c >= cols;
  };
  for (let i = 0; i < n; i++) {
    if (!outlet[i]) continue;
    seen[i] = 1;
    fill[i] = h[i];
    push(h[i], i);
  }
  while (size > 0 || head < tail) {
    const i = head < tail ? pit[head++] : pop();
    const f = fill[i];
    const border = edge(i);
    for (let k = 0; k < 8; k++) {
      if (border && offGrid(i, k)) continue;
      const j = i + off[k];
      if (seen[j]) continue;
      seen[j] = 1;
      const hj = h[j];
      if (hj <= f) {
        fill[j] = nextUp(f);
        pit[tail++] = j;
        continue;
      }
      fill[j] = hj;
      let top = 0;
      slope[top++] = j;
      while (top > 0) {
        const s = slope[--top];
        const hs = h[s];
        const rim = edge(s);
        let spill = false;
        for (let q = 0; q < 8; q++) {
          if (rim && offGrid(s, q)) continue;
          const m = s + off[q];
          if (!seen[m] && h[m] <= hs) { spill = true; break; }
        }
        if (spill) { push(hs, s); continue; }
        for (let q = 0; q < 8; q++) {
          if (rim && offGrid(s, q)) continue;
          const m = s + off[q];
          if (seen[m]) continue;
          seen[m] = 1;
          fill[m] = h[m];
          slope[top++] = m;
        }
      }
    }
  }
}

export function stack(n, rec) {
  const count = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) if (rec[i] >= 0) count[rec[i] + 1]++;
  for (let i = 0; i < n; i++) count[i + 1] += count[i];
  const at = count.slice(0, n);
  const donors = new Int32Array(n);
  for (let i = 0; i < n; i++) if (rec[i] >= 0) donors[at[rec[i]]++] = i;
  const order = new Int32Array(n);
  let tail = 0;
  for (let i = 0; i < n; i++) if (rec[i] < 0) order[tail++] = i;
  for (let head = 0; head < tail; head++) {
    const i = order[head];
    for (let k = count[i]; k < count[i + 1]; k++) order[tail++] = donors[k];
  }
  return { order, reached: tail };
}

export function accumulate(order, rec, cell, area) {
  const n = order.length;
  area.fill(cell);
  for (let a = n - 1; a >= 0; a--) {
    const i = order[a];
    const j = rec[i];
    if (j >= 0) area[j] += area[i];
  }
}
