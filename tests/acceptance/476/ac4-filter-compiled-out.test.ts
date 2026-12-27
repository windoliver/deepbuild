import { describe, it } from 'vitest';
import { HALL, hallDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, arr, expectLight, failsNaming, frameAt, hashOf, look, none, num, obj, passesOf, requireMetal, runWithRays, useDir, useGpu, view3d,
  type JsonObject, type Planted,
} from './helpers.ts';

const gpu = useGpu();
const without = useGpu('without-edge-filter');
const dir = useDir();
const PASS = 'scene3d.rays_filter';
const LOOK = look({ tone: 'filmic', exposure: 12, live: 1, export: 64, history: true });

function calls(out: string, tag: string): JsonObject[] {
  const hall = (name: string, fields: JsonObject): JsonObject => view3d(out, `${tag}-${name}`, hallDoc(), HALL.size, { look: LOOK, fps: 10, from: 0, targets: ['final'], timings: true, ...fields });
  return [
    hall('back', { class: 'render_back', frames: 2, capture: [0, 1], render_noise: true }),
    hall('export', { class: 'export', frames: 1, capture: [0] }),
  ];
}
const variances = (reply: JsonObject, what: string): number[] =>
  arr(reply['render_noise'], `${what}: render_noise`).map((r, i) => num(obj(r, `${what}: render_noise[${i}]`)['variance'], `${what}: render_noise[${i}].variance`));

function filterFailures(planted?: Planted): string[] {
  const out = dir();
  const moving = view3d(out, 'moving', hallDoc(), HALL.size, {
    look: LOOK, fps: 10, from: 0, frames: 4, class: 'live', capture: [3], targets: ['final'], timings: true,
    viewer: [0, 1, 2, 3].map((frame) => ({ frame, camera: { azimuth: 4 * frame } })),
  });
  const [back, still, live] = runWithRays(gpu(), out, [...calls(out, 'real'), moving], planted);
  const [backWithout, stillWithout] = runWithRays(without(), out, calls(out, 'without'));
  for (const [r, what] of [[back, 'the render-back'], [still, 'the export'], [live, 'the moving live view'], [backWithout, 'the render-back without the filter'], [stillWithout, 'the export without the filter']] as const) expectLight(r!, 'rays', what);
  const failures: string[] = [];
  if (!passesOf(frameAt(live!, 3, 'the moving live view'), 'the moving live view').includes(PASS)) failures.push(`the moving live view's frame 3 lists no ${PASS} pass, so the filter never ran where it belongs`);
  for (const [r, w, what, frames] of [[back, backWithout, 'the render-back at 64 samples', [0, 1]], [still, stillWithout, 'the export', [0]]] as const) {
    for (const n of frames) {
      const f = frameAt(r!, n, what);
      const a = hashOf(f, what); const b = hashOf(frameAt(w!, n, `${what} without the filter`), `${what} without the filter`);
      if (a !== b) failures.push(`${what}'s frame ${n} has pixel hash ${a}, the build with the edge-aware filter (${PASS}) compiled out ${b}`);
      if (passesOf(f, what).includes(PASS)) failures.push(`${what}'s frame ${n} lists the pass ${PASS}`);
    }
  }
  const v = variances(back!, 'the render-back'); const vw = variances(backWithout!, 'the render-back without the filter');
  if (v.length === 0 || JSON.stringify(v) !== JSON.stringify(vw)) failures.push(`render.noise reads variance ${JSON.stringify(v)} from the render-back, ${JSON.stringify(vw)} from the build without ${PASS}`);
  return failures;
}

describe(`${AC[4]} render-back and export in the castle's hall never run the edge-aware filter`, () => {
  it(`${AC[4]} with rays on, a render-back at 64 samples and an export frame of the hall each equal by pixel hash the build with the edge-aware filter compiled out, and render.noise reads the same variance`, () => {
    requireMetal();
    none(filterFailures(), 'the hall without the edge-aware filter');
  }, TIMEOUT);

  it(`${AC[4]} the planted render-back that runs the edge-aware filter differs from the build without it and fails, naming ${PASS}`, () => {
    requireMetal();
    failsNaming(filterFailures('render_back_runs_edge_filter'), [PASS], 'render_back_runs_edge_filter');
  }, TIMEOUT);
});
