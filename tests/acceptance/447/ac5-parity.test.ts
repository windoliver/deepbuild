import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import {
  AC, ROOMS, type V3, add, angleBetween, bake, dot, failsNaming, gridIrradiance, none, only, probePointsOf, project, readGrid, reflectionProbe,
  requireMetal, roomsDoc, runGpu, scale, sub, unit, useDir, useGpu, view3dCall, writeJson, type GpuPlanted, type JsonObject,
} from './helpers.ts';

const ID = AC[5];
const bin = useGpu();
const dir = useDir();

const BOX = { id: 'probe_box', c: [-2.5, 1, 0] as V3, size: [3, 4, 3] as V3, falloff: 0.2, priority: 1 };
const BALL = { id: 'probe_ball', c: [-1.5, 0.3, 0] as V3, size: [3, 3, 3] as V3, falloff: 0.3, priority: 0 };
const REFLECTION_POINTS: V3[] = [[-3.8, 0, 0.3], [-3.3, 0, 1.3], [-2.4, 0, 0.3], [-1.2, 0, 0.3], [-1.05, 0, 1.0], [-0.5, 0, 0.3], [-0.3, 0, -0.6], [-2.0, 0, -0.2]];
const LIT: V3[] = [[-1.9, 0, 0.5], [-1.4, 0, 1.0], [-0.9, 0, 0.0], [-2.4, 0, 1.1], [-1.3, 0, -1.0]];
const DARK: V3[] = [[0.3, 0, 0.1], [0.3, 0, 1.0], [1.0, 0, -1.0], [2.5, 0, 0]];

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
function boxWeight(p: V3): number {
  const q = sub(p, BOX.c); const h = scale(BOX.size, 0.5);
  return clamp01(Math.min(...[0, 1, 2].map((k) => (h[k]! - Math.abs(q[k]!)) / (BOX.falloff * h[k]!))));
}
function ballWeight(p: V3): number {
  const q = sub(p, BALL.c); const h = scale(BALL.size, 0.5);
  return clamp01((1 - Math.hypot(q[0] / h[0], q[1] / h[1], q[2] / h[2])) / BALL.falloff);
}
function parallax(p: V3, r: V3): V3 {
  const h = scale(BOX.size, 0.5);
  const t = Math.min(...[0, 1, 2].map((k) => Math.max((BOX.c[k]! + h[k]! - p[k]!) / r[k]!, (BOX.c[k]! - h[k]! - p[k]!) / r[k]!)));
  return unit(sub(add(p, scale(r, t)), BOX.c));
}

function reflectionFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const doc = roomsDoc({ id: 'two-probes', probe: false, extraItems: {
    [BOX.id]: reflectionProbe(BOX.c, BOX.size, { shape: 'box', falloff: BOX.falloff, priority: BOX.priority, reflection: { parallax: 'box' } }),
    [BALL.id]: reflectionProbe(BALL.c, BALL.size, { shape: 'ellipsoid', falloff: BALL.falloff, priority: BALL.priority, reflection: { parallax: 'none' } }),
  } });
  const at = REFLECTION_POINTS.map((p) => project(ROOMS.cam, p));
  const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'two', doc), size: ROOMS.size, probes: true, probe_points: at })], planted);
  const points = probePointsOf(only(reply!, 'two probes'), 'two probes');
  const failures: string[] = [];
  if (points.length !== at.length) failures.push(`${points.length} probe points reported for ${at.length} asked`);
  for (const pt of points) {
    const where = `at (${pt.position.map((x) => x.toFixed(2)).join(', ')})`;
    const v = unit(sub(ROOMS.cam.position, pt.position));
    const r = unit(sub(scale(pt.normal, 2 * dot(pt.normal, v)), v));
    const wBox = boxWeight(pt.position); const wBall = (1 - wBox) * ballWeight(pt.position); const wEnv = 1 - wBox - wBall;
    for (const [name, want, got] of [[BOX.id, wBox, pt.weights.get(BOX.id) ?? 0], [BALL.id, wBall, pt.weights.get(BALL.id) ?? 0], ['the environment', wEnv, pt.environment]] as const) {
      if (Math.abs(got - want) > 0.02) failures.push(`${where}: the weight of ${name} is ${got.toFixed(3)}, not ${want.toFixed(3)}`);
    }
    if (wBox > 0.02) {
      const got = pt.lookup.get(BOX.id); const want = parallax(pt.position, r);
      if (!got || angleBetween(got, want) > 1) failures.push(`${where}: the lookup of ${BOX.id} is ${JSON.stringify(got)}, not the parallax-corrected ${JSON.stringify(want.map((x) => +x.toFixed(4)))}`);
    }
    if (wBall > 0.02) {
      const got = pt.lookup.get(BALL.id);
      if (!got || angleBetween(got, r) > 1) failures.push(`${where}: the lookup of ${BALL.id} is ${JSON.stringify(got)}, not the reflected ray ${JSON.stringify(r.map((x) => +x.toFixed(4)))}`);
    }
  }
  return failures;
}

function gridFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const docJson: JsonObject = roomsDoc();
  const doc = writeJson(out, 'rooms', docJson);
  const baked = bake(bin(), out, doc, 'grid');
  const grid = readGrid(readFileSync(baked.grid.path));
  const points = [...LIT, ...DARK];
  const [reply] = runGpu(bin(), out, [view3dCall({
    doc, size: ROOMS.size, probes: true, probe_points: points.map((p) => project(ROOMS.cam, p)),
    assets: { [baked.grid.sha]: baked.grid.path }, bakes: { 'bake.rooms': { inputs: baked.inputs.key, grid: baked.grid.sha } },
  })], planted);
  const read = probePointsOf(only(reply!, 'the baked rooms'), 'the baked rooms');
  const failures: string[] = [];
  if (read.length !== points.length) return [`${read.length} probe points reported for ${points.length} asked`];
  const lum = (e: V3): number => 0.2126 * e[0] + 0.7152 * e[1] + 0.0722 * e[2];
  let litMean = 0;
  read.slice(0, LIT.length).forEach((pt, i) => {
    const want = gridIrradiance(grid, pt.position, pt.normal);
    const got = pt.irradiance;
    litMean += lum(want) / LIT.length;
    if (!got) { failures.push(`lit floor point ${i}: no irradiance reported`); return; }
    if (!(Math.abs(lum(got) - lum(want)) <= 0.02 * lum(want))) failures.push(`lit floor point ${i} at (${LIT[i]!.join(', ')}): the shaded grid gives ${lum(got).toFixed(4)}, the CPU's reading of the same grid ${lum(want).toFixed(4)}`);
  });
  if (!(litMean > 0)) failures.push('the baked grid holds no light in the lit room');
  read.slice(LIT.length).forEach((pt, i) => {
    const got = pt.irradiance ? lum(pt.irradiance) : NaN;
    if (!(got < 0.01 * litMean)) failures.push(`dark floor point ${i} at (${DARK[i]!.join(', ')}), behind the wall: ${got.toFixed(4)} leaks, over 1% of the lit room's ${litMean.toFixed(4)}`);
  });
  return failures;
}

describe(`${ID} probe parity fixtures`, () => {
  it(`${ID} box and ellipsoid blending by influence and priority and box parallax correction match their closed forms at floor points, and a probe with no parallax correction fails naming its lookup`, () => {
    requireMetal();
    none(reflectionFailures(), 'the two reflection probes');
    failsNaming(reflectionFailures('probe_parallax_none'), ['the lookup of probe_box'], '--planted probe_parallax_none');
  }, 1_800_000);

  it(`${ID} a baked grid shades the lit room as the CPU reads the same grid, leaks nothing through the wall, and a grid without its visibility term fails naming a dark point`, () => {
    requireMetal();
    none(gridFailures(), 'the baked grid');
    failsNaming(gridFailures('probe_grid_no_visibility'), ['dark floor point'], '--planted probe_grid_no_visibility');
  }, 1_800_000);
});
