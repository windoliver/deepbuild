import { describe, expect, it } from 'vitest';
import { AC, FULL, TIMEOUT, docId, entry, hall, look, names, none, samples, shuffled, useShow, useTemp } from './helpers.ts';

const ID = AC.ac5;
const bin = useShow([FULL]);
const temp = useTemp();
const ON = 120;
const OFF = 300;
const TRACK = [entry(ON, 'state', 'restored', 0), entry(OFF, 'state', 'now', 1)];
const SAMPLED = samples(5, 60, 600);

describe(`${ID} a variant switch adds and removes Inferred in its own frame, and the line is the same seeked and played`, () => {
  it(`${ID} switching to restored at frame ${ON} adds Inferred in frame ${ON}, and switching back at frame ${OFF} removes it in frame ${OFF}`, () => {
    const frames = [ON - 1, ON, OFF - 1, OFF];
    const seen = look(bin(FULL), temp(), docId(51), hall(docId(51)), frames, { track: TRACK });
    const want = [false, true, true, false];
    none(frames.flatMap((k, i) => names(seen[i]!.line, 'Inferred') === want[i] ? [] : [`frame ${k}: the line ${JSON.stringify(seen[i]!.line)} ${want[i] ? "doesn't name" : 'names'} Inferred`]), 'Inferred follows the switch frame by frame');
  }, TIMEOUT);

  it(`${ID} at 60 sampled times the line's text is the same seeked in a shuffled order and played in order`, () => {
    const played = look(bin(FULL), temp(), docId(52), hall(docId(52)), SAMPLED, { track: TRACK }).map((s) => s.line);
    const order = shuffled(SAMPLED, 1216);
    const seekedAt = look(bin(FULL), temp(), docId(52), hall(docId(52)), order, { track: TRACK });
    const seeked = new Map(order.map((k, i) => [k, seekedAt[i]!.line]));
    none(SAMPLED.flatMap((k, i) => played[i] === null ? [`frame ${k}: played, no line is drawn while the generated mural is on screen`] : []), 'the line shows at every sampled time');
    none(SAMPLED.flatMap((k, i) => played[i] === seeked.get(k) ? [] : [`frame ${k}: played ${JSON.stringify(played[i])}, seeked ${JSON.stringify(seeked.get(k))}`]), 'seeked and played lines are the same');
    expect(SAMPLED.some((k) => k >= ON && k < OFF) && SAMPLED.some((k) => k < ON || k >= OFF), 'the samples fall on both sides of the switches').toBe(true);
  }, TIMEOUT);
});
