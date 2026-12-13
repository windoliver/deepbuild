import { DC, DR } from './drainage.mjs';

export function shed(g, talus, rate, h, out, sum, r0, r1, plant) {
  const { cols, rows, len } = g;
  for (let r = r0; r < r1; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const hi = h[i];
      let most = 0;
      let total = 0;
      for (let k = 0; k < 8; k++) {
        const rr = r + DR[k];
        const cc = c + DC[k];
        if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
        const e = hi - h[rr * cols + cc] - talus * len[k];
        if (e > 0) {
          total += e;
          if (e > most) most = e;
        }
      }
      out[i] = most > 0 ? rate * most : 0;
      sum[i] = plant === 'thermal_removes_excess' ? 0 : total;
    }
  }
}

export function settle(g, talus, h, out, sum, next, r0, r1) {
  const { cols, rows, len } = g;
  let moved = 0;
  for (let r = r0; r < r1; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const hi = h[i];
      let v = hi - out[i];
      for (let k = 0; k < 8; k++) {
        const rr = r + DR[k];
        const cc = c + DC[k];
        if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
        const j = rr * cols + cc;
        if (out[j] === 0 || sum[j] === 0) continue;
        const e = h[j] - hi - talus * len[k];
        if (e > 0) v += out[j] * (e / sum[j]);
      }
      next[i] = v;
      const d = Math.abs(v - hi);
      if (d > moved) moved = d;
    }
  }
  return moved;
}
