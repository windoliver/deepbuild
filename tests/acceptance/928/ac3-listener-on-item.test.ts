import { describe, expect, it } from 'vitest';
import { AC, RATE, SILENCE, TIMEOUT, asset, blockName, emitterBlocks, failsNaming, fmt, mediaMixCall, mixOf, none, once, pcmOf, peak, prebuildShow, runShow, secs, tone, useTemp, type ShowPlanted } from './helpers.ts';
import { CHIME, HERO_SECONDS, listenerDoc } from './fixtures.ts';

prebuildShow();
const temp = useTemp();

const STAYS_CAMERA = 'listener_stays_camera';
const CAMERA_GAIN = 1 / Math.sqrt(2 ** 2 + 6 ** 2);

function listenerFailures(planted?: ShowPlanted): string[] {
  const what = (l: string): string => `media_mix of the chime 2 m to the hero's left, heard from the ${l}${planted ? ` (planted ${planted})` : ''}`;
  const evidence = temp();
  const sha = asset(evidence, tone(440, HERO_SECONDS * RATE, 0.25));
  const whole = [{ from: 0, to: secs(HERO_SECONDS), write: true }];
  const replies = runShow(evidence, (['hero', 'camera'] as const).map((l) => mediaMixCall(listenerDoc(sha, l), whole)), 'the chime heard from the hero and from the camera', planted);
  const [hero, camera] = (['hero', 'camera'] as const).map((l, i) => mixOf(replies[i]!, whole, what(l)));
  const failures: string[] = [];
  for (const row of emitterBlocks(hero!, CHIME, what('hero'))) {
    if (!(Math.abs(row.gain - 0.5) < 0.0005)) failures.push(`${what('hero')}: emitter ${CHIME} plays at a distance gain of ${fmt(row.gain)} at ${blockName(row)}, not 0.5`);
    if (!(row.pan <= -0.999)) failures.push(`${what('hero')}: emitter ${CHIME} is panned ${fmt(row.pan)} at ${blockName(row)}, not fully left (−1)`);
    if (failures.length > 20) break;
  }
  const pcm = pcmOf(evidence, hero!.segments[0]!, what('hero'));
  const right = peak(pcm, 1, pcm.first, pcm.first + pcm.frames);
  if (!(right <= SILENCE)) failures.push(`${what('hero')}: emitter ${CHIME} is heard on the right channel at a peak of ${right}, so it is not panned fully left`);
  for (const row of emitterBlocks(camera!, CHIME, what('camera'))) {
    if (!(Math.abs(row.gain - 0.158) < 0.0005)) { failures.push(`${what('camera')}: emitter ${CHIME} plays at a distance gain of ${fmt(row.gain)} at ${blockName(row)}, not 0.158`); break; }
  }
  return failures;
}

const own = once(() => listenerFailures());

describe(`${AC[3]} a listener on an item hears from the item, the camera 6 m behind it`, () => {
  it(`${AC[3]} with listener on the hero the chime 2 m to its left plays at a distance gain of 0.5 panned fully left; with listener camera at 0.158`, () => {
    expect(Number(CAMERA_GAIN.toFixed(3)), 'inverse, ref 1 m, rolloff 1, at √40 m from the camera').toBe(0.158);
    none(own(), 'the chime heard from the hero, and from the camera');
  }, TIMEOUT);

  it(`${AC[3]} a planted build that keeps the camera as listener (${STAYS_CAMERA}) fails, naming the emitter`, () => {
    none(own(), 'the real listener passes');
    failsNaming(listenerFailures(STAYS_CAMERA), /emitter chime plays at a distance gain of [\d.]+ at block \d+/, `the scenario's planted ${STAYS_CAMERA}`);
  }, TIMEOUT);
});
