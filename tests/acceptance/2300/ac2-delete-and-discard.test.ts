import { describe, expect, it } from 'vitest';
import { CONTROL, ROWS, padDoc } from './fixtures.ts';
import {
  DOC, Script, TIMEOUT, appendedOf, entriesText, failsNaming, focusOf, none, padOf, prebuild, presented, runShow, scenario, useTemp,
  type JsonObject, type Planted,
} from './helpers.ts';

const AC2 = 'AC2 #2300.93259d4e';
prebuild();
const temp = useTemp();
const D = DOC(2);
const doc = (): JsonObject => padDoc('initials-delete', { control: { rows: ROWS } });
const one = (list: JsonObject[], value: string): boolean => list.length === 1 && list[0]!['control'] === CONTROL && list[0]!['value'] === value && list[0]!['writer'] === 'you';

function deleted(): string[] {
  const ev = temp();
  const s = new Script();
  s.present(D, doc());
  const tab = s.key('Tab');
  const open = s.pad('south');
  const before = [open, s.pad('south'), s.pad('right'), s.pad('south'), s.pad('west')];
  const start = s.pad('start');
  const r = runShow(scenario(ev, D, s.calls), 'AC2 "A", "B", west and start');
  presented(r[0]!, 'the initials fixture');
  expect(focusOf(r[tab]!, 'after Tab'), 'the fixture: Tab focuses the text control').toBe(CONTROL);
  const out: string[] = [];
  const pad = padOf(r[open[0]]!, 'south');
  if (pad === null || pad.focus.grapheme !== 'A') out.push(`south does not open ${CONTROL}'s grid on "A": state.pad is ${JSON.stringify(pad)}`);
  const early = before.flat().flatMap((i) => appendedOf(r[i]!, `input ${i}`));
  if (early.length) out.push(`the presses before start appended ${entriesText(early)}`);
  const committed = start.flatMap((i) => appendedOf(r[i]!, 'start'));
  if (!one(committed, 'A')) out.push(`"A", "B", west and start write ${entriesText(committed)}, not one entry "A" of ${CONTROL}`);
  return out;
}

function discarded(planted?: Planted): string[] {
  const ev = temp();
  const s = new Script();
  s.present(D, doc());
  const tab = s.key('Tab');
  s.text('A');
  const first = s.key('Enter');
  const open = s.pad('south');
  const right = s.pad('right');
  const typed = s.pad('south');
  const east = s.pad('east');
  s.text('C');
  const last = s.key('Enter');
  const r = runShow(scenario(ev, D, s.calls, planted ? { planted } : {}), 'AC2 the grid opened over a committed "A", "B" typed, then east');
  presented(r[0]!, 'the initials fixture');
  expect(focusOf(r[tab]!, 'after Tab'), 'the fixture: Tab focuses the text control').toBe(CONTROL);
  const out: string[] = [];
  const committed = appendedOf(r[first]!, 'the first Enter');
  if (!one(committed, 'A')) out.push(`the fixture: "A" and Enter write ${entriesText(committed)}, not one entry "A"`);
  const opened = padOf(r[open[0]]!, 'south');
  if (opened === null || opened.focus.grapheme !== 'A') out.push(`south does not open ${CONTROL}'s grid over the committed "A" on its first cell: state.pad is ${JSON.stringify(opened)}`);
  const moved = padOf(r[right[0]]!, 'right');
  if (moved === null || moved.focus.grapheme !== 'B') out.push(`right does not move the grid's focus to "B": state.pad is ${JSON.stringify(moved)}`);
  const between = [...open, ...right, ...typed].flatMap((i) => appendedOf(r[i]!, `input ${i}`));
  if (between.length) out.push(`opening the grid and typing "B" appended ${entriesText(between)}`);
  const onEast = east.flatMap((i) => appendedOf(r[i]!, 'east'));
  if (onEast.length) out.push(`east appended ${entriesText(onEast)}; it closes the grid and discards, writing no entry`);
  if (padOf(r[east[1]]!, 'east') !== null) out.push(`east leaves ${CONTROL}'s grid open`);
  const after = appendedOf(r[last]!, 'the last Enter');
  if (!one(after, 'AC')) out.push(`after east, "C" typed and Enter write ${entriesText(after)}, not one entry "AC": east did not leave the field at "A"`);
  return out;
}

describe(`${AC2} west deletes the last letter and east discards`, () => {
  it(`${AC2} "A", "B", west and start write one entry "A"`, () => {
    none(deleted(), 'west in the grid');
  }, TIMEOUT);

  it(`${AC2} opening the grid over a committed "A", typing "B" and pressing east writes no entry and leaves "A"`, () => {
    none(discarded(), 'east in the grid');
  }, TIMEOUT);

  it(`${AC2} a planted grid that commits on east writes "AB" and fails`, () => {
    failsNaming(discarded('pad_commits_on_east'), [/east/, /"AB"/], 'the planted pad_commits_on_east');
  }, TIMEOUT);
});
