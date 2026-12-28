import { chartsOf, clip, readInput, readOutput, triangleDistance } from './charts.mjs';

const BOUND = 1e-6;
const fixed = (n) => String(Number(n.toPrecision(6)));
const at = (uv) => `(${uv.map(fixed).join(', ')})`;
const outside = (uv) => uv.some((x) => !(x >= 0 && x <= 1));

function lockedCharts(mesh, lock) {
  const chart = chartsOf(mesh.faces, mesh.faces.map(() => true));
  const named = new Map();
  for (const f of lock) if (!named.has(chart[f])) named.set(chart[f], f);
  return [...named].map(([c, face]) => ({ face, faces: mesh.faces.flatMap((_, k) => (chart[k] === c ? [k] : [])) }));
}

export function refusals(params, input) {
  const pins = params.pins ?? [];
  const lock = params.lock ?? [];
  if (!pins.length && !lock.length) return [];
  const mesh = readInput(input);
  const found = [];
  const vertices = mesh.positions.length;
  const seen = new Set();
  for (const { vertex, uv } of pins) {
    if (vertex >= vertices) found.push(`vertex ${vertex} carries a pin, and the input has ${vertices} vertices`);
    else if (seen.has(vertex)) found.push(`vertex ${vertex} carries two pins`);
    seen.add(vertex);
    if (outside(uv)) found.push(`the pin on vertex ${vertex} at ${at(uv)} lies outside the tile [0, 1] × [0, 1]`);
  }
  if (!lock.length) return found;
  const bad = lock.filter((f) => f >= mesh.faces.length);
  if (bad.length) return [...found, `lock names the faces ${bad.join(', ')}, and the input has ${mesh.faces.length} faces`];
  if (!mesh.uv1) return [...found, 'lock keeps the uv1 the input carries, and the input has no uv1'];
  const charts = lockedCharts(mesh, lock);
  const res = params.resolution;
  for (const c of charts) {
    const corner = c.faces.flatMap((k) => mesh.faces[k]).find((v) => outside(mesh.uv1[v]));
    if (corner !== undefined) found.push(`the chart of face ${c.face} has a corner at ${at(mesh.uv1[corner])}, outside the tile [0, 1] × [0, 1]`);
    for (const { vertex, uv } of pins) {
      const held = c.faces.some((k) => mesh.faces[k].includes(vertex)) ? mesh.uv1[vertex] : undefined;
      if (held && Math.hypot(held[0] - uv[0], held[1] - uv[1]) > BOUND) found.push(`vertex ${vertex} is pinned at ${at(uv)} and lies in the chart of face ${c.face}, which keeps it at ${at(held)}`);
    }
  }
  const tris = charts.map((c) => c.faces.map((k) => mesh.faces[k].map((v) => [mesh.uv1[v][0] * res, mesh.uv1[v][1] * res])));
  for (let i = 0; i < charts.length; i += 1) for (let j = i + 1; j < charts.length; j += 1) {
    let [overlap, gap] = [0, Infinity];
    for (const a of tris[i]) for (const b of tris[j]) {
      overlap += clip(a, b);
      gap = Math.min(gap, triangleDistance(a, b));
    }
    const pair = `the chart of face ${charts[i].face} and the chart of face ${charts[j].face}`;
    if (overlap > BOUND) found.push(`${pair} overlap`);
    else if (gap < params.padding) found.push(`${pair} lie ${fixed(gap)} px apart at ${res} px, under the padding of ${params.padding} px`);
  }
  return found;
}

export function constraintErrors(params, input, outputs) {
  const pins = params.pins ?? [];
  const lock = params.lock ?? [];
  if (!pins.length && !lock.length) return { found: [] };
  const mesh = readInput(input);
  const out = readOutput(outputs.mesh, mesh);
  const uv = out.uv1 ?? [];
  const found = [];
  const readings = {};
  if (pins.length) {
    let first;
    readings.pin_error = 0;
    for (const { vertex, uv: pin } of pins) {
      const copies = out.source.flatMap((s, v) => (s === vertex ? [v] : []));
      const error = copies.length ? Math.max(...copies.map((v) => Math.hypot(uv[v][0] - pin[0], uv[v][1] - pin[1]))) : Infinity;
      readings.pin_error = Math.max(readings.pin_error, error);
      if (error > BOUND && !first) first = `pin_error ${fixed(error)}: vertex ${vertex} lies ${copies.length ? fixed(error) : 'nowhere in the output, so infinitely far'} from its pin ${at(pin)}`;
    }
    if (first) found.push(first);
  }
  if (lock.length) {
    readings.lock_error = 0;
    for (const c of lockedCharts(mesh, lock)) {
      let move = 0;
      for (const k of c.faces) mesh.faces[k].forEach((v, corner) => {
        const w = out.faces[k]?.[corner];
        const now = w === undefined ? undefined : uv[w];
        move = Math.max(move, now ? Math.hypot(now[0] - mesh.uv1[v][0], now[1] - mesh.uv1[v][1]) : Infinity);
      });
      readings.lock_error = Math.max(readings.lock_error, move);
      if (move > BOUND) found.push(`lock_error ${fixed(move)}: the chart of face ${c.face} moved ${fixed(move)} UV units`);
    }
  }
  if (readings.pin_error === Infinity) readings.pin_error = Number.MAX_VALUE;
  if (readings.lock_error === Infinity) readings.lock_error = Number.MAX_VALUE;
  return { found, readings };
}
