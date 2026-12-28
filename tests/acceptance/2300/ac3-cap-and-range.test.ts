import { describe, expect, it } from 'vitest';
import { CONTROL, E_ACUTE, NAMEPLATE, NICK, ROWS, nameplateDoc, padDoc, putNoFallbackLook } from './fixtures.ts';
import {
  DOC, Script, TIMEOUT, announcementsOf, appendedOf, entriesText, errorsOf, failsNaming, focusOf, intsOf, none, padOf, prebuild, presented,
  runShow, scenario, show, useTemp, type Button, type JsonObject, type Planted,
} from './helpers.ts';

const AC3 = 'AC3 #2300.66ad23e4';
prebuild();
const temp = useTemp();
const D = DOC(3);

function capped(): string[] {
  const ev = temp();
  const s = new Script();
  s.present(D, padDoc('initials-cap', { control: { rows: ROWS, maxBytes: 3 } }));
  const tab = s.key('Tab');
  const walk: Button[] = ['south', 'south', 'right', 'south', 'right', 'south', 'down', 'left', 'left'];
  const before = walk.map((b) => s.pad(b));
  const refused = s.pad('south');
  const see = s.see();
  const start = s.pad('start');
  const r = runShow(scenario(ev, D, s.calls), 'AC3 "ABCD" typed under max_bytes 3');
  presented(r[0]!, 'the initials fixture with max_bytes 3');
  expect(focusOf(r[tab]!, 'after Tab'), 'the fixture: Tab focuses the text control').toBe(CONTROL);
  const out: string[] = [];
  const onD = padOf(r[before[before.length - 1]![0]]!, 'the second left');
  if (onD === null || onD.focus.grapheme !== 'D') out.push(`the walk does not bring the grid's focus to "D": state.pad is ${JSON.stringify(onD)}`);
  const early = [...before, refused].flat().flatMap((i) => appendedOf(r[i]!, `input ${i}`));
  if (early.length) out.push(`typing "ABCD" in the grid appended ${entriesText(early)}`);
  const from = s.at(refused[0]);
  const notices = announcementsOf(r[see]!, 'see').filter((a) => a.id === CONTROL && a.t >= from);
  if (!notices.some((a) => intsOf(a.text).includes(3))) out.push(`no notice of ${CONTROL} names the cap 3 after "D" is refused; its announcements since: ${show(notices)}`);
  const committed = start.flatMap((i) => appendedOf(r[i]!, 'start'));
  const ok = committed.length === 1 && committed[0]!['control'] === CONTROL && committed[0]!['value'] === 'ABC';
  if (!ok) out.push(`start writes ${entriesText(committed)}, not one entry of the 3 bytes 41 42 43 ("ABC")`);
  return out;
}

function checked(planted?: Planted): string[] {
  const ev = temp();
  const look = putNoFallbackLook(ev);
  const presentedOnce = (face: 'body' | 'hebrew'): JsonObject => {
    const s = new Script();
    s.present(D, nameplateDoc(look, face));
    return runShow(scenario(ev, D, s.calls, planted ? { planted } : {}), `AC3 a pad listing "${E_ACUTE}" over an entry text set in the ${face} face`)[0]!;
  };
  presented(presentedOnce('body'), `the same document whose ${NAMEPLATE} is set in the body face, which draws "${E_ACUTE}"`);
  const reply = presentedOnce('hebrew');
  if (reply['outcome'] === 'presented') return [`the pad of ${NICK} lists "${E_ACUTE}" (U+00E9), which ${NAMEPLATE}'s font (the hebrew face, no fallback) cannot draw, and the document is presented at check`];
  const named = errorsOf(reply).filter((i) => {
    const j = JSON.stringify(i);
    return j.includes(NICK) && (j.includes(E_ACUTE) || /U\+00E9|\\u00e9/i.test(j));
  });
  return named.length ? [] : [`the document is not presented, but no error names both ${NICK} and "${E_ACUTE}": ${show(reply['issues'] ?? reply, 2000)}`];
}

describe(`${AC3} max_bytes holds in the grid, and a grapheme the entry text's fonts can't draw is refused at check`, () => {
  it(`${AC3} with max_bytes 3, typing "ABCD" leaves "ABC" with the notice naming the cap, and start writes 3 bytes`, () => {
    none(capped(), 'the cap in the grid');
  }, TIMEOUT);

  it(`${AC3} a pad whose rows list "é" on a control an entry text shows through a font with no "é" is refused at check, naming the control and the grapheme`, () => {
    none(checked(), 'the range check');
  }, TIMEOUT);

  it(`${AC3} a planted check that tests a grapheme only when it is typed passes that document at check and fails this test`, () => {
    failsNaming(checked('pad_checks_when_typed'), [/nick/, /é/, /presented/], 'the planted pad_checks_when_typed');
  }, TIMEOUT);
});
