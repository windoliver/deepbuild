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

export function fitDraws({ few, many, coarse, fine }) {
  const perVertex = Math.max((fine.ns - coarse.ns) / (fine.items * (fine.vertices - coarse.vertices)), 0);
  const added = many.items * many.vertices - few.items * few.vertices;
  const perItem = Math.max((many.ns - few.ns - perVertex * added) / (many.items - few.items), 0);
  return { ns_per_item: Number(perItem.toFixed(1)), ns_per_vertex: Number(perVertex.toFixed(2)) };
}
