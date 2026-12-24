import { describe, expect, it } from 'vitest';
import { NOTEBOOK, crossingProblems, failsNaming, filmOf, inkedPixels, layoutRow, lookOf, none, pageProblems, paperGround, partsOf, still, stroke, useBins, useFolders, words, type Box, type JsonObject } from './helpers.ts';

const bin = useBins(['deep-show']);
const folder = useFolders();
const WORDS: Box = [170, 110, 270, 76];
const ABOVE_THE_RULE: Box = [170, 110, 270, 40];
const BELOW_THE_RULE: Box = [170, 154, 270, 32];
const title = words('HHHHHHHH', [180, 124], 48);
const cue: JsonObject = { read: { kind: 'cue', t: '0.5s', name: 'Read' } };
const look = lookOf(paperGround(NOTEBOOK), { wobble_px: 1, segment_px: 12, passes: 1, opacity: 1 });

describe('#2439 film.layout reads a look\'s rules as paper, not strokes', () => {
  it('a text standing across a drawn rule passes, and the same check reports a real stroke across it', () => {
    const film = filmOf({ title }, { markers: cue });
    const picture = still(bin('deep-show'), folder(), film, look);
    none(pageProblems(picture, { parts: partsOf(NOTEBOOK), unread: [WORDS] }), 'the page under the text');
    expect(inkedPixels(picture, ABOVE_THE_RULE), 'the text reaches above the rule').toBeGreaterThan(100);
    expect(inkedPixels(picture, BELOW_THE_RULE), 'the text reaches below the rule').toBeGreaterThan(20);
    none(crossingProblems(layoutRow(bin('deep-show'), folder(), film, look), []), 'the text over a rule');

    const struck = layoutRow(bin('deep-show'), folder(), filmOf({ title, strike: stroke('M 60 152 L 470 152') }, { markers: cue }), look);
    none(crossingProblems(struck, [{ text: 'title', stroke: 'strike' }]), 'a real stroke across the text');
    failsNaming(crossingProblems(struck, []), 'layout.crossing title by strike', 'a rule read as a stroke');
  });
});
