import { describe, it } from 'vitest';
import { ANY_MATCH, FAR_OFF, HD, MAPPING, NEAR, drawing, finalFields, focusPair, type Through } from './fixtures.ts';
import { AC, failsNaming, focusCheck, linearPlane, none, requireMetal, runGpu, runWithRays, shown, useBin, useDir, type Focus, type JsonObject } from './helpers.ts';
import { blurAdded, edgeBlur, glowsIn } from './lens.ts';

const gpu = useBin('deep-gpu');
const show = useBin('deep-show');
const dir = useDir();
const BALLS = [NEAR, FAR_OFF] as const;
const FOCUS_COC_MAX = 1.5;
const FINAL = finalFields(256, ANY_MATCH);
function blurred(through: Through, frame: JsonObject, run: typeof runGpu, planted?: 'lens_dof_along_axis'): string[] {
  requireMetal();
  const out = dir();
  const [soft, sharp] = run(gpu(), out, [drawing(out, focusPair(through), frame), drawing(out, focusPair(through, false), frame)], planted).map((reply, k) => {
    const plane = linearPlane(out, reply, HD, ['the focused pair', 'the pair with no depth of field'][k]!);
    const away = (g: { centre: [number, number] }): number => Math.hypot(g.centre[0] - HD[0] / 2, g.centre[1] - HD[1] / 2);
    const [first, second] = glowsIn(plane).sort((a, b) => b.pixels - a.pixels).slice(0, 2).sort((a, b) => away(a) - away(b));
    if (!first || !second) throw Error('the frame shows fewer than two balls');
    return { [NEAR]: edgeBlur(plane, first), [FAR_OFF]: edgeBlur(plane, second) };
  });
  return BALLS.flatMap((id) => {
    const blur = blurAdded(soft![id], sharp![id]);
    return blur <= FOCUS_COC_MAX ? [] : [`${id} blurs over ${blur.toFixed(1)} px, past focus_coc_max ${FOCUS_COC_MAX}`];
  });
}
function measuredBlurred({ failed, readings, row }: Focus): string[] {
  return BALLS.flatMap((id) => {
    const of = readings.filter((r) => r.item === id);
    return of.length > 0 && of.every((r) => r.value <= FOCUS_COC_MAX) && !failed.includes(id) ? [] : [`camera.framing reads ${id}'s blur as ${shown(of.map((r) => r.value))}, past focus_coc_max ${FOCUS_COC_MAX}: ${shown(row, 900)}`];
  });
}

describe(`${AC[4]} two balls 0.5 m from the camera, focused at 0.5 m`, () => {
  it(`${AC[4]} in real time both balls hold focus_coc_max at 1.5 px`, () => {
    none(blurred({ mapping: MAPPING }, {}, runGpu), 'the real-time pair');
  });

  it(`${AC[4]} in the final both balls hold focus_coc_max at 1.5 px`, () => {
    none(blurred({ mapping: MAPPING }, FINAL, runWithRays), 'the pair in a final');
  });

  it(`${AC[4]} camera.framing reads both balls within focus_coc_max through the mapped lens, and through the flat view, whose focus is a plane, fails the ball 50° off, naming it`, () => {
    none(measuredBlurred(focusCheck(show(), dir(), focusPair({ mapping: MAPPING }), BALLS)), 'the check through the mapped lens');
    const flat = focusCheck(show(), dir(), focusPair({}), BALLS);
    none(flat.failed.includes(FAR_OFF) && !flat.failed.includes(NEAR) ? [] : [`through the flat view focus_coc_max fails ${shown(flat.failed)}, not ${FAR_OFF} alone: ${shown(flat.row, 900)}`], 'the check through the flat view');
  });

  it(`${AC[4]} a planted depth of field that measures depth along the axis, in real time and in a final, and the flat view, read the second ball at 0.32 m, blur it and fail, naming the item`, () => {
    failsNaming(blurred({}, {}, runGpu), FAR_OFF, 'the flat view');
    failsNaming(blurred({ mapping: MAPPING }, {}, runGpu, 'lens_dof_along_axis'), FAR_OFF, 'depth along the axis in real time');
    failsNaming(blurred({ mapping: MAPPING }, FINAL, runWithRays, 'lens_dof_along_axis'), FAR_OFF, 'depth along the axis in a final');
  });
});
