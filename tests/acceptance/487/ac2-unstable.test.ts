import { describe, it } from 'vitest';
import {
  AC, PAN_FUNCTION, PULSE_FUNCTION, TIMEOUT, WALL, luminance, mentions, none, normalizedOf, only, refusalOf, requireMetal, runGpu, shown, sun, useDir, useGpu,
  view3dCall, wallDoc, wallSpot, writeJson,
} from './helpers.ts';

const ID = AC[2];
const bin = useGpu();
const dir = useDir();
const SPOT = 'gobo_spot';
const SUN = 'sun_key';

describe(`${ID} a light function's mean holds still over time, and never on a sun`, () => {
  it(`${ID} a filter of 0.5 + 0.5 × sin(2π t) is refused at check with light_function.unstable naming the light and a spread of 100%, a pattern that sweeps the cone at a constant mean passes, and a function on a sun is refused naming the light`, () => {
    requireMetal();
    const out = dir();
    const [pulse, pan, onSun] = runGpu(bin(), out, [
      view3dCall({ doc: writeJson(out, 'pulse', wallDoc('wall-pulse', wallSpot({ function: 'pulse', normalize: 'flux' }), { pulse: PULSE_FUNCTION })), size: WALL.size, targets: ['linear'], light_functions: true }),
      view3dCall({ doc: writeJson(out, 'pan', wallDoc('wall-pan', wallSpot({ function: 'pan', normalize: 'flux' }), { pan: PAN_FUNCTION })), size: WALL.size, targets: ['linear'], light_functions: true }),
      view3dCall({ doc: writeJson(out, 'sun', wallDoc('wall-sun', sun(10_000, [-30, 0, 0], { function: 'pan', normalize: 'flux' }), { pan: PAN_FUNCTION }, SUN)), size: WALL.size, targets: ['linear'], light_functions: true }),
    ]);
    const failures: string[] = [];

    const refused = refusalOf(pulse!, 'the pulsing spot');
    if (refused['code'] !== 'light_function.unstable') failures.push(`the pulsing spot is refused with ${String(refused['code'])}, not light_function.unstable: ${shown(refused)}`);
    if (refused['light'] !== SPOT) failures.push(`the pulsing spot's refusal names the light ${shown(refused['light'])}, not ${SPOT}`);
    const spread = refused['spread'];
    if (!(typeof spread === 'number' && Math.abs(spread - 1) <= 0.01)) failures.push(`the pulsing spot's refusal gives the spread ${shown(spread)}, not 1 (100%) within 0.01`);

    if (typeof pan!['code'] === 'string') failures.push(`the sweeping pattern is refused: ${shown(pan)}`);
    else {
      const frame = only(pan!, 'the sweeping pattern');
      if (mentions(frame['notices'], 'light_function.unstable')) failures.push(`the sweeping pattern raises light_function.unstable: ${shown(frame['notices'])}`);
      const row = normalizedOf(frame, SPOT, 'the sweeping pattern');
      const means = row.samples.map((s) => luminance(s.mean));
      const hi = Math.max(...means); const lo = Math.min(...means);
      if (!(hi > 0 && (hi - lo) / hi <= 0.01)) failures.push(`the sweeping pattern's mean luminance ranges ${lo.toFixed(4)} to ${hi.toFixed(4)} over its sampled times ${row.samples.map((s) => s.t).join(', ')}, more than 1%`);
    }

    const sunRefusal = refusalOf(onSun!, 'a function on a sun');
    if (!mentions(sunRefusal, SUN)) failures.push(`a function on a sun is refused without naming the light ${SUN}: ${shown(sunRefusal)}`);
    none(failures, 'the pulse refused, the sweep passing, the sun refused');
  }, TIMEOUT);
});
