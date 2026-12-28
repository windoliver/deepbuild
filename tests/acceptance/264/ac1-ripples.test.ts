import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, assetsOf, failsNaming, finalOf, frameAt, framesOf, none, requireMetal, runGpu, useGpu, useTemp, view3dCall, writeJson,
  type Frame, type Image, type Planted,
} from './helpers.ts';
import { programAsset, rippleDoc } from './fixtures.ts';
import { CELL, COLS, RIPPLES, RIPPLE_SIZE, RIPPLE_WRITES, radiusAt, rippleAt, rippleProgram } from './programs.ts';

const gpu = useGpu();
const temp = useTemp();
const SAMPLED = Array.from({ length: 20 }, (_, j) => 5 * j);
const PLAYED = SAMPLED[SAMPLED.length - 1]! + 1;
const PX = 1;

interface Run { out: string; played: Frame[]; seeked: Frame[] }
function rippleRun(planted?: Planted): Run {
  requireMetal();
  const out = temp();
  const program = rippleProgram();
  const assets = assetsOf([programAsset(out, program)]);
  const doc = writeJson(out, 'ripples', rippleDoc(program, RIPPLE_WRITES));
  const back = [...SAMPLED].reverse();
  const what = `AC1 the ripples${planted ? ` (planted ${planted})` : ''}`;
  const replies = runGpu(gpu(), out, [
    view3dCall({ doc, size: RIPPLE_SIZE, frames: PLAYED, capture: SAMPLED, assets }),
    view3dCall({ doc, size: RIPPLE_SIZE, from: back[0]!, frames: back.length, seeks: back.slice(0, -1).map((k, i) => ({ after: k, to: back[i + 1]! })), capture: 'every', assets }),
  ], what, planted);
  return { out, played: framesOf(replies[0]!, `${what}, played`), seeked: framesOf(replies[1]!, `${what}, seeked`) };
}

function ringFailures(im: Image, k: number, how: string): string[] {
  const failures: string[] = [];
  for (let i = 0; i < RIPPLES; i++) {
    const x0 = CELL * (i % COLS);
    const y0 = CELL * Math.floor(i / COLS);
    const lit: [number, number][] = [];
    for (let y = y0; y < y0 + CELL; y++) for (let x = x0; x < x0 + CELL; x++) if (im.rgba[(y * im.width + x) * 4]! > 127) lit.push([x + 0.5, y + 0.5]);
    const { centre, start } = rippleAt(i, k);
    const r = radiusAt(i, k);
    if (lit.length === 0) { failures.push(`step ${k} (${how}): ripple ${i} draws no ring; centres[${i}] = (${centre.join(', ')}), starts[${i}] = ${start} s`); continue; }
    const mx = lit.reduce((s, p) => s + p[0], 0) / lit.length;
    const my = lit.reduce((s, p) => s + p[1], 0) / lit.length;
    const off = Math.hypot(mx - centre[0], my - centre[1]);
    if (off > PX) failures.push(`step ${k} (${how}): ripple ${i}'s ring is centred at (${mx.toFixed(2)}, ${my.toFixed(2)}), ${off.toFixed(2)} px from centres[${i}] = (${centre.join(', ')})`);
    const mean = lit.reduce((s, p) => s + Math.hypot(p[0] - centre[0], p[1] - centre[1]), 0) / lit.length;
    if (Math.abs(mean - r) > PX) failures.push(`step ${k} (${how}): ripple ${i}'s ring has radius ${mean.toFixed(2)} px, not the ${r} px that starts[${i}] = ${start.toFixed(4)} s gives`);
  }
  return failures;
}
function judge(run: Run): string[] {
  const failures: string[] = [];
  for (const k of SAMPLED) {
    const p = frameAt(run.played, k, 'played');
    const s = frameAt(run.seeked, k, 'seeked');
    failures.push(...ringFailures(finalOf(run.out, p, 'played'), k, 'played'), ...ringFailures(finalOf(run.out, s, 'seeked'), k, 'seeked'));
    if (p.hash === null || p.hash !== s.hash) failures.push(`step ${k}: the seeked frame's pixel hash ${s.hash} isn't the played one's ${p.hash}`);
  }
  return failures;
}

describe(`${AC[1]} rings from a 24-element ripple array`, () => {
  it(`${AC[1]} 24 ripples from a vec3 centres array read as vec4 and an f64 start-time array read as f32 match the closed form within 1 px at 20 sampled times, seeked as played to one pixel hash`, () => {
    for (let i = 0; i < RIPPLES; i++) for (const k of SAMPLED) {
      const { centre } = rippleAt(i, k);
      const r = radiusAt(i, k);
      expect(r + 1.5 + Math.max(Math.abs(centre[0] - CELL * (i % COLS) - CELL / 2), Math.abs(centre[1] - CELL * Math.floor(i / COLS) - CELL / 2)), `the fixture: ripple ${i}'s ring at step ${k} stays inside its cell`).toBeLessThan(CELL / 2);
    }
    const run = rippleRun();
    expect(run.seeked.map((f) => f.frame), 'the seeked session draws steps 95, 90, … 0').toEqual([...SAMPLED].reverse());
    none(judge(run), 'the 24 rings at the 20 sampled steps, played and seeked');
  }, TIMEOUT);

  it(`${AC[1]} the planted array_keeps_previous_step draws earlier rings after a seek and fails, naming the input`, () => {
    failsNaming(judge(rippleRun('array_keeps_previous_step')), [/seeked/, /centres\[\d+\]/], 'array_keeps_previous_step');
  }, TIMEOUT);
});
