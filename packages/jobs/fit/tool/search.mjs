export const BATCH = 8;
const FELT = 0.01;
const STUCK = 3;
const ANCHORS = 3;
const SPREAD = 0.15;
const MOVES = 3;
const DRAWS = 8;
const UNREAD = 1e6;

function dealer(seed) {
  let a = (seed ^ Math.floor(seed / 2 ** 32)) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

function solve(a, b) {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < n; i += 1) {
    const top = m.slice(i).reduce((p, row, k) => (Math.abs(row[i]) > Math.abs(m[p][i]) ? k + i : p), i);
    if (m[top][i] === 0) return null;
    [m[i], m[top]] = [m[top], m[i]];
    for (let r = 0; r < n; r += 1) {
      if (r === i) continue;
      const f = m[r][i] / m[i][i];
      m[r] = m[r].map((v, c) => v - f * m[i][c]);
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);

function normal(rows, weights, values) {
  const n = rows[0].length;
  const cell = (i, j) => rows.reduce((s, r, k) => s + weights[k] * r[i] * r[j], 0);
  const gram = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => cell(i, j)));
  const ridge = gram.reduce((s, row, i) => s + row[i], 0) * 1e-9;
  gram.forEach((row, i) => { row[i] += ridge; });
  return solve(gram, Array.from({ length: n }, (_, i) => rows.reduce((s, r, k) => s + weights[k] * r[i] * values[k], 0)));
}

export function judged(targets, at, readings) {
  const off = targets.map((t, i) => (readings[i] === null ? UNREAD : (readings[i] - t.value) / t.tolerance));
  return {
    at, readings, off,
    loss: targets.reduce((s, t, i) => s + t.weight * off[i] * off[i], 0),
    met: targets.every((t, i) => readings[i] !== null && Math.abs(readings[i] - t.value) <= t.tolerance),
  };
}

export function* search({ params, targets, bakes, seed }, start) {
  const random = dealer(seed);
  const dims = params.map((_, i) => i);
  const width = params.map((p) => p.max - p.min);
  const trials = [];
  const within = (i, v) => Math.min(params[i].max, Math.max(params[i].min, v));
  const anywhere = (i) => within(i, params[i].min + random() * width[i]);
  const apart = (a, b) => Math.sqrt(dims.reduce((s, i) => s + ((a[i] - b[i]) / width[i]) ** 2, 0));
  const swapped = (at, i, v) => at.map((x, j) => (j === i ? v : x));
  const differ = (a, b) => a.off.some((o, k) => Math.abs(o - b.off[k]) > FELT);
  const alone = (a, b, i) => dims.every((j) => (a.at[j] === b.at[j]) === (j !== i));
  const some = (pair) => trials.some((a, n) => trials.slice(0, n).some((b) => pair(a, b)));

  function* bake(points) {
    const asked = points.slice(0, bakes - trials.length);
    const readings = yield asked;
    asked.forEach((at, k) => trials.push(judged(targets, at, readings[k])));
  }
  const unfelt = () => {
    const quiet = dims.filter((i) => trials.length > MOVES * (i + 1) && !some((a, b) => alone(a, b, i) && differ(a, b)));
    return quiet.length === dims.length && some(differ) ? [] : quiet;
  };

  function newton(anchor, free, read) {
    const near = read.filter((t) => t !== anchor).map((t) => ({ t, d: apart(t.at, anchor.at) })).filter((n) => n.d > 0)
      .sort((a, b) => a.d - b.d).slice(0, 2 * free.length);
    if (near.length < free.length) return null;
    const moves = near.map((n) => free.map((i) => (n.t.at[i] - anchor.at[i]) / width[i]));
    const slopes = targets.map((_, k) => normal(moves, near.map((n) => 1 / n.d ** 2), near.map((n) => n.t.off[k] - anchor.off[k])));
    if (slopes.includes(null)) return null;
    let open = free.map((_, j) => j);
    const at = [...anchor.at];
    while (open.length) {
      const left = anchor.off.map((o, k) => -o - free.reduce((s, i, j) => s + (open.includes(j) ? 0 : slopes[k][j] * (at[i] - anchor.at[i]) / width[i]), 0));
      const step = normal(slopes.map((row) => open.map((j) => row[j])), targets.map((t) => t.weight), left);
      if (!step) return null;
      const past = open.filter((j, n) => { const i = free[j]; const to = anchor.at[i] + step[n] * width[i]; at[i] = within(i, to); return at[i] !== to; });
      if (!past.length) break;
      open = open.filter((j) => !past.includes(j));
    }
    return { at, reach: Math.max(1e-6, near[0].d, apart(at, anchor.at)) };
  }

  const scan = [start];
  for (const i of dims) scan.push(...[params[i].max, params[i].min, anywhere(i)].map((v) => swapped(start, i, v)));
  while (scan.length % BATCH) scan.push(dims.map(anywhere));
  yield* bake(scan);

  let best;
  let stuck = 0;
  let checked = false;
  for (;;) {
    const quiet = unfelt();
    const felt = dims.filter((i) => !quiet.includes(i));
    const free = felt.length ? felt : dims;
    const ranked = trials.filter((t) => dims.every((i) => felt.includes(i) || t.at[i] === start[i]))
      .sort((a, b) => a.loss - b.loss);
    stuck = best && ranked[0].loss > 0.99 * best.loss ? stuck + 1 : 0;
    best = ranked[0];
    const pinned = felt.filter((i) => [params[i].min, params[i].max].includes(best.at[i]));
    const spent = trials.length >= bakes;
    if (best.met || spent || (stuck >= STUCK * free.length ** 2 && pinned.length)) {
      return { best, bakes: trials.length, quiet, pinned, stop: best.met ? 'met' : pinned.length && stuck ? 'bounds' : 'budget' };
    }
    const next = [];
    const fresh = (at) => [...trials.map((t) => t.at), ...next].every((b) => apart(at, b) > 1e-9);
    const deal = (draw) => {
      let at = draw();
      for (let tries = 1; tries < DRAWS && !fresh(at); tries += 1) at = draw();
      next.push(at);
    };
    const read = ranked.filter((t) => !t.readings.includes(null));
    if (!checked && read.length) for (const i of quiet) next.push(swapped(best.at, i, anywhere(i)));
    checked ||= read.length > 0;
    const spread = read.reduce((kept, t) => (kept.every((k) => apart(k.at, t.at) > SPREAD) ? [...kept, t] : kept), []);
    const steps = (stuck ? spread : read).slice(0, ANCHORS).map((a) => newton(a, free, read)).filter(Boolean);
    for (const { at } of steps) if (fresh(at)) next.push(at);
    const about = steps[0] ?? { at: best.at, reach: 0.25 };
    const wide = Math.min(BATCH - 3, 1 + stuck);
    while (next.length < BATCH - wide) {
      const reach = about.reach * 2 ** (2 - (next.length % 5));
      deal(() => about.at.map((v, i) => (free.includes(i) ? within(i, v + (2 * random() - 1) * reach * width[i]) : v)));
    }
    while (next.length < BATCH) deal(() => start.map((v, i) => (free.includes(i) ? anywhere(i) : v)));
    yield* bake(next);
  }
}
