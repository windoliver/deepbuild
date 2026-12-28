import { describe, expect, it } from 'vitest';
import {
  CRITERIA, READOUT, READOUT_TEXT, SPEED, Script, TIMEOUT, brief, docId, judgedOf, labDoc, namesWord, none, numberShown, passedFailures, presented, rangeOf, runShow, secs, tourOf,
  useBins, useFolders, valuesOf, type Judged,
} from './helpers.ts';

const ID = CRITERIA[6];
const bin = useBins(['deep-show']);
const folder = useFolders();
const [COMPUTED, LITERAL] = [docId(1), docId(2)];
const HONEST = { kind: 'honest_numbers' };
const TOUR = tourOf({ angle: [[0.5, 45]], speed: [[1, SPEED]], fire: [[2, true]] });

interface Read { computed: Judged; literal: Judged; shown: number | null; typed: number | null }
function read(): Read {
  const s = new Script();
  const a = s.present(COMPUTED, labDoc({ title: 'A landing read from the bake', readout: 'computed', tour: TOUR }));
  const b = s.present(LITERAL, labDoc({ title: 'A landing typed in', readout: 'literal', tour: TOUR }));
  const shown = s.frame(COMPUTED, secs(6), [READOUT_TEXT]);
  const typed = s.frame(LITERAL, secs(6), [READOUT_TEXT]);
  const [first, second] = [s.verdict(1), s.verdict(2)];
  const r = runShow(bin('deep-show'), folder(), { docs: [COMPUTED, LITERAL], claims: [{ doc: COMPUTED, check: HONEST }, { doc: LITERAL, check: HONEST }] }, s.calls);
  presented(r[a]!, 'the lab whose readout is bound to last(landings).point.x');
  expect(r[b]!['outcome'], `the lab whose readout is a typed literal is shown, whatever its issues: ${brief(r[b], 600)}`).toBeDefined();
  return {
    computed: judgedOf(r[first]!, 'honest_numbers', 'the verdict on the computed readout'), literal: judgedOf(r[second]!, 'honest_numbers', 'the verdict on the typed readout'),
    shown: numberShown(valuesOf(r[shown]!, 'the computed readout at 6 s')[READOUT_TEXT]), typed: numberShown(valuesOf(r[typed]!, 'the typed readout at 6 s')[READOUT_TEXT]),
  };
}
let kept: Read | undefined;
const clean = (): Read => (kept ??= read());

describe(`${ID} honest numbers counts an occurrence field read from a bake as computed, and fails the same value typed in`, () => {
  it(`${ID} a readout bound to last(landings).point.x shows the landing, 10.19 m within 0.1 m, and passes honest numbers as computed`, () => {
    const r = clean();
    expect(r.shown !== null && Math.abs(r.shown - rangeOf(45)) <= 0.1, `after the tour's launch lands the readout shows ${r.shown} m, the landing's x: a number read from the bake, not its fallback`).toBe(true);
    none(passedFailures(r.computed, 'honest numbers on the computed readout'), 'the number the readout shows traces to the bake');
  }, TIMEOUT);

  it(`${ID} the same value typed in as a literal fails honest numbers, naming the item`, () => {
    const r = clean();
    expect(r.typed, 'the typed readout shows the same value, 10.19').toBe(10.19);
    expect(r.literal.row?.['result'], `honest numbers on the typed readout fails: ${brief(r.literal.row, 900)}`).toBe('FAIL');
    const naming = r.literal.issues.filter((i) => i['severity'] === 'error' && namesWord(i, READOUT));
    expect(naming.length, `an error of the failing row names the item ${READOUT}: ${brief(r.literal.issues, 900)}`).toBeGreaterThan(0);
    none(passedFailures(r.computed, 'honest numbers on the computed readout'), 'the judge that fails the literal passes the computed readout');
  }, TIMEOUT);
});
