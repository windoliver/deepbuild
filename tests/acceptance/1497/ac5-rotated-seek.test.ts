import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LOOK, TIMEOUT, VSYNC, accepted, arr, decodePng, draw, drift, ink, line, needsMac, page, pictureOf, run, scratch, useBin, type Image, type JsonObject,
} from './helpers.ts';

const AC5 = '#1497.86e4a489 (AC5)';
const bin = useBin('deep-canvas-render');
const dir = scratch('ac5');
const ROTATE_5: JsonObject = { animators: [{ units: 'line', range: { from: 0, to: 1 }, shape: 'square', mode: 'add', props: { rotate: 5 } }] };
const SHIFTS = [0, 0.25, 0.5, 0.75];
const rotated = (dy: number): JsonObject => page('rotated-1497', [90, 40], [{ id: 'label', text: 'EEEE', pos: [8.37, 12.2 + dy], params: ROTATE_5 }]);

function stepsOf(extra: JsonObject): number[] {
  needsMac();
  const ys = draw(bin(), 'raster', SHIFTS.map((dy) => line(dir, rotated(dy), 1, extra)), 'the rotated label').map((f) => ink(f.image).cy);
  return ys.slice(1).map((y, k) => y - ys[k]!);
}

const stepProblems = (steps: number[]): string[] => steps.flatMap((d, k) => (Math.abs(d - 0.25) <= 1 / 16 ? [] : [
  `the rotated label moved ${SHIFTS[k + 1]! - SHIFTS[k]!} u down from ${12.2 + SHIFTS[k]!} u moves its ink centroid ${d.toFixed(3)} px at scale 1, not 0.25 px within 1/16`,
]));

const SEEK = page('seek-1497', [120, 60], [
  { id: 'label', text: 'EEEE', pos: [8.37, 12.2], params: ROTATE_5 },
  { id: 'mover', text: 'EEEE', pos: [8.37, 34.2] },
], drift('mover', [0.1, 34.2], [0.4, 36.4]));
const TIMES = Array.from({ length: 37 }, (_, k) => k * VSYNC);

function differs(a: Image, b: Image): string | null {
  if (a.width !== b.width || a.height !== b.height) return `${a.width} × ${a.height} against ${b.width} × ${b.height}`;
  const i = a.rgba.findIndex((v, k) => v !== b.rgba[k]);
  if (i < 0) return null;
  const p = Math.floor(i / 4);
  return `pixel (${p % a.width}, ${Math.floor(p / a.width)}) channel ${i % 4} is ${a.rgba[i]} played and ${b.rgba[i]} seeked`;
}

describe(`${AC5} rotated text keeps its vertical phases, and the rule reads no frame history`, () => {
  it(`${AC5} a 13 u label rotated 5° by its animator is not snapped: moved down 0.25 u at a time, its ink centroid in the headless snapshot moves 0.25 px each time at scale 1`, () => {
    expect(stepProblems(stepsOf({}))).toEqual([]);
  }, TIMEOUT);

  it(`${AC5} the planted always_snap, which rounds every text's baseline to a whole device pixel, fails the rotated label, its centroid moving by whole pixels`, () => {
    const steps = stepsOf({ planted: 'always_snap' });
    expect(stepProblems(steps).length, `the planted always-snap passes; steps ${steps.map((d) => d.toFixed(3)).join(' ')}`).toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC5} every live frame of a document holding the rotated label and a label that drifts from 0.1 s to 0.4 s and stops, reached by seeking, equals the frame reached by playing to it, at scale 1`, () => {
    needsMac();
    const steps = TIMES.map((t, k) => ({ ...(k === 0 ? { doc: SEEK, view: { zoom: 1, theme: 'light' } } : {}), t, frames: 1, out: join(dir, `play-${k}.png`) }));
    const [played] = run(bin(), ['session'], [{ look: LOOK, steps }]);
    expect(arr(accepted(played!, 'session (playing)')['steps'], 'session steps').length).toBe(TIMES.length);
    const seeks = TIMES.map((t) => line(dir, SEEK, 1, { t }));
    const sought = run(bin(), ['render'], [...seeks].reverse()).reverse();
    const problems = TIMES.flatMap((t, k) => {
      const out = steps[k]!.out;
      expect(existsSync(out), `the session wrote played frame ${k} to ${out}`).toBe(true);
      const play = decodePng(readFileSync(out));
      const seek = pictureOf(seeks[k]!, sought[k]!, `seeked frame ${k}`);
      const d = differs(play, seek);
      return d ? [`frame ${k} (t = ${t / (VSYNC * 60)} s): ${d}`] : [];
    });
    expect(problems).toEqual([]);
  }, TIMEOUT);
});
