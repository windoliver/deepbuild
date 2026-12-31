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

export function coveredTerm(pass, readings) {
  const rate = readings.reduce((s, r) => s + r.covered * r.ns_past_terms, 0) / readings.reduce((s, r) => s + r.covered ** 2, 0);
  if (!(rate > 0)) throw Error(`${pass}: its time doesn't rise with the pixels its sprites cover: ${JSON.stringify(readings)}`);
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
