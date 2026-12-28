import { describe, expect, it } from 'vitest';
import { HAND_ROWS, PAGE, handClick, handDoc } from './fixtures.ts';
import {
  AC, DOC, Script, TIMEOUT, failsNaming, none, once, presented, putEvidence, runShow, scenario, selectionOf, solidAtlas, toPanel, useBin, useTemp, viewOf,
  type JsonObject, type Panel, type Planted,
} from './helpers.ts';

const ID = AC[1];
const bin = useBin('deep-show');
const temp = useTemp();
const D = DOC(1);
const PANELS: Panel[] = [{ doc: D, rect: [0, 0, PAGE[0] * 2, PAGE[1] * 2] }];
const row = (id: string): string => (id.startsWith('hand#') ? `row ${id.slice(5)}` : id);

function twelveClicks(planted?: Planted): { shown: JsonObject; selected: string[][] } {
  const ev = temp();
  const doc = handDoc(putEvidence(ev, solidAtlas([32, 48], [[200, 60, 60], [60, 90, 200]])));
  const first = new Script();
  first.present(D, doc);
  const scope = first.scope('p1');
  const view = viewOf(runShow(bin(), scenario(ev, PANELS, first.calls, planted), 'AC1 the hand and its scope')[scope]!, 'panel p1');
  const s = new Script();
  const shown = s.present(D, doc);
  s.scope('p1');
  const clicks = Array.from({ length: HAND_ROWS }, (_, k) => s.click('p1', toPanel(view, handClick(k))));
  const r = runShow(bin(), scenario(ev, PANELS, s.calls, planted), 'AC1 the twelve clicks');
  return { shown: r[shown]!, selected: clicks.map((i, k) => selectionOf(r[i]!, `the click at k = ${k}`)) };
}

const problems = (selected: string[][]): string[] => selected.flatMap((got, k) => {
  const [x, y] = handClick(k);
  return JSON.stringify(got) === JSON.stringify([`hand#${k}`]) ? [] : [`click (${x}, ${y}) selects ${got.length ? got.map(row).join(' and ') : 'nothing'}, not row ${k}`];
});

const honest = once(() => twelveClicks());

describe(`${ID} each of twelve overlapping free rows is taken where only it shows`, () => {
  it(`${ID} a click at (104 + 8k, 124) selects row k for every k from 0 to 11`, () => {
    const c = honest();
    presented(c.shown, 'the hand');
    none(problems(c.selected), 'the twelve clicks');
  }, TIMEOUT);

  it(`${ID} planted rows_without_draw_place selects row 9 at k = 10 and fails, naming the click and both rows`, () => {
    const twin = twelveClicks('rows_without_draw_place');
    expect(twin.selected[10], 'the planted host: at k = 10 it takes row 9').toEqual(['hand#9']);
    failsNaming(problems(twin.selected), [/click \(184, 124\)/, /row 9\b/, /row 10\b/], 'the twelve clicks under rows_without_draw_place');
  }, TIMEOUT);
});
