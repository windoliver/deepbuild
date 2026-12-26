import { expect, it } from 'vitest';
import { ciede2000, labOfLinear, luminance } from './color.ts';
import { FPS, REACHED, cornerDoc, type Gather } from './corner.ts';
import { AC, TIMEOUT, failsNaming, fmt, framesLitByRays, gatherMs, lastAt, drawnFrames, linearOf, look, none, runWithRays, useDir, useGpu, writeJson, type JsonObject, type Linear, type Size } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: Size = [640, 400];
const LAMP_FRAMES = [10, REACHED];
const LEAST_INDIRECT_SHARE = 0.1;
const LEAST_LUMINANCE = 0.002;
const MOST_EV = 0.25;
const MOST_DELTA_E = 3;
const LEAST_SHARE_WITHIN = 0.95;

function drawn(out: string, gather: Gather, fields: JsonObject): JsonObject {
  return {
    call: 'view3d', class: 'export', doc: writeJson(out, gather, cornerDoc(SIZE, 'passing', gather)), look: look({ live: 1, export: 64, history: true }),
    size: SIZE, fps: FPS, targets: ['linear'], receipt: true, timings: true, ...fields,
  };
}
const alone = (n: number): JsonObject => ({ from: n, frames: 1, capture: [n] });

function indirectlyLit(reference: Linear, direct: Linear): number[] {
  return Array.from({ length: SIZE[0] * SIZE[1] }, (_, i) => i).filter((i) => {
    const all = reference(i); const lamp = direct(i);
    return luminance(all) >= LEAST_LUMINANCE && all.some((light, channel) => light - lamp[channel]! >= LEAST_INDIRECT_SHARE * light);
  });
}

function mismatches(frame: Linear, reference: Linear, pixels: readonly number[], what: string): string[] {
  const mean = (image: Linear): number => pixels.reduce((sum, i) => sum + luminance(image(i)), 0) / pixels.length;
  const ev = Math.log2(mean(frame) / mean(reference));
  const within = pixels.filter((i) => ciede2000(labOfLinear(frame(i)), labOfLinear(reference(i))) < MOST_DELTA_E).length / pixels.length;
  console.log(`${AC[1]}: ${what}: ${fmt(ev)} EV, ΔE2000 under ${MOST_DELTA_E} on ${fmt(100 * within)}% of ${pixels.length} indirectly lit pixels`);
  return [
    ...(Math.abs(ev) <= MOST_EV ? [] : [`${what}: mean luminance is ${fmt(ev)} EV from the path-traced final`]),
    ...(within >= LEAST_SHARE_WITHIN ? [] : [`${what}: ΔE2000 is under ${MOST_DELTA_E} on ${fmt(100 * within)}% of the indirectly lit pixels, ${100 * LEAST_SHARE_WITHIN}% wanted`]),
  ];
}

it(`${AC[1]} beside a red wall, as a lamp passes, the canonical screen-probe frame is within 0.25 EV of a path-traced final and under ΔE2000 3 on 95% of the indirectly lit pixels, where the frame without bounce light is not`, () => {
  const out = dir();
  const [screen, ...others] = runWithRays(gpu(), out, [
    drawn(out, 'screen_probes', { from: 0, frames: REACHED + 1, capture: LAMP_FRAMES }),
    ...LAMP_FRAMES.map((n) => drawn(out, 'direct_light_only', alone(n))),
    ...LAMP_FRAMES.map((n) => drawn(out, 'traced_reference', { ...alone(n), export: { frames: 'path_traced', path: { samples: 1024 }, match: { iou: 0, exposure: 100 } } })),
  ]);
  const frames = framesLitByRays(screen!, 'the screen-probe export');
  const problems: string[] = [];
  LAMP_FRAMES.forEach((n, k) => {
    const what = `the lamp at ${n / FPS} s`;
    const gathered = lastAt(frames, n, 'the screen-probe export');
    gatherMs(gathered, `the screen-probe export's frame ${n}`);
    const direct = linearOf(out, lastAt(framesLitByRays(others[k]!, 'the direct light'), n, 'the direct light'), SIZE, 'the direct light');
    const reference = linearOf(out, lastAt(drawnFrames(others[LAMP_FRAMES.length + k]!, 'the path-traced final'), n, 'the path-traced final'), SIZE, 'the path-traced final');
    const pixels = indirectlyLit(reference, direct);
    expect(pixels.length, `${what}: at least a tenth of the picture is lit indirectly`).toBeGreaterThan(SIZE[0] * SIZE[1] / 10);
    problems.push(...mismatches(linearOf(out, gathered, SIZE, 'the screen-probe export'), reference, pixels, `${what}, screen probes`));
    failsNaming(mismatches(direct, reference, pixels, `${what}, no bounce light`), `${what}, no bounce light: ΔE2000`, 'the frame without bounce light');
  });
  none(problems, 'the screen-probe frames against the path-traced final');
}, TIMEOUT);
