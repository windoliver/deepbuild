import { describe, expect, it } from 'vitest';
import {
  AC, KEY, coverageOf, failsNaming, paintDoc, paintOn, requireGpu, run, useBin, useOut, view3dCall, view3dFrames, writeJson,
  type Chart, type JsonObject, type Planted, type Probe,
} from './helpers.ts';

const bin = useBin();
const out = useOut();
const BOX = 'crate';
const DENSITY = 512;
const AT = 300;
const TEXEL = 1 / DENSITY;
const MIP3 = 16;
const STEPS = 12;

function seamDoc(): JsonObject {
  return paintDoc({
    id: 'seam-263', boxes: [{ id: BOX, size: [1, 1, 1], pos: [0, 0, 0] }], layers: [{ onto: [BOX], density: DENSITY, size: 2048 }], seconds: 8,
    stamps: [{ step: 0, seat: 0, team: 0, tone: 0.5, pos: [0, 0.5, 0.4], radius: 0.3, shape: 0 }],
  });
}
const topProbes = Array.from({ length: STEPS }, (_, k) => ({ face: '+y', pos: [0, 0.5, 0.5 - (k + 0.5) * TEXEL] }));
const sideProbes = Array.from({ length: STEPS }, (_, k) => ({ face: '+z', pos: [0, 0.5 - (k + 0.5) * TEXEL, 0.5] }));

function seamProblems(planted?: Planted): string[] {
  const dir = out();
  const doc = writeJson(dir, 'seam.json', seamDoc());
  const [reply] = run(bin(), dir, [view3dCall({ doc, fps: 60, from: AT, frames: 1, capture: [AT], read: [KEY], probe: { paint: [...topProbes, ...sideProbes] } })], planted);
  const f = view3dFrames(reply!, 'the stamp across the box\'s top edge').find((x) => x.frame === AT);
  expect(f, `the view drew step ${AT}`).toBeDefined();
  const p = paintOn(f!, 'the stamp across the box\'s top edge');
  expect(p.probes.length, 'every probe is answered').toBe(2 * STEPS);
  const charts = p.charts.filter((c) => c.item === BOX);
  expect(charts.map((c) => c.face).sort(), `the layer lays out the box's six faces: ${JSON.stringify(p.charts)}`).toEqual(['+x', '+y', '+z', '-x', '-y', '-z']);
  const problems: string[] = [];
  const cov = (q: Probe): number => coverageOf(q.key) / 255;
  const top = p.probes.slice(0, STEPS);
  const side = p.probes.slice(STEPS);
  if (!top.some((q) => q.key !== 0)) problems.push('the stamp leaves no mark on the top face (+y)');
  if (!side.some((q) => q.key !== 0)) problems.push('the stamp leaves no mark on the side face (+z)');
  const step = (qs: Probe[]): number => Math.max(...qs.slice(1).map((q, i) => Math.abs(cov(q) - cov(qs[i]!))));
  const jump = Math.abs(cov(top[0]!) - cov(side[0]!));
  if (jump > Math.max(step(top), step(side)) + 2 / 255) problems.push(`coverage jumps by ${jump.toFixed(3)} across the seam between faces +y and +z, more than one texel's change on either side`);
  problems.push(...spans(charts));
  return problems;
}

function spans(charts: Chart[]): string[] {
  const found: string[] = [];
  const blocks = new Map<string, Set<string>>();
  for (const c of charts) {
    const [x0, y0, x1, y1] = c.rect;
    for (let by = Math.floor(y0 / MIP3); by * MIP3 < y1; by++) {
      for (let bx = Math.floor(x0 / MIP3); bx * MIP3 < x1; bx++) {
        const k = `${bx},${by}`;
        const s = blocks.get(k) ?? new Set<string>();
        s.add(c.face);
        blocks.set(k, s);
      }
    }
  }
  for (const [k, faces] of blocks) if (faces.size > 1) found.push(`the resolve's mip-3 texel (${k}) takes coverage from faces ${[...faces].sort().join(' and ')}`);
  return found;
}

describe(`${AC[5]} a stamp near an edge continues onto every face it reaches, and no mip-3 texel spans two charts`, () => {
  it(`${AC[5]} a stamp centred 0.1 m from a box's top edge marks the top and the side, continuous across the seam within one texel, and no mip-3 texel of the resolve takes coverage from another chart`, () => {
    requireGpu();
    expect(seamProblems()).toEqual([]);
  }, 3_600_000);

  it(`${AC[5]} a planted layout at the unwrap's default 4 px (--planted paint_unwrap_padding_4) bleeds and fails, naming both faces`, () => {
    requireGpu();
    failsNaming(seamProblems('paint_unwrap_padding_4'), [/takes coverage from faces [+-][xyz] and [+-][xyz]/], 'the planted paint_unwrap_padding_4');
  }, 3_600_000);
});
