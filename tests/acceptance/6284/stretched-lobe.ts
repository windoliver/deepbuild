import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { BINS, NODES_PER_RECT, binOf, gridRect, integrateRect, pooledPearson, writeRectNodes, type Rect } from '../178-redraft-b/lobe-quadrature.ts';
import { fmt, runGpu, sha256, shown, tilde, type JsonObject } from '../2773/helpers.ts';

const DRAWS = 1_000_000;
const STANDARD_ERRORS = 4;
const F32_ROUNDING_ALLOWANCE = 1e-5;
const MAX_ROUNDS = 30;
const MAX_ACTIVE_RECTS = 100_000;
const RECTS_PER_CALL = 200_000;

export interface Case { roughness: number; view: number }
export interface Drawn { cos: Float64Array; phi: Float64Array; fcos: Float64Array; byBin: Int32Array[]; none: number; mean: number; se: number; nonFinite: number }
export interface Integrated { mass: Float64Array; albedo: number }
export const STRETCHED: JsonObject = { anisotropy: { strength: 0.9, rotation: 30 } };
export const ROUND: JsonObject = {};
export const nameOf = (c: Case): string => `the stretched specular lobe at view ${c.view}° and roughness ${c.roughness}`;
const lobeCall = (c: Case, shape: JsonObject, extra: JsonObject): JsonObject => ({ call: 'final_lobe', lobe: 'specular', roughness: c.roughness, view: c.view, ...shape, ...extra });

function readFloats(out: string, sha: unknown, count: number, what: string): Float32Array {
  expect(sha, `${what} is written, named by its SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const path = join(out, `${String(sha)}.f32`); const bytes = readFileSync(path);
  expect(sha256(bytes), `${what}: the file hashes to its name`).toBe(sha);
  expect(bytes.length, `${what}: ${count} f32 values`).toBe(count * 4);
  rmSync(path);
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
}

export function drawDirections(bin: string, out: string, cases: Case[], shape: JsonObject): Drawn[] {
  return runGpu(bin, out, cases.map((c) => lobeCall(c, shape, { mode: 'draw', count: DRAWS }))).map((reply, k) => {
    expect(reply['code'], `${nameOf(cases[k]!)}: the sampler answered: ${tilde(shown(reply))}`).toBeUndefined();
    const v = readFloats(out, reply['samples'], DRAWS * 5, `${nameOf(cases[k]!)}: the drawn directions`);
    const cos = new Float64Array(DRAWS); const phi = new Float64Array(DRAWS); const fcos = new Float64Array(DRAWS); const inBin: number[][] = Array.from({ length: BINS }, () => []);
    let none = 0; let sum = 0; let squares = 0; let nonFinite = 0;
    for (let s = 0; s < DRAWS; s++) {
      const [x, y, z, p, w] = [v[s * 5]!, v[s * 5 + 1]!, v[s * 5 + 2]!, v[s * 5 + 3]!, v[s * 5 + 4]!];
      const length = Math.hypot(x, y, z);
      if (!(p > 0) || !(length > 0)) { none += 1; continue; }
      if (!Number.isFinite(w) || !Number.isFinite(p)) { nonFinite += 1; continue; }
      sum += w; squares += w * w;
      cos[s] = Math.max(-1, Math.min(1, z / length)); phi[s] = (Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI); fcos[s] = w * p;
      inBin[binOf(cos[s]!, phi[s]!)]!.push(s);
    }
    const mean = sum / DRAWS;
    return { cos, phi, fcos, byBin: inBin.map((b) => Int32Array.from(b)), none, mean, se: Math.sqrt(Math.max(0, squares / DRAWS - mean * mean) / (DRAWS - 1)), nonFinite };
  });
}

function evaluateRects(bin: string, out: string, cases: Case[], shape: JsonObject, rects: Rect[][]): void {
  const asked = cases.flatMap((c, k) => Array.from({ length: Math.ceil(rects[k]!.length / RECTS_PER_CALL) }, (_, i) => (
    { c, part: rects[k]!.slice(i * RECTS_PER_CALL, (i + 1) * RECTS_PER_CALL), file: join(out, `nodes-${k}-${i}.f32`) })));
  if (asked.length === 0) return;
  const calls = asked.map(({ c, part, file }) => {
    const nodes = new Float32Array(part.length * NODES_PER_RECT * 3);
    part.forEach((r, i) => writeRectNodes(r, nodes, i * NODES_PER_RECT));
    writeFileSync(file, nodes);
    return lobeCall(c, shape, { mode: 'eval', directions: file });
  });
  runGpu(bin, out, calls).forEach((reply, k) => {
    const { c, part } = asked[k]!;
    expect(reply['code'], `${nameOf(c)}: the pdf answered: ${tilde(shown(reply))}`).toBeUndefined();
    const values = readFloats(out, reply['values'], part.length * NODES_PER_RECT * 2, `${nameOf(c)}: pdf and f·cos at the quadrature nodes`);
    part.forEach((r, i) => integrateRect(r, values, i * NODES_PER_RECT));
  });
}

function quartersOf(r: Rect, cosOf: Float64Array, phiOf: Float64Array): Rect[] {
  const c = (r.c0 + r.c1) / 2; const phi = (r.p0 + r.p1) / 2;
  return [false, true].flatMap((above) => [false, true].map((beyond) => ({
    bin: r.bin, p: 0, f: 0, peakF: 0, c0: above ? c : r.c0, c1: above ? r.c1 : c, p0: beyond ? phi : r.p0, p1: beyond ? r.p1 : phi,
    draws: r.draws.filter((s) => (cosOf[s]! >= c) === above && (phiOf[s]! >= phi) === beyond),
  })));
}

function hidesAPeakOfFCos(r: Rect, kids: Rect[], d: Drawn): boolean {
  const nodeF = Math.max(r.peakF, ...kids.map((x) => x.peakF)); const solidAngle = (r.c1 - r.c0) * (r.p1 - r.p0);
  return r.draws.some((s) => Math.abs(d.fcos[s]!) > 2 * nodeF && Math.abs(d.fcos[s]!) * solidAngle >= 1e-7);
}

export function integratePdfs(bin: string, out: string, cases: Case[], shape: JsonObject, drawn: Drawn[]): Integrated[] {
  const totals = cases.map((): Integrated => ({ mass: new Float64Array(BINS), albedo: 0 }));
  let active: Rect[][] = cases.map((_, k) => Array.from({ length: BINS }, (_, b) => gridRect(b, drawn[k]!.byBin[b]!)));
  evaluateRects(bin, out, cases, shape, active);
  for (let round = 1; active.some((a) => a.length > 0); round++) {
    const kids = active.map((rects, k) => rects.flatMap((r) => quartersOf(r, drawn[k]!.cos, drawn[k]!.phi)));
    evaluateRects(bin, out, cases, shape, kids);
    active = active.map((rects, k) => {
      const last = round >= MAX_ROUNDS || rects.length > MAX_ACTIVE_RECTS;
      return rects.flatMap((r, i) => {
        const quarters = kids[k]!.slice(4 * i, 4 * i + 4);
        const p = quarters.reduce((s, x) => s + x.p, 0); const f = quarters.reduce((s, x) => s + x.f, 0);
        const steadyP = Math.abs(p - r.p) * DRAWS <= 0.02 * Math.sqrt(Math.max(1, p * DRAWS));
        const steadyF = Math.abs(f - r.f) <= 1e-9 + 1e-6 * Math.abs(f);
        if (!last && Number.isFinite(p + f) && !(steadyP && steadyF && !hidesAPeakOfFCos(r, quarters, drawn[k]!))) return quarters;
        totals[k]!.mass[r.bin] = totals[k]!.mass[r.bin]! + p; totals[k]!.albedo += f;
        return [];
      });
    });
  }
  return totals;
}

export function pdfFailures(c: Case, d: Drawn, q: Integrated, leastP: number): string[] {
  const mass = q.mass.reduce((s, x) => s + x, 0);
  const expected = [...Array.from(q.mass, (x) => DRAWS * Math.max(0, x)), DRAWS * Math.max(0, 1 - mass)];
  const test = pooledPearson([...d.byBin.map((b) => b.length), d.none], expected);
  return [
    ...(d.nonFinite > 0 ? [`${nameOf(c)}: ${d.nonFinite} draws carry a pdf or weight that is not finite`] : []),
    ...(test.p >= leastP ? [] : [`${nameOf(c)} fails χ²: ${fmt(test.chi2)} on ${test.dof} degrees of freedom gives p = ${test.p.toExponential(3)}, under ${fmt(leastP)}; the pdf integrates to ${fmt(mass)} over the grid`]),
  ];
}
export function albedoFailures(c: Case, d: Drawn, q: Integrated): string[] {
  const gap = Math.abs(d.mean - q.albedo);
  if (gap <= STANDARD_ERRORS * d.se + F32_ROUNDING_ALLOWANCE) return [];
  return [`${nameOf(c)}: the mean of f·cos ÷ pdf is ${fmt(d.mean)} and the albedo by quadrature ${fmt(q.albedo)}, ${fmt(gap / Math.max(d.se, 1e-300))} standard errors apart`];
}
