import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { isObject, issuesOf, namesItem, once, presented, show, showCall, useTemp, type JsonObject } from '../535/helpers.ts';
import {
  AC5, CLOSED_STEP, OPEN_STEP, VALUES, derivedOf, docId, drawnText, evalTexts, lampFilm, lampProgram, readingIn, reads, runInstalled, textsAt,
  valueLabel, withoutLayer,
} from './lamp.ts';

prebuild(() => { logicBin(); });
const temp = useTemp();
const lamp = once(lampProgram);
const LAMP_LABEL = valueLabel('lamp');
const POWER_LABEL = valueLabel('mains');
const VOLTS_LABEL = valueLabel('sw');
const unsourced = (reply: JsonObject): JsonObject[] => issuesOf(reply).filter((i) => i['code'] === 'number_unsourced');

const drawn = once(() => {
  const id = docId(1);
  const [shown, open, closed] = runInstalled(lamp().evidence(temp()), [id], [
    showCall(id, lampFilm(id, lamp())), evalTexts(id, OPEN_STEP), evalTexts(id, CLOSED_STEP),
  ], 'the lamp diagram');
  return { shown: shown!, open: open!, closed: closed! };
});

describe(`${AC5} every value label is a bound value, and a typed one fails honest numbers`, () => {
  it(`${AC5} every value label is a text@1 whose text is a bound value reading the frame's solve, and honest numbers raises nothing`, () => {
    const { shown, open, closed } = drawn();
    presented(shown, 'the lamp diagram');
    expect(unsourced(shown).map((i) => show(i, 400)), 'honest numbers raises no number_unsourced on the lamp diagram').toEqual([]);
    const derived = derivedOf(shown, 'the lamp diagram');
    const labels = Object.keys(derived).filter((id) => /^diagram\.value\.\d+$/.test(id)).sort();
    expect(labels, 'one value label for each part `values` names, under the part\'s index').toEqual(Object.keys(VALUES).map(valueLabel).sort());
    for (const id of labels) {
      const params = derived[id]!['params'];
      const text = isObject(params) ? params['text'] : undefined;
      expect([derived[id]!['kind'], isObject(text) && isObject(text['counter'])], `${id} is a text@1 whose text is a counter, never a string: ${show(derived[id], 800)}`).toEqual(['text@1', true]);
    }
    const [atOpen, atClosed] = [textsAt(open, OPEN_STEP), textsAt(closed, CLOSED_STEP)];
    expect([drawnText(atOpen, LAMP_LABEL, OPEN_STEP), drawnText(atClosed, LAMP_LABEL, CLOSED_STEP)], `the lamp's rms current reads 0.00 A at step ${OPEN_STEP}, the switch open, and 0.26 A at step ${CLOSED_STEP}, the switch closed`).toEqual(['0.00 A', '0.26 A']);
    const power = [drawnText(atOpen, POWER_LABEL, OPEN_STEP), drawnText(atClosed, POWER_LABEL, CLOSED_STEP)];
    expect([reads(readingIn(power[0]!, 'W'), 0), reads(readingIn(power[1]!, 'W'), 60)], `the source's power reads 0 W with the switch open and 60 W closed, to the places it shows: ${show(power)}`).toEqual([true, true]);
    const volts = [drawnText(atOpen, VOLTS_LABEL, OPEN_STEP), drawnText(atClosed, VOLTS_LABEL, CLOSED_STEP)];
    expect(volts.map((v) => readingIn(v, 'V') !== null), `the volts across the switch show a number in V at both steps: ${show(volts)}`).toEqual([true, true]);
  }, TIMEOUT);

  it(`${AC5} a planted label typed as "0.26 A" fails honest numbers, naming the item, where the same label broken out as the expansion gave it is presented`, () => {
    const label = derivedOf(drawn().shown, 'the lamp diagram')[LAMP_LABEL];
    expect(label, `the lamp diagram derives ${LAMP_LABEL}`).toBeDefined();
    const [kept, typed] = [docId(2), docId(3)];
    const [keptShown, typedShown] = runInstalled(lamp().evidence(temp()), [kept, typed], [
      showCall(kept, lampFilm(kept, lamp(), withoutLayer(label!))),
      showCall(typed, lampFilm(typed, lamp(), withoutLayer(label!, '0.26 A'))),
    ], 'the lamp label broken out, kept and typed');
    presented(keptShown!, `the lamp diagram with ${LAMP_LABEL} broken out as the expansion gave it`);
    expect(unsourced(keptShown!).map((i) => show(i, 400)), `${LAMP_LABEL} broken out with its bound text raises no number_unsourced`).toEqual([]);
    expect(unsourced(typedShown!).some((i) => namesItem(i, LAMP_LABEL)), `${LAMP_LABEL} typed as "0.26 A" fails honest numbers, naming it: ${show(issuesOf(typedShown!), 2500)}`).toBe(true);
  }, TIMEOUT);
});
