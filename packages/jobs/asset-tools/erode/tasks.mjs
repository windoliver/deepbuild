import { receivers } from './drainage.mjs';
import { Trail, fall } from './droplets.mjs';
import { settle, shed } from './thermal.mjs';

export function views(shared) {
  return {
    h: new Float64Array(shared.h),
    fill: new Float64Array(shared.fill),
    rec: new Int32Array(shared.rec),
    dist: new Float64Array(shared.dist),
    out: new Float64Array(shared.out),
    sum: new Float64Array(shared.sum),
    next: new Float64Array(shared.next),
    outlet: new Uint8Array(shared.outlet),
    laid: new Float64Array(shared.laid),
  };
}

export function tasks(g, v) {
  const ground = { ...g, outlet: v.outlet };
  let trail;
  return {
    receivers: ({ src, r0, r1 }) => receivers(g, src === 'fill' ? v.fill : v.h, v.rec, v.dist, v.outlet, r0, r1),
    shed: ({ talus, rate, r0, r1, plant }) => { shed(g, talus, rate, v.h, v.out, v.sum, r0, r1, plant); return 0; },
    settle: ({ talus, r0, r1 }) => settle(g, talus, v.h, v.out, v.sum, v.next, r0, r1),
    drops: ({ p, k0, k1, plant }) => {
      if (!trail || trail.radius !== p.radius) trail = new Trail(p.radius);
      trail.n = 0;
      for (let k = k0; k < k1; k++) {
        const start = trail.n;
        fall(ground, p, v.h, k, trail);
        if (plant === 'droplets_as_threads_finish') {
          for (let e = start; e < trail.n; e++) {
            v.h[trail.cells[e]] += trail.amounts[e];
            if (trail.amounts[e] > 0) v.laid[trail.cells[e]] += trail.amounts[e];
          }
          trail.n = start;
        }
      }
      return { cells: trail.cells.slice(0, trail.n), amounts: trail.amounts.slice(0, trail.n) };
    },
  };
}
