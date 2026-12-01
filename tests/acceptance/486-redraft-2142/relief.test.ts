import { describe, expect, test } from 'vitest';
import { AC, TIMEOUT, drawEach, failsNaming, mentions, none, replyTo, requireMetal, shown, underTheGpuLease, useDir, useGpu } from './helpers.ts';
import {
  BUMP, FRAME_OP, LOOPED_CALL, PARTS, RELIEF, TILT, frameSignOperator, interiorSamples, leaning, loopedOperator, median, reliefDoc,
  reliefDrawings, reliefFailures, shadedNormals,
} from './relief.ts';

describe('core.bump@1 relief on a plate and its mirrored twin', () => {
  const gpu = useGpu();
  const dir = useDir();

  test(`${AC[4]} the plate's tangent frame has handedness +1 and its twin's, mirrored so uv0.u runs the other way, −1`, async () => {
    requireMetal();
    const [frame] = await underTheGpuLease(() => drawEach(gpu(), dir(), [{ name: 'frame-sign', doc: reliefDoc('frame-sign', FRAME_OP, frameSignOperator()), size: RELIEF.size }]));
    const want: Record<string, number> = { plate: 1, twin: -1 };
    const failures: string[] = [];
    for (const part of PARTS) {
      const pixels = interiorSamples(frame!, part);
      expect(pixels.length, `${part}: ${RELIEF.samples} interior pixels show it`).toBe(RELIEF.samples);
      const read = pixels.map(([x, y]) => ({ x, y, w: 2 * frame!.linear.at(x, y)[0] - 1 }));
      const wrong = read.filter((r) => !(Math.abs(r.w - want[part]!) <= 0.02));
      if (wrong.length) failures.push(`${part}: ${wrong.length} of ${read.length} interior pixels read handedness ${wrong[0]!.w.toFixed(3)} (pixel ${wrong[0]!.x}, ${wrong[0]!.y}), not ${want[part]}`);
    }
    none(failures, 'the tangent step reads each part\'s handedness as the glTF TANGENT sign gives it');
  }, TIMEOUT);

  test(`${AC[4]} a height of 0.2 × uv0.v at strength 1 shades the plate and its twin with a normal tilted 11.31° toward −v, within 0.5° at 100 interior pixels each`, async () => {
    requireMetal();
    const frames = await underTheGpuLease(() => drawEach(gpu(), dir(), reliefDrawings()));
    expect(TILT).toBeCloseTo(11.31, 2);
    none(reliefFailures(frames), 'core.bump@1\'s relief, read from the plate\'s Lambert shading under three suns');
  }, TIMEOUT);

  test(`${AC[4]} the planted bump that ignores handedness tilts the twin's normal toward +v, 22.6° from the analytic one, and fails naming the twin`, async () => {
    requireMetal();
    const frames = await underTheGpuLease(() => drawEach(gpu(), dir(), reliefDrawings(), 'bump_ignores_handedness'));
    const failures = reliefFailures(frames);
    failsNaming(failures, ['twin'], 'the planted bump_ignores_handedness');
    expect(failures.filter((f) => f.startsWith('plate:')), 'the plate, whose handedness is +1, keeps its relief under the plant').toEqual([]);
    const twin = shadedNormals(frames, 'twin');
    const off = median(twin.map((m) => m.off));
    expect(Math.abs(off - 2 * TILT), `the twin's median normal is 2 × ${TILT.toFixed(2)}° from the analytic one, read ${off.toFixed(2)}°`).toBeLessThanOrEqual(0.5);
    expect(twin.filter((m) => leaning(m.normal) !== '+v').length, 'every sampled twin normal leans toward +v').toBe(0);
  }, TIMEOUT);

  test(`${AC[4]} a call to core.bump@1 inside a repeat that has a stop_if is refused with operator_kind_rule, naming the call; the same repeat without one is not`, async () => {
    requireMetal();
    const [refused, counted] = await underTheGpuLease(() => [
      replyTo(gpu(), dir(), { name: 'looped-stop-if', doc: reliefDoc('looped-stop-if', 'looped', loopedOperator(true)), size: RELIEF.size }),
      replyTo(gpu(), dir(), { name: 'looped-counted', doc: reliefDoc('looped-counted', 'looped', loopedOperator(false)), size: RELIEF.size }),
    ]);
    expect(refused!['code'], `the looped call is refused: ${shown(refused)}`).toBeDefined();
    expect(mentions(refused, 'operator_kind_rule'), `the refusal is operator_kind_rule: ${shown(refused)}`).toBe(true);
    expect(mentions(refused, BUMP) || mentions(refused, LOOPED_CALL), `the refusal names the call, ${BUMP} as step ${LOOPED_CALL}: ${shown(refused)}`).toBe(true);
    expect(mentions(counted, 'operator_kind_rule'), `core.bump@1 in a repeat with a count and no stop_if is not refused by the rule: ${shown(counted)}`).toBe(false);
  }, TIMEOUT);
});
