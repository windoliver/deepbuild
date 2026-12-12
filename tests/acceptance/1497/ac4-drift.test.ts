import { describe, expect, it } from 'vitest';
import { TIMEOUT, VSYNC, draw, drift, ink, line, needsMac, page, scratch, useBin, type JsonObject } from './helpers.ts';

const AC4 = '#1497.a036f888 (AC4)';
const bin = useBin('deep-canvas-render');
const dir = scratch('ac4');
const FRAMES = Array.from({ length: 31 }, (_, k) => k + 6);
const DRIFT = page('drift-1497', [80, 60], [{ id: 'mover', text: 'EEEE', pos: [8.37, 20.2] }], drift('mover', [0, 20.2], [2, 32.2]));

function centroids(extra: JsonObject): number[] {
  needsMac();
  const lines = FRAMES.map((k) => line(dir, DRIFT, 1, { t: k * VSYNC, ...extra }));
  return draw(bin(), 'render', lines, 'the drifting label').map((f) => ink(f.image).cy);
}

const moves = (ys: number[]): number[] => ys.slice(1).map((y, k) => y - ys[k]!);

function driftProblems(ys: number[]): string[] {
  const out = moves(ys).flatMap((d, k) => (Math.abs(d) < 0.2 ? [] : [`frame ${FRAMES[k]} to ${FRAMES[k + 1]}: the ink centroid moves ${d.toFixed(3)} px, not under 0.2`]));
  const total = ys.at(-1)! - ys[0]!;
  if (!(Math.abs(total - 3) <= 0.25)) out.push(`frames ${FRAMES[0]} to ${FRAMES.at(-1)}: the ink centroid moves ${total.toFixed(3)} px in all, not the drift's 3 px`);
  return out;
}

describe(`${AC4} a label moving on a y channel keeps its vertical phases`, () => {
  it(`${AC4} a 13 u label drifting 0.1 u a frame on its y channel moves its ink centroid by under 0.2 px a frame in the live frame at scale 1, 3 px over 30 frames`, () => {
    expect(driftProblems(centroids({}))).toEqual([]);
  }, TIMEOUT);

  it(`${AC4} the planted always_snap, which rounds every text's baseline to a whole device pixel, fails, showing whole-pixel jumps`, () => {
    const ys = centroids({ planted: 'always_snap' });
    const shown = moves(ys).map((d) => d.toFixed(3)).join(' ');
    expect(driftProblems(ys).length, `the planted always-snap passes; moves ${shown}`).toBeGreaterThan(0);
    expect(moves(ys).some((d) => Math.abs(Math.abs(d) - 1) <= 0.05), `a frame jumps a whole pixel; moves ${shown}`).toBe(true);
  }, TIMEOUT);
});
