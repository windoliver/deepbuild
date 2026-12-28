import { describe, expect, it } from 'vitest';
import { AC, CARD, CARD_RADIUS, TIMEOUT, facePixels, replica, rgbOf, shadowFindings, shadowFixture, useBuild } from './helpers.ts';

const bin = useBuild('replica');
const A: [number, number] = [100, 60];
const B: [number, number] = [400, 280];

describe(`AC2 ${AC[2]} moving the pointer's lamp over a lit fixture, headless`, () => {
  it(`AC2 ${AC[2]} moving the pointer's lamp changes the card's shading and its shadow, each shadow its reference at that lamp, with no view rebuild`, () => {
    const fx = shadowFixture(true);
    const drawn = replica(bin(), fx, { pointer: [A, B] });
    expect(drawn.pngs.length, 'one frame per pointer position').toBe(2);
    expect(drawn.report['rebuilds'], `no view rebuilt its element tree after the first frame: ${JSON.stringify(drawn.report).slice(0, 400)}`).toBe(0);
    const scale = fx['scale'] as number;
    const atA = shadowFindings(drawn.pngs[0]!, fx, A);
    const atB = shadowFindings(drawn.pngs[1]!, fx, B);
    expect(atA.pixels.some(([x, y]) => Math.abs(atA.want(x, y)[0]! - atB.want(x, y)[0]!) >= 8), 'the two lamp positions cast shadows that differ by 8 code values somewhere').toBe(true);
    expect(atA.findings, `with the pointer at (${A.join(', ')}), ground pixels more than one code value off the shadow's reference`).toEqual([]);
    expect(atB.findings, `with the pointer at (${B.join(', ')}), ground pixels more than one code value off the shadow's reference`).toEqual([]);
    let most = 0;
    for (const [x, y] of facePixels(CARD, CARD_RADIUS, scale)) {
      const p = rgbOf(drawn.pngs[0]!, x, y); const q = rgbOf(drawn.pngs[1]!, x, y);
      most = Math.max(most, ...[0, 1, 2].map((c) => Math.abs(p[c]! - q[c]!)));
    }
    expect(most, "the card's face is shaded differently under the two lamp positions").toBeGreaterThanOrEqual(2);
  }, TIMEOUT);

  it(`AC2 ${AC[2]} a planted view that rebuilds on each pointer move (DEEP_CHROME_PLANT=rebuilds_on_move) is counted`, () => {
    const drawn = replica(bin(), shadowFixture(true), { pointer: [A, B], plant: 'rebuilds_on_move' });
    expect(drawn.report['rebuilds'] as number, 'the planted view rebuilds after the first frame').toBeGreaterThanOrEqual(1);
  }, TIMEOUT);
});
