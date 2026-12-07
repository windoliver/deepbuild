import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, film, fl, issuesOf, none, present, runShow, scenario, show, type Line } from '../220/helpers.ts';
import { AC, TIMEOUT, judged, measured, scratch, storeFiles, useShow, writeJson } from './helpers.ts';

const debugShow = useShow('debug');
const releaseShow = useShow('release');
const HZ = 120;
const FRAMES = 2 * HZ;
const VALUE_PART = '\\sqrt{\\value{k}}';
const FIXED_PART = 'r =';
const PARTS = [FIXED_PART, VALUE_PART];
const PATHS = ['items/fc/parts', 'items/fd/parts'];

function liveFormula(id: string, pos: [number, number]): Line {
  return {
    id, kind: 'vector@1', layer: 'main', name: `Live formula ${id}`, order: `d${id}`,
    params: {
      formula: { syntax: 'latex_math', parts: PARTS.map((source) => ({ source })), display: true, font: 'new_computer_modern_math', macros: [], values: { k: 1 } },
      size: [600, 120], colors: { currentColor: 'ink' }, alt: PARTS.join(' '),
    },
    at: { pos: [pos[0], pos[1], 0] },
  };
}
const liveFilm = (): Line => film('live-formulas', [liveFormula('fc', [50, 60]), liveFormula('fd', [50, 260])], {
  channels: { kc: { target: 'items/fc/params/formula/values/k', type: 'f32', keys: { k0: { t: '0s', value: 1, interp: 'linear' }, k1: { t: '2s', value: 1000 } } } },
  drivers: { kd: { target: 'items/fd/params/formula/values/k', expr: '1 + 499.5 * t', vars: { t: 'time' } } },
});

interface LivePart { id: string; source: string; box: [number, number, number, number] }
function livePartsOf(reply: Line, path: string, what: string): LivePart[] {
  const parts = reply['values']?.[path];
  expect(Array.isArray(parts) && parts.length === PARTS.length, `${what}: eval's values["${path}"] is the formula's ${PARTS.length} parts at t: ${show(reply['values'] ?? reply)}`).toBe(true);
  return (parts as Line[]).map((p, i) => {
    const box = p['box'];
    expect(typeof p['id'] === 'string' && typeof p['source'] === 'string' && Array.isArray(box) && box.length === 4 && box.every((v: unknown) => typeof v === 'number' && Number.isFinite(v)), `${what}: ${path}[${i}] is {id, source, box: [x, y, w, h]}: ${show(p)}`).toBe(true);
    return { id: p['id'] as string, source: p['source'] as string, box: box as [number, number, number, number] };
  });
}
const bySource = (parts: LivePart[], source: string, what: string): LivePart => {
  const found = parts.find((p) => p.source === source);
  expect(found, `${what}: a part whose source is ${source}: ${show(parts)}`).toBeDefined();
  return found!;
};

describe(`${AC[4]} a formula bound to a channel or a driver updates at 120 Hz in the canvas, with no offline job`, () => {
  it(`${AC[4]} at each 1/120 s over 2 s, the channel-bound and driver-bound formulas' parts widen with k from 1 to 1000, agree with each other, seek back the same, and no job's SVG is kept`, () => {
    const bin = debugShow();
    const store = scratch();
    const times = [...Array.from({ length: FRAMES + 1 }, (_, k) => fl(k / HZ)), fl(1)];
    const replies = runShow(bin, scenario(store, [present(DOC.a, liveFilm()), ...times.map((t) => ({ call: 'eval', doc: DOC.a, t, paths: PATHS }))]));
    expect(replies[0]?.['outcome'], `the film with two live formulas is presented: ${show(replies[0])}`).toBe('presented');
    const errors = issuesOf(replies[0]!, store).filter((i) => i['severity'] === 'error');
    expect(errors, `presenting the live formulas raises no error: ${show(errors)}`).toEqual([]);
    const failures: string[] = [];
    const ratios: number[] = [];
    times.slice(0, FRAMES + 1).forEach((_, k) => {
      const what = `frame ${k} (t = ${(k / HZ).toFixed(4)} s)`;
      const reply = replies[1 + k]!;
      const fc = livePartsOf(reply, PATHS[0]!, what);
      const fd = livePartsOf(reply, PATHS[1]!, what);
      for (const source of PARTS) {
        const [c, d] = [bySource(fc, source, what).box, bySource(fd, source, what).box];
        if (Math.abs(c[2] - d[2]) > 0.001 || Math.abs(c[3] - d[3]) > 0.001) failures.push(`${what}: ${source} is ${c[2]} × ${c[3]} u bound to the channel and ${d[2]} × ${d[3]} u bound to the driver`);
      }
      ratios.push(bySource(fc, VALUE_PART, what).box[2] / bySource(fc, FIXED_PART, what).box[2]);
    });
    ratios.forEach((r, k) => { if (k > 0 && r < ratios[k - 1]! * (1 - 1e-6)) failures.push(`frame ${k}: ${VALUE_PART} narrows to ${r.toFixed(4)} × ${FIXED_PART}'s width from ${ratios[k - 1]!.toFixed(4)} while k grows`); });
    const distinct = ratios.filter((r, k) => k === 0 || Math.abs(r - ratios[k - 1]!) > 1e-3).length;
    if (distinct < 3) failures.push(`${VALUE_PART}'s width takes ${distinct} values as k goes from 1 to 1000 (1 to 4 digits), not at least 3: ${ratios.filter((_, k) => k % 30 === 0).map((r) => r.toFixed(4)).join(', ')}`);
    const again = replies[2 + FRAMES]!;
    if (JSON.stringify(again['values']) !== JSON.stringify(replies[1 + HZ]!['values'])) failures.push(`t = 1 s evaluated again after 2 s draws other parts: ${show(again['values'])} vs ${show(replies[1 + HZ]!['values'])}`);
    const svgs = storeFiles(store).filter((f) => /^\s*(<\?xml[^>]*>\s*)?<svg/.test(readFileSync(join(store, f), 'utf8').slice(0, 512)));
    if (svgs.length) failures.push(`an SVG was kept in the evidence store, as an offline job keeps one: ${svgs.join(', ')}`);
    none(failures, 'the live formulas over 2 s at 120 Hz');
  }, TIMEOUT);

  it(`${AC[4]} each frame of the channel- and driver-bound formulas over 2 s at 120 Hz evaluates within 1/120 s (8.33 ms) at p99 by judgeLimit`, async () => {
    const bin = releaseShow();
    const store = scratch();
    const file = writeJson(scratch(), 'scenario.json', scenario(store, [present(DOC.a, liveFilm()), { call: 'frames', doc: DOC.a, count: FRAMES, from: '0s', step: '1/120s' }]));
    const readings = measured(['frames', bin, file]);
    await judged(1000 / HZ, readings, 'the live formulas, frame_ms p99 per run of 240 frames');
  }, TIMEOUT);
});
