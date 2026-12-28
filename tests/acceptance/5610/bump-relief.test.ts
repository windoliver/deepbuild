import { describe, expect, it } from 'vitest';
import { drawEach, underTheGpuLease, type Drawing } from '../486-redraft-2142/helpers.ts';
import { FRAME_OP, PARTS, RELIEF, RELIEF_OP, TILT, frameSignOperator, interiorSamples, median, reliefDoc, reliefFailures, reliefOperator } from '../486-redraft-2142/relief.ts';
import { TIMEOUT, cheap, issuesOf, liveRow, none, reliefPayload, requireMetal, shown, useDir, useGpu } from './helpers.ts';

const ID = '#5610.391cdbdc';
const gpu = useGpu();
const dir = useDir();

const drawings = (): Drawing[] => [
  { name: 'frame-sign', doc: reliefDoc('frame-sign', FRAME_OP, cheap(frameSignOperator())), size: RELIEF.size },
  ...RELIEF.suns.map((rot, i) => ({ name: `relief-sun-${i}`, doc: reliefDoc(`relief-sun-${i}`, RELIEF_OP, cheap(reliefOperator()), rot), size: RELIEF.size })),
];

describe(`${ID} a material that calls core.bump@1 passes check and shades its relief`, () => {
  it(`${ID} a material that calls core.bump@1 on a height of 0.2 × uv0.v at strength 1 passes check, on the noop lane`, () => {
    const row = liveRow(gpu(), dir(), 'relief', reliefPayload());
    const value = issuesOf(row).filter((i) => i['code'] === 'operator.value');
    expect(value, `the check raises no operator.value on the call's body: ${shown(value)}`).toEqual([]);
    expect(row['state'], `the document whose material calls core.bump@1 passes check and goes live: ${shown(row)}`).toBe('live');
  }, TIMEOUT);

  it(`${ID} it shades with a normal tilted 11.31° toward −v within 0.5° at 100 pixels, on the plate and on its twin of the other handedness`, async () => {
    requireMetal();
    const frames = await underTheGpuLease(() => drawEach(gpu(), dir(), drawings()));
    const [sign, ...relief] = frames;
    const hands: Record<string, number> = {};
    for (const part of PARTS) {
      const px = interiorSamples(sign!, part);
      expect(px.length, `${part}: ${RELIEF.samples} interior pixels show it in the handedness frame`).toBe(RELIEF.samples);
      hands[part] = median(px.map(([x, y]) => 2 * sign!.linear.at(x, y)[0] - 1));
    }
    const [a, b] = PARTS.map((p) => hands[p]!);
    expect(Math.abs(Math.abs(a!) - 1) <= 0.02 && Math.abs(Math.abs(b!) - 1) <= 0.02 && a! * b! < 0, `the plate and its twin have tangent frames of opposite handedness, each ±1: ${PARTS.map((p) => `${p} ${hands[p]!.toFixed(3)}`).join(', ')}`).toBe(true);
    expect(TILT).toBeCloseTo(11.31, 2);
    none(reliefFailures(relief), `core.bump@1's relief on ${PARTS.join(' and ')}, its normal read from Lambert shading under three suns, against one tilted ${TILT.toFixed(2)}° toward −v`);
  }, TIMEOUT);
});
