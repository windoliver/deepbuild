import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, asset, blocked, emitterBlocks, mediaMixCall, mixOf, prebuildShow, runShow, secs, useTemp, voiceBlocks } from './helpers.ts';
import { FLYBY_SECONDS, KART, caveDoc, engineTone, flybyDoc } from './fixtures.ts';

prebuildShow();
const temp = useTemp();

function appReadings(): { pitches: number[]; sends: Record<string, number>[][] } {
  const evidence = temp();
  const sha = asset(evidence, engineTone(FLYBY_SECONDS));
  const fly = [{ from: 0, to: secs(FLYBY_SECONDS) }];
  const cave = [{ from: 0, to: secs(1) }];
  const [flyby, zones] = runShow(evidence, [mediaMixCall(flybyDoc(sha, 60), fly), mediaMixCall(caveDoc(sha), cave)], 'the app\'s fly-by and cave readings');
  return {
    pitches: emitterBlocks(mixOf(flyby!, fly, 'the app\'s fly-by'), KART, 'the app\'s fly-by').map((r) => r.pitch),
    sends: voiceBlocks(mixOf(zones!, cave, 'the app\'s cave'), 'the app\'s cave').map((v) => v.blocks.map((r) => r.sends)),
  };
}

describe(`${AC[5]} the web player's analysis bake equals the app's for the same document and track`, () => {
  it(`${AC[5]} the web player in headless Chrome gives the app's pitch ratios and sends, BLOCKED until the #172 core slice lands`, () => {
    const app = appReadings();
    expect(app.pitches.some((p) => p !== 1), 'the app\'s fly-by reads pitch ratios other than 1, so a player that reads none differs').toBe(true);
    blocked('the #172 core slice (Web player core) has not landed, and neither the issue nor the design names the web player probe() key that answers the analysis bake\'s block readings (pitch and sends); the web player\'s readings are unread');
  }, TIMEOUT);
});
