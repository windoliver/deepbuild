import { describe, expect, it } from 'vitest';
import { ALBERS, AT, LOOK, SILK, lineDoc, silkRoad, type Xy } from './fixtures.ts';
import { AC, TIMEOUT, answers, arr, importGeojson, none, num, obj, shapesOf } from './helpers.ts';
import { R_KM, decodeLayer, lineAt, pointText, run, sameChain, type LonLat } from './shapes.ts';

const ZOOM = 4;
const MAX_STRAY_PX = 0.25;
const F32_SLACK_PX = 1e-3;
const DENSE = 4000;
const RAD = Math.PI / 180;

function albers([lon, lat]: LonLat): Xy {
  const [s1, s2] = ALBERS.parallels.map((v) => Math.sin(v * RAD)) as [number, number];
  const n = (s1 + s2) / 2;
  const c = Math.cos(ALBERS.parallels[0] * RAD) ** 2 + 2 * n * s1;
  const rho = (phi: number): number => Math.sqrt(c - 2 * n * Math.sin(phi * RAD)) / n;
  const theta = n * (((((lon - ALBERS.center[0] + 180) % 360) + 360) % 360) - 180) * RAD;
  const x = rho(lat) * Math.sin(theta), y = rho(ALBERS.center[1]) - rho(lat) * Math.cos(theta);
  return [AT[0] + ALBERS.scale * R_KM * x, AT[1] - ALBERS.scale * R_KM * y];
}
const unit = ([lon, lat]: LonLat): [number, number, number] => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
function greatCircle(a: LonLat, b: LonLat, steps: number): LonLat[] {
  const [u, v] = [unit(a), unit(b)];
  const omega = Math.acos(Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]));
  return Array.from({ length: steps + 1 }, (_, k) => {
    const t = k / steps;
    const [p, q] = [Math.sin((1 - t) * omega) / Math.sin(omega), Math.sin(t * omega) / Math.sin(omega)];
    const w = [p * u[0] + q * v[0], p * u[1] + q * v[1], p * u[2] + q * v[2]] as const;
    return [Math.atan2(w[1], w[0]) / RAD, Math.atan2(w[2], Math.hypot(w[0], w[1])) / RAD];
  });
}
function toSegment(p: Xy, a: Xy, b: Xy): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function nearness(line: Xy[], cell: number): (p: Xy) => number {
  const grid = new Map<string, number[]>();
  const key = (i: number, j: number): string => `${i},${j}`;
  line.slice(1).forEach((b, s) => {
    const a = line[s]!;
    for (let i = Math.floor(Math.min(a[0], b[0]) / cell); i <= Math.floor(Math.max(a[0], b[0]) / cell); i++) {
      for (let j = Math.floor(Math.min(a[1], b[1]) / cell); j <= Math.floor(Math.max(a[1], b[1]) / cell); j++) {
        const list = grid.get(key(i, j));
        if (list) list.push(s); else grid.set(key(i, j), [s]);
      }
    }
  });
  return (p) => {
    const [i, j] = [Math.floor(p[0] / cell), Math.floor(p[1] / cell)];
    let best = Infinity;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      for (const s of grid.get(key(i + di, j + dj)) ?? []) best = Math.min(best, toSegment(p, line[s]!, line[s + 1]!));
    }
    if (best <= cell) return best;
    return line.slice(1).reduce((m, b, s) => Math.min(m, toSegment(p, line[s]!, b)), Infinity);
  };
}
const along = (line: Xy[], per: number): Xy[] => [line[0]!, ...line.slice(1).flatMap((b, s) => {
  const a = line[s]!;
  return Array.from({ length: per }, (_, k): Xy => [a[0] + ((b[0] - a[0]) * (k + 1)) / per, a[1] + ((b[1] - a[1]) * (k + 1)) / per]);
})];

describe(`${AC[3]} an imported line draws on the great circle through #898's splitting`, () => {
  it(`${AC[3]} the line Silk from (80°, 30°) through (105°, 45°) to (130°, 35°), read from the asset and drawn on albers at zoom ${ZOOM}, stays within 0.25 px of the source's great circle`, () => {
    const layer = decodeLayer(shapesOf(importGeojson(silkRoad(), 'name'), 'the line Silk'), 'the line Silk');
    const line = lineAt(layer, 'Silk', 'the line Silk');
    expect(line.arcs.length, 'Silk is one LineString, so one arc').toBe(1);
    const kept = run(layer, line.arcs[0]!);
    expect(sameChain(kept, SILK), `Silk's arc keeps the source's positions in order within 1e-9°: ${JSON.stringify(kept)}`).toBe(true);

    const [answer] = answers('geometry', [{ doc: lineDoc('albers', kept), item: 'line', t: 0, look: LOOK, view: { zoom: ZOOM } }]);
    const pieces = arr(answer!['subpaths'], 'Silk\'s geometry: subpaths').map((s) => arr(obj(s, 'a subpath')['points'], 'Silk\'s points').map((p) => arr(p, 'a point').map((v) => num(v, 'a coordinate')) as Xy));
    expect(pieces.length, 'Silk draws as one piece on albers, which tears it nowhere').toBe(1);
    const drawn = pieces[0]!;
    const truth = SILK.slice(1).flatMap((b, i) => greatCircle(SILK[i]!, b, DENSE).slice(i === 0 ? 0 : 1)).map(albers);
    const failures: string[] = [];
    const toDrawn = nearness(drawn, 1);
    SILK.forEach((p, i) => {
      const off = toDrawn(albers(p)) * ZOOM;
      if (!(off <= MAX_STRAY_PX)) failures.push(`Silk's drawn line passes ${off.toFixed(3)} px from its position ${i + 1} ${pointText(p)}`);
    });
    const ends: [Xy, LonLat][] = [[drawn[0]!, SILK[0]!], [drawn[drawn.length - 1]!, SILK[SILK.length - 1]!]];
    for (const [at, p] of ends) {
      const want = albers(p);
      const off = Math.hypot(at[0] - want[0], at[1] - want[1]) * ZOOM;
      if (!(off <= MAX_STRAY_PX)) failures.push(`Silk's drawn end is ${off.toFixed(3)} px from ${pointText(p)}`);
    }
    const toTruth = nearness(truth, 1);
    let worst = 0, worstAt: Xy = [0, 0];
    for (const p of along(drawn, 16)) {
      const off = toTruth(p) * ZOOM;
      if (off > worst) { worst = off; worstAt = p; }
    }
    if (!(worst <= MAX_STRAY_PX + F32_SLACK_PX)) failures.push(`Silk's drawn line strays ${worst.toFixed(3)} px from the great circle at (${worstAt[0].toFixed(2)}, ${worstAt[1].toFixed(2)}) u`);
    let missed = 0, missedAt: Xy = [0, 0];
    for (const p of truth) {
      const off = toDrawn(p) * ZOOM;
      if (off > missed) { missed = off; missedAt = p; }
    }
    if (!(missed <= MAX_STRAY_PX + F32_SLACK_PX)) failures.push(`the great circle runs ${missed.toFixed(3)} px from Silk's drawn line at (${missedAt[0].toFixed(2)}, ${missedAt[1].toFixed(2)}) u`);
    none(failures, 'Silk on albers');
  }, TIMEOUT);
});
