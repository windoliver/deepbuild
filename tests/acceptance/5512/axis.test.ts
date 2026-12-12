import { describe, expect, it } from 'vitest';
import {
  AC, LEVEL, NEXT, SLOW, failsNaming, fmtPx, none, packProblems, readingOf, record, showFrames, useDir, useShow, writes,
  type Fit, type Frame, type Planted, type V2, type V3,
} from './helpers.ts';

const bin = useShow();
const scratch = useDir();

const EYE: V3 = [0.4, -12, 1];
const ON_AXIS: V3 = [0.4, 0, 1];
const LANDSCAPE: V2 = [1920, 1080];
const PORTRAIT: V2 = [1080, 1920];

interface AxisCase { id: string; size: V2; fit: Fit; shift: V2; want: V2 }

const axisFrame = (c: AxisCase): Frame => ({
  id: c.id, size: c.size, shift: c.shift, landmarks: { axis: ON_AXIS },
  words: { lens: 35, sensor_width: 36, sensor_height: 24, sensor_fit: c.fit, location: EYE, rotation_euler: LEVEL },
});

const HORIZONTAL_LANDSCAPE: AxisCase[] = [
  { id: 'landscape_horizontal_up', size: LANDSCAPE, fit: 'HORIZONTAL', shift: [0, 0.1], want: [960, 732] },
  { id: 'landscape_horizontal_down', size: LANDSCAPE, fit: 'HORIZONTAL', shift: [0, -0.1], want: [960, 348] },
];
const VERTICAL_PORTRAIT_AND_AUTO: AxisCase[] = [
  { id: 'portrait_vertical_right', size: PORTRAIT, fit: 'VERTICAL', shift: [0.1, 0], want: [348, 960] },
  { id: 'portrait_vertical_left', size: PORTRAIT, fit: 'VERTICAL', shift: [-0.1, 0], want: [732, 960] },
  { id: 'portrait_auto_right', size: PORTRAIT, fit: 'AUTO', shift: [0.1, 0], want: [348, 960] },
  { id: 'portrait_auto_left', size: PORTRAIT, fit: 'AUTO', shift: [-0.1, 0], want: [732, 960] },
  { id: 'landscape_auto_up', size: LANDSCAPE, fit: 'AUTO', shift: [0, 0.1], want: [960, 732] },
  { id: 'landscape_auto_down', size: LANDSCAPE, fit: 'AUTO', shift: [0, -0.1], want: [960, 348] },
];

function axisRun(cases: readonly AxisCase[], planted?: Planted): { failures: string[]; at: Map<string, V2> } {
  none(packProblems([NEXT]), 'the next version of the lens recipe is installed from its folder');
  const shown = showFrames(bin(), scratch(), cases.map((c) => [axisFrame(c), NEXT] as const), planted);
  const failures: string[] = [];
  const at = new Map<string, V2>();
  shown.forEach((s, i) => {
    const c = cases[i]!;
    const { reading, problem } = readingOf(s);
    if (problem) { failures.push(problem); return; }
    const got = reading!.at.get('axis')!;
    at.set(c.id, got);
    record(`${planted ?? 'shipped'} ${c.id}`, { recipe: reading!.pack, frame: c.size, camera: { ...s.frame.words, aspect: c.size[0] / c.size[1], shift_x: c.shift[0], shift_y: c.shift[1] }, on_axis: got, expected: c.want });
    if (Math.abs(got[0] - c.want[0]) > 0.5 || Math.abs(got[1] - c.want[1]) > 0.5) {
      failures.push(`${c.id}: ${writes(c.shift)} on a ${c.size[0]} × ${c.size[1]} frame, ${c.fit} fit: the point on the optical axis lands at ${fmtPx(got)}, not ${fmtPx(c.want)}`);
    }
  });
  return { failures, at };
}

describe(`${AC[2]}: horizontal fit on a 1920 × 1080 frame moves the point on the optical axis by the shift times the fitted width`, () => {
  it('a vertical shift of +0.1 and −0.1 puts the point on the optical axis at (960, 732) and (960, 348) px within 0.5 px', () => {
    const { failures } = axisRun(HORIZONTAL_LANDSCAPE);
    none(failures, 'the point on the optical axis under a vertical shift, horizontal fit');
  }, SLOW);

  it('a conversion that scales the vertical shift by the image height moves the landscape point 108 px, not 192 px, and fails', () => {
    const { failures, at } = axisRun(HORIZONTAL_LANDSCAPE, 'optics_shift_y_by_height');
    failsNaming(failures, ['landscape_horizontal_up', 'landscape_horizontal_down'], 'optics_shift_y_by_height');
    const up = at.get('landscape_horizontal_up');
    expect(up, 'the planted conversion still draws the landscape frame').toBeDefined();
    expect(Math.abs(up![1] - 540 - 108), `the planted landscape point lands at ${fmtPx(up!)}, 108 px below the centre`).toBeLessThanOrEqual(0.5);
  }, SLOW);

  it('a conversion that reverses the shift sign fails both signed cases', () => {
    const { failures } = axisRun(HORIZONTAL_LANDSCAPE, 'optics_shift_sign_reversed');
    failsNaming(failures, ['landscape_horizontal_up', 'landscape_horizontal_down'], 'optics_shift_sign_reversed');
  }, SLOW);
});

describe(`${AC[3]}: vertical fit on a 1080 × 1920 frame moves the point by the shift times the fitted height, and AUTO fits the wider side`, () => {
  it('a horizontal shift of +0.1 and −0.1 puts the point at (348, 960) and (732, 960) px under vertical fit and AUTO, and AUTO on 1920 × 1080 matches horizontal fit', () => {
    const { failures } = axisRun(VERTICAL_PORTRAIT_AND_AUTO);
    none(failures, 'the point on the optical axis under a horizontal shift, vertical fit and AUTO');
  }, SLOW);

  it('a conversion that reverses the shift sign fails every signed case', () => {
    const { failures } = axisRun(VERTICAL_PORTRAIT_AND_AUTO, 'optics_shift_sign_reversed');
    failsNaming(failures, VERTICAL_PORTRAIT_AND_AUTO.map((c) => c.id), 'optics_shift_sign_reversed');
  }, SLOW);
});
