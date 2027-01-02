export const REFERENCE_DISPLAYS = [[3456, 2234], [2560, 1664], [3472, 2266], [3024, 1964]];
export const DRAWS_SIZE = REFERENCE_DISPLAYS[3];

const CLASS_SIZES = [[480, 270], [640, 360], [640, 400], [800, 600], [1280, 720], [1280, 800], [1920, 1080]];
const SHOWPIECE_MOVING_SCALE = 0.5;
const STEP_UP = 1.1;

export const PASS_SIZES = [
  [256, 256],
  ...CLASS_SIZES,
  ...REFERENCE_DISPLAYS.map(([w, h]) => [Math.round(w * SHOWPIECE_MOVING_SCALE), Math.round(h * SHOWPIECE_MOVING_SCALE)]),
  ...REFERENCE_DISPLAYS,
];

const usPerMbThroughOrigin = (points) => points.reduce((s, p) => s + p.us * p.mb, 0) / points.reduce((s, p) => s + p.mb * p.mb, 0);

const miss = (points, rate) => points.reduce((s, p) => s + (rate * p.mb - p.us) ** 2, 0);

const rounded = (x, digits) => Number(x.toFixed(digits));

export function pixelsNs({ ns_per_px = 0, rw_bytes_per_px = 0, us_per_mb = 0, step_mb = 0, us_per_mb_above = 0 }, px) {
  const mb = (px * rw_bytes_per_px) / 1e6;
  return ns_per_px * px + mb * (step_mb > 0 && mb >= step_mb ? us_per_mb_above : us_per_mb) * 1e3;
}

const IN_LINE_SHARE = 0.25;
const IN_LINE_FLOOR_NS = 60_000;

const middle = (xs) => {
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const inLine = (off, of) => Math.abs(off) <= Math.max(IN_LINE_SHARE * Math.abs(of), IN_LINE_FLOOR_NS);

export function pairedReadings(pairs, charged_ns, px) {
  const depths = [...new Set(pairs.map((p) => p.depth))].sort((a, b) => a - b);
  return depths.map((depth) => {
    const own = pairs.filter((p) => p.depth === depth);
    const drops = own.map((p) => p.frame_ns - p.bare_ns);
    const ns = middle(drops);
    const covered = depth * px;
    return { depth, covered, pairs: own, ns, spread_ns: Math.max(...drops) - Math.min(...drops), ns_past_terms: ns - charged_ns, ns_per_covered_px: (ns - charged_ns) / covered };
  });
}

export function coveredTerm(pass, readings) {
  const spread = readings.filter((r) => !inLine(r.spread_ns, r.ns));
  if (spread.length > 0) throw Error(`${pass}: pair drops spread past a quarter of their median and 60 us at depths ${spread.map((r) => r.depth)}: ${JSON.stringify(readings)}`);
  const rate = readings.reduce((s, r) => s + r.covered * r.ns_past_terms, 0) / readings.reduce((s, r) => s + r.covered ** 2, 0);
  if (!(rate > 0)) throw Error(`${pass}: its time doesn't rise with the pixels its sprites cover: ${JSON.stringify(readings)}`);
  const astray = readings.filter((r) => !inLine(r.ns_past_terms - rate * r.covered, rate * r.covered));
  if (astray.length > 0) throw Error(`${pass}: readings not in line with ${rate} ns a covered pixel at depths ${astray.map((r) => r.depth)}: ${JSON.stringify(readings)}`);
  return Number(rate.toPrecision(3));
}

export function passTerms({ pass, rw_bytes_per_px, readings }) {
  const points = readings
    .map(({ size: [w, h], ns }) => ({ mb: (w * h * rw_bytes_per_px) / 1e6, us: ns / 1e3 }))
    .filter((p) => p.mb > 0 && p.us > 0)
    .sort((a, b) => a.mb - b.mb);
  if (points.length === 0) throw Error(`${pass}: no reading to fit`);
  const one = usPerMbThroughOrigin(points);
  let best = { miss: miss(points, one), under: one, above: one, step: 0 };
  for (let k = 1; k < points.length; k++) {
    if (points[k].mb === points[k - 1].mb) continue;
    const under = usPerMbThroughOrigin(points.slice(0, k));
    const above = usPerMbThroughOrigin(points.slice(k));
    if (above < under * STEP_UP) continue;
    const split = miss(points.slice(0, k), under) + miss(points.slice(k), above);
    if (split < best.miss) best = { miss: split, under, above, step: (points[k - 1].mb + points[k].mb) / 2 };
  }
  return { rw_bytes_per_px, us_per_mb: rounded(best.under, 4), step_mb: rounded(best.step, 1), us_per_mb_above: rounded(best.above, 4) };
}

export function trafficTerms(pass, rw, fixed, runs) {
  return passTerms({ pass, rw_bytes_per_px: rw, readings: runs.map(({ size, times }) => ({ size, ns: (times[pass] ?? 0) - fixed })) });
}
