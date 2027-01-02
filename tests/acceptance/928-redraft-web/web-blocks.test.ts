import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Player } from './browser.ts';
import { DOC, MIDDLE, WHOLE, silentFixture, streetDoc, track } from './fixtures.ts';
import { AC5, TIMEOUT, appReadings, differences, mediaMixCall, playerReadings, presentCall, runShow, show, useShow, useTemp, webExportCall, type JsonObject, type Span } from './helpers.ts';

const bin = useShow();
const temp = useTemp();

describe(`${AC5} the web player's analysis bake equals the app's for the same document and track`, () => {
  it(`${AC5} for one piece and its recorded track, probe({blocks}) in headless Chrome gives the pitch ratio and the sends media_mix gives in the app, for every block of an emitter and of spawned voices`, async () => {
    const evidence = temp();
    const out = join(temp(), 'bundle');
    const piece = streetDoc(evidence);
    const recorded = track();
    const [whole, middle, presented, exported] = runShow(bin(), evidence, DOC, [
      mediaMixCall(piece, WHOLE, recorded), mediaMixCall(piece, MIDDLE, recorded), presentCall(DOC, piece), webExportCall(DOC, out, recorded),
    ], 'the piece mixed in the app, presented and exported to the web') as [JsonObject, JsonObject, JsonObject, JsonObject];

    const spans: [string, Span, ReturnType<typeof appReadings>][] = [
      ['the whole piece', WHOLE, appReadings(whole, 'the app over the whole piece')],
      ['blocks 600 to 900', MIDDLE, appReadings(middle, 'the app over blocks 600 to 900')],
    ];
    expect(silentFixture(spans[0]![2]), 'the app reads pitch ratios other than 1 and sends, so a player that reads none of them differs').toEqual([]);
    expect(spans[1]![2].size, 'the app reads the emitter and one voice over blocks 600 to 900').toBe(2);

    expect([presented['outcome'], exported['outcome']], `a piece with an emitter and placed voices exports to the web; it is presented with ${show(presented)} and exported with ${show(exported)}`).toEqual(['presented', 'exported']);

    const player = await Player.open(out, 'the exported piece in headless Chrome');
    try {
      for (const [what, span, app] of spans) {
        const probed = await player.probe({ blocks: { from: span.from, to: span.to } }, what);
        const failures = differences(app, playerReadings(probed, what), what);
        expect(failures.slice(0, 20), `${what}: the player's pitch ratios and sends against the app's, ${failures.length} differences`).toEqual([]);
      }
    } finally {
      await player.close();
    }
  }, TIMEOUT);
});
