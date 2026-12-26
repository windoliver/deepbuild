import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, fmt, none, useDir, useGpu, type JsonObject, type Picture } from '../2773/helpers.ts';
import { FURNACE_SKY } from '../428/helpers.ts';
import { AC, PUBLISHED, WHITE, ballScene, drawBothWays, meanOver, pixelsInside, whiteFlakes, type Pixel, type Planted } from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const ACROSS = 256;
const RINGS = 8;
const MATERIALS: Record<string, JsonObject> = { plastic: WHITE, metal: { ...WHITE, metallic: 1 }, glass: { ...WHITE, roughness: 0, transmission: 1 } };
const LOBES: Record<string, JsonObject> = { 'flakes at 0.5': whiteFlakes(0.5), 'flakes at 1': whiteFlakes(1), 'retroreflection 1': { retroreflection: 1 } };
const PARTS = Object.entries(MATERIALS).flatMap(([material, base]) =>
  Object.entries(LOBES).map(([lobe, fields]) => ({ material, scene: ballScene(`${material} with ${lobe}`, { ...base, ...fields }, { sky: FURNACE_SKY }, ACROSS, 256) })));

function ringsOf(pixels: readonly Pixel[]): Pixel[][] {
  const fromCentre = ([x, y]: Pixel): number => Math.hypot(x + 0.5 - ACROSS / 2, y + 0.5 - ACROSS / 2);
  const outward = [...pixels].sort((a, b) => fromCentre(a) - fromCentre(b));
  return Array.from({ length: RINGS }, (_, k) => outward.slice(Math.floor((k * outward.length) / RINGS), Math.floor(((k + 1) * outward.length) / RINGS)));
}

interface Judged { above: string[]; metalUnder: string[] }
function judge(planted?: Planted): Judged {
  const read = drawBothWays(bin(), dir(), PARTS.map(({ scene }) => scene), planted).flatMap(({ realtime, final, ids }, k) => {
    const { material, scene } = PARTS[k]!;
    const pixels = pixelsInside(ids, scene.size, 'ball');
    const reading = (picture: Picture, how: string) => ({ material, what: `${scene.name}, ${how}`, whole: meanOver(picture, pixels), rings: ringsOf(pixels).map((ring) => meanOver(picture, ring)) });
    return [reading(realtime, 'real time'), reading(final, 'final')];
  });
  return {
    above: read.flatMap(({ what, rings }) => rings.flatMap((sent, k) => (sent <= 1.01 ? [] : [`${what}, ring ${k + 1} of ${RINGS} from the centre: sends back ${fmt(sent)} of what it gets`]))),
    metalUnder: read.flatMap(({ material, what, whole }) => (material !== 'metal' || whole >= 0.99 ? [] : [`${what}: sends back ${fmt(whole)} of what it gets`])),
  };
}

describe('flakes and retroreflection in a white furnace', () => {
  it(`${AC[4]} white plastic, metal and clear glass, each with white flakes at 0.5 and at 1 and with retroreflection 1, send back at most 1.01 of what they get in a real-time frame and in a final, and the metal at least 0.99`, () => {
    const { above, metalUnder } = judge();
    none(above, 'balls that send back more than 1.01 of what they get');
    none(metalUnder, 'metal balls that send back less than 0.99 of what they get');
  }, TIMEOUT);

  it(`${AC[4]} planted ${PUBLISHED} fails, naming the glass`, () => {
    failsNaming(judge(PUBLISHED).above, 'glass with flakes', `planted ${PUBLISHED}`);
  }, TIMEOUT);
});
