import { describe, expect, it } from 'vitest';
import { CONTROL, GRID_ROWS, ROWS, ROWS_WITH_17, ROW_17, padDoc } from './fixtures.ts';
import {
  DOC, Script, TIMEOUT, announcementsOf, errorsOf, focusOf, graphemes, none, padOf, prebuild, presented, runShow, scenario, show, stateOf, useTemp,
  type Button, type Rect, type ScenarioOptions,
} from './helpers.ts';

const AC5 = 'AC5 #2300.9a94a66f';
prebuild();
const temp = useTemp();
const D = DOC(5);
const EPS = 1e-6;

const inside = (b: Rect, s: Rect): boolean => b[2] > 0 && b[3] > 0 && b[0] >= s[0] - EPS && b[1] >= s[1] - EPS && b[0] + b[2] <= s[0] + s[2] + EPS && b[1] + b[3] <= s[1] + s[3] + EPS;
const overlap = (a: Rect, b: Rect): boolean => Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]) > EPS && Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]) > EPS;

function boxes(o: ScenarioOptions, width: number, what: string): string[] {
  const ev = temp();
  const s = new Script();
  s.present(D, padDoc('initials-grid', { control: { rows: GRID_ROWS } }));
  const tab = s.key('Tab');
  const open = s.pad('south');
  const r = runShow(scenario(ev, D, s.calls, o), `AC5 the 8 × 16 grid ${what}`);
  presented(r[0]!, 'the 8 × 16 grid fixture');
  expect(focusOf(r[tab]!, 'after Tab'), 'the fixture: Tab focuses the text control').toBe(CONTROL);
  const view = stateOf(r[open[0]]!, 'south')['rect'];
  expect(Array.isArray(view) ? view[2] : view, `the view ${what} is ${width} px wide`).toBe(width);
  const pad = padOf(r[open[0]]!, 'south');
  if (pad === null) return [`south does not open ${CONTROL}'s grid ${what}`];
  const out: string[] = [];
  const panel = (view as number[]).slice(0, 4) as Rect;
  if (!inside(pad.safe, panel)) out.push(`the safe area ${show(pad.safe)} is not inside the view ${show(panel)}`);
  const expected = GRID_ROWS.flatMap((row, r0) => graphemes(row).map((g, c) => `${r0},${c},${g}`)).sort();
  const got = pad.cells.map((c) => `${c.row},${c.col},${c.grapheme}`).sort();
  if (JSON.stringify(got) !== JSON.stringify(expected)) out.push(`the grid's cells are not the 128 graphemes of its 8 rows, one a cell: ${got.length} cells, ${show(got.filter((g) => !expected.includes(g)).slice(0, 8))} not listed`);
  for (const c of pad.cells) if (!inside(c.box, pad.safe)) out.push(`the cell "${c.grapheme}" (row ${c.row}, column ${c.col}) at ${show(c.box)} is not inside the safe area ${show(pad.safe)}`);
  pad.cells.forEach((a, i) => pad.cells.slice(i + 1).forEach((b) => {
    if (overlap(a.box, b.box)) out.push(`the cells "${a.grapheme}" ${show(a.box)} and "${b.grapheme}" ${show(b.box)} overlap`);
  }));
  return out;
}

describe(`${AC5} the grid fits the view, its rows are capped and each move is announced`, () => {
  it(`${AC5} at the reference window every cell of an 8-row, 16-grapheme grid lies inside the safe area and no two cells overlap`, () => {
    none(boxes({ rect: [0, 0, 1512, 982], window: [1512, 982] }, 1512, 'at the reference window'), 'the grid at the reference window');
  }, TIMEOUT);

  it(`${AC5} at a 390 px wide view every cell of an 8-row, 16-grapheme grid lies inside the safe area and no two cells overlap`, () => {
    none(boxes({ rect: [0, 0, 390, 844] }, 390, 'at a 390 px wide view'), 'the grid at 390 px');
  }, TIMEOUT);

  it(`${AC5} a pad with a 17-grapheme row is refused at check, naming the control and the row`, () => {
    const ev = temp();
    const s = new Script();
    s.present(D, padDoc('initials-17', { control: { rows: ROWS_WITH_17 } }));
    const reply = runShow(scenario(ev, D, s.calls), 'AC5 a pad with a 17-grapheme row')[0]!;
    expect(reply['outcome'], `a pad with the 17-grapheme row "${ROW_17}" is refused at check: ${show(reply, 1500)}`).not.toBe('presented');
    const named = errorsOf(reply).filter((i) => {
      const j = JSON.stringify(i);
      return j.includes(CONTROL) && (j.includes(ROW_17) || /pad\/rows\/2(?!\d)/.test(j));
    });
    expect(named.length, `an error names ${CONTROL} and the row ("${ROW_17}" or pad/rows/2): ${show(reply['issues'] ?? reply, 2000)}`).toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC5} each of the first criterion's moves announces the grapheme it lands on`, () => {
    const ev = temp();
    const s = new Script();
    s.present(D, padDoc('initials-labels', { control: { rows: ROWS } }));
    const tab = s.key('Tab');
    const steps: [Button, string | null][] = [['south', null], ['right', 'B'], ['right', 'C'], ['south', null], ['down', 'F'], ['south', null]];
    const pressed = steps.map(([b, lands]) => ({ b, lands, at: s.pad(b) }));
    const see = s.see();
    const r = runShow(scenario(ev, D, s.calls), 'AC5 the first criterion\'s moves');
    presented(r[0]!, 'the initials fixture');
    expect(focusOf(r[tab]!, 'after Tab'), 'the fixture: Tab focuses the text control').toBe(CONTROL);
    const said = announcementsOf(r[see]!, 'see').filter((a) => a.id === CONTROL);
    const out: string[] = [];
    pressed.forEach((p, i) => {
      if (p.lands === null) return;
      const from = s.at(p.at[0]);
      const to = i + 1 < pressed.length ? s.at(pressed[i + 1]!.at[0]) : s.at(see);
      const heard = said.filter((a) => a.t >= from && a.t < to).map((a) => a.text.trim());
      if (!heard.includes(p.lands)) out.push(`${p.b} lands on "${p.lands}", and ${CONTROL}'s announcements then are ${show(heard)}`);
    });
    none(out, 'the moves\' announcements');
  }, TIMEOUT);
});
