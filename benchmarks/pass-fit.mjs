import { readFileSync, writeFileSync } from 'node:fs';

export const FLOOR_NS_PER_PX = 0.0001;
export const SMALL_PX = 256 * 256;
export const LARGE_PX = 1024 * 1024;

export function fitPass(small, large) {
  const slope = Math.max((large.ns - small.ns) / (large.px - small.px), 0);
  return { ns_per_px: Number(Math.max(slope, FLOOR_NS_PER_PX).toFixed(4)), ns_per_pass: Math.max(Math.round(small.ns - slope * small.px), 0) };
}

export function costsFit({ costs, planted }) {
  const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
  const readings = JSON.parse(readFileSync(arg('--readings'), 'utf8'));
  const file = JSON.parse(readFileSync(costs, 'utf8'));
  for (const [pass, ns] of Object.entries(readings)) {
    const { ns_per_px, ns_per_pass, us_per_mb, step_mb, us_per_mb_above, ...rest } = file.terms[pass] ?? {};
    const fit = fitPass({ px: SMALL_PX, ns: ns[256] }, { px: LARGE_PX, ns: ns[1024] });
    if (planted === 'keeps_slope_alone') delete fit.ns_per_pass;
    file.terms[pass] = { ...rest, ...fit };
  }
  writeFileSync(arg('--out'), `${JSON.stringify(file, null, 2)}\n`);
  console.log(JSON.stringify(Object.fromEntries(Object.keys(readings).map((pass) => [pass, file.terms[pass]]))));
}

export const drawReading = (scene, items, vertices) => ({ items, vertices, ns: scene.times.frame });

export const frameShares = (times) => ({ ...times, 'scene3d.output': Math.max(times.frame - times['scene3d.geometry'], 0) });

const pixelsNs = ({ rw_bytes_per_px = 0, us_per_mb = 0, step_mb = 0, us_per_mb_above = 0 }, px) => {
  const mb = (px * rw_bytes_per_px) / 1e6;
  return mb * (step_mb > 0 && mb >= step_mb ? us_per_mb_above : us_per_mb) * 1e3;
};

export function fitDraws({ grids, coarse, fine, fixed }) {
  const readings = [...grids, coarse, fine];
  if (!readings.every(({ ns }) => ns > 0)) throw Error(`a draw reading has no frame GPU time: ${JSON.stringify(readings)}`);
  const ns_per_vertex = Number(((fine.ns - coarse.ns) / (fine.items * (fine.vertices - coarse.vertices))).toFixed(2));
  const items = grids.map((g) => ({ n: g.items, ns: g.ns - ns_per_vertex * g.items * g.vertices }));
  const [few, many] = items.slice(-2);
  const ns_per_item = Number(((many.ns - few.ns) / (many.n - few.n)).toFixed(1));
  const floor = Math.max(...items.map(({ n, ns }) => ns - ns_per_item * n));
  const fit = { ns_per_item, ns_per_vertex, ns_floor: Math.max(Math.ceil(floor - fixed), 0) };
  if (!(fit.ns_per_item > 0 && fit.ns_per_vertex > 0)) throw Error(`the draw fit is not positive: ${JSON.stringify({ fit, readings })}`);
  return fit;
}

export function withDraws(terms, passes, readings, [w, h]) {
  const fixed = passes.reduce((ns, pass) => ns + terms[pass].ns_per_pass + pixelsNs(terms[pass], w * h), 0);
  const { ns_floor, ...draws } = fitDraws({ ...readings, fixed });
  return { ...terms['scene3d.geometry'], ns_per_pass: terms['scene3d.geometry'].ns_per_pass + ns_floor, ...draws };
}
