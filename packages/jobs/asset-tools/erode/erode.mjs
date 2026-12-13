import { createHash } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { accumulate, flood, lengths, stack } from './drainage.mjs';
import { pow, tanDegrees } from './maths.mjs';
import { Refused } from './plate.mjs';
import { tasks, views } from './tasks.mjs';

export const CELLS_A_DROPLET = 2048;
export const ORDER = ['fluvial', 'thermal', 'droplets'];
const KM = 1000;

class Pool {
  constructor(g, shared, threads) {
    this.threads = threads;
    this.inline = tasks(g, views(shared));
    this.pending = new Map();
    this.id = 0;
    this.workers = threads > 1 ? Array.from({ length: threads }, () => new Worker(new URL('./worker.mjs', import.meta.url), { workerData: { grid: g, shared } })) : [];
    for (const w of this.workers) {
      w.on('message', ({ id, result }) => { const p = this.pending.get(id); this.pending.delete(id); p.resolve(result); });
      w.on('error', (e) => { for (const p of this.pending.values()) p.reject(e); this.pending.clear(); });
    }
  }
  all(task, argsOf) {
    if (!this.workers.length) return Promise.resolve([this.inline[task](argsOf(0, 1))]);
    return Promise.all(this.workers.map((w, t) => new Promise((resolve, reject) => {
      const id = this.id++;
      this.pending.set(id, { resolve, reject });
      w.postMessage({ id, task, args: argsOf(t, this.threads) });
    })));
  }
  close() { return Promise.all(this.workers.map((w) => w.terminate())); }
}

const band = (rows, t, threads) => ({ r0: Math.floor(rows * t / threads), r1: Math.floor(rows * (t + 1) / threads) });
const most = (xs) => xs.reduce((a, b) => (b > a ? b : a), 0);
const sumOf = (xs) => xs.reduce((a, b) => a + b, 0);
const digest = (h) => createHash('sha256').update(new Uint8Array(h.buffer, h.byteOffset, h.byteLength)).digest('hex');

function bounds(h) {
  let lo = h[0];
  let hi = h[0];
  for (let i = 1; i < h.length; i++) {
    if (h[i] < lo) lo = h[i];
    if (h[i] > hi) hi = h[i];
  }
  return [lo, hi];
}

const settled = (p, change) => p.tolerance !== undefined && change <= p.tolerance;

export async function erode(input, params, { threads = 1, plant } = {}) {
  const { cols, rows, spacing } = input;
  const n = cols * rows;
  const g = { cols, rows, dx: spacing, dz: spacing, len: lengths(spacing, spacing) };
  const cell = spacing * spacing;
  const f64 = () => new SharedArrayBuffer(8 * n);
  const shared = { h: f64(), fill: f64(), rec: new SharedArrayBuffer(4 * n), dist: f64(), out: f64(), sum: f64(), next: f64(), outlet: new SharedArrayBuffer(n), laid: f64() };
  const v = views(shared);
  v.h.set(input.h);
  for (const i of input.outlets) v.outlet[i] = 1;
  const pool = new Pool(g, shared, threads);
  const area = new Float64Array(n);

  const route = async () => {
    const sinks = sumOf(await pool.all('receivers', (t, k) => ({ src: 'h', ...band(rows, t, k) })));
    if (sinks > 0 && plant !== 'drainage_without_flood') {
      flood(g, v.h, v.fill, v.outlet);
      await pool.all('receivers', (t, k) => ({ src: 'fill', ...band(rows, t, k) }));
    }
    return stack(n, v.rec).order;
  };

  const stages = {
    async fluvial(p) {
      const { k, m = 0.5, uplift = 0, dt } = p;
      const rise = dt * uplift;
      const [low, high] = bounds(v.h);
      const explicit = plant === 'fluvial_explicit_step';
      let change = 0;
      let s = 0;
      while (s < p.steps) {
        const order = await route();
        accumulate(order, v.rec, cell, area);
        const { h, rec, dist, outlet } = v;
        const old = explicit ? h.slice() : h;
        const ceiling = high + (s + 1) * rise + KM;
        change = 0;
        for (let a = 0; a < n; a++) {
          const i = order[a];
          const j = rec[i];
          const before = h[i];
          if (j < 0) {
            if (!outlet[i]) h[i] = old[i] + rise;
          } else if (explicit) {
            h[i] = old[i] + dt * (uplift - k * pow(area[i], m) * (old[i] - old[j]) / dist[i]);
          } else {
            const hr = h[j];
            const raised = before + rise;
            if (raised > hr) {
              const ka = k * pow(area[i], m);
              h[i] = (before + dt * (uplift + ka * hr / dist[i])) / (1 + dt * ka / dist[i]);
            } else h[i] = raised;
          }
          if (!(h[i] >= low - KM && h[i] <= ceiling)) {
            throw new Refused(`the fluvial stage diverged at step ${s + 1}: cell [${i % cols}, ${(i / cols) | 0}] stands at ${h[i]} m, the first to pass 1 km beyond the ${low}..${high + (s + 1) * rise} m its heights can reach`);
          }
          const d = Math.abs(h[i] - before);
          if (d > change) change = d;
        }
        s++;
        if (settled(p, change)) break;
      }
      return { steps: s, max_change: change, stop: settled(p, change) ? 'converged' : 'cap' };
    },
    async thermal(p) {
      const talus = tanDegrees(p.talus ?? 35);
      const rate = p.rate ?? 0.5;
      const before = v.h.slice();
      let change = 0;
      let s = 0;
      while (s < p.steps) {
        await pool.all('shed', (t, k) => ({ talus, rate, plant, ...band(rows, t, k) }));
        change = most(await pool.all('settle', (t, k) => ({ talus, ...band(rows, t, k) })));
        v.h.set(v.next);
        s++;
        if (settled(p, change)) break;
      }
      for (let i = 0; i < n; i++) if (v.h[i] > before[i]) v.laid[i] += v.h[i] - before[i];
      return { steps: s, max_change: change, stop: settled(p, change) ? 'converged' : 'cap' };
    },
    async droplets(p) {
      const q = { seed: String(p.seed), capacity: p.capacity ?? 4, erode: p.erode ?? 0.3, deposit: p.deposit ?? 0.3, evaporate: p.evaporate ?? 0.01, radius: p.radius ?? 3 };
      const before = v.h.slice();
      const batch = plant === 'droplets_as_threads_finish' ? Math.max(1, p.count) : Math.max(8, Math.floor(n / CELLS_A_DROPLET));
      for (let k0 = 0; k0 < p.count; k0 += batch) {
        const k1 = Math.min(p.count, k0 + batch);
        const parts = await pool.all('drops', (t, k) => ({ p: q, k0: k0 + Math.floor((k1 - k0) * t / k), k1: k0 + Math.floor((k1 - k0) * (t + 1) / k), plant }));
        if (plant === 'droplets_as_threads_finish') continue;
        for (const part of parts) {
          const { cells, amounts } = part;
          for (let e = 0; e < cells.length; e++) {
            v.h[cells[e]] += amounts[e];
            if (amounts[e] > 0) v.laid[cells[e]] += amounts[e];
          }
        }
      }
      let change = 0;
      for (let i = 0; i < n; i++) change = Math.max(change, Math.abs(v.h[i] - before[i]));
      return { steps: p.count, max_change: change, stop: 'cap' };
    },
  };

  try {
    const ran = [];
    for (const stage of params.order ?? ORDER) {
      const p = params[stage];
      if (!p || p === 'none') continue;
      const said = await stages[stage](p);
      ran.push({ stage, ...said, sha256: digest(v.h) });
    }
    accumulate(await route(), v.rec, cell, area);
    return { heights: v.h.slice(), receiver: v.rec.slice(), area, laid: v.laid.slice(), stages: ran, range: bounds(v.h) };
  } finally {
    await pool.close();
  }
}
