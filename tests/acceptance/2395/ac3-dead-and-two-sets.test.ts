import { describe, it } from 'vitest';
import { DEAD_CLICK, HAND_ROWS, PAGE, PAST_HAND, deadHandDoc, deadHandProgram, handClick, twoSetsDoc } from './fixtures.ts';
import {
  AC, DOC, Script, TIMEOUT, none, once, presented, putEvidence, runShow, scenario, selectionOf, solidAtlas, toPanel, useBin, useTemp, viewOf,
  type JsonObject, type Panel, type Pt,
} from './helpers.ts';

const ID = AC[3];
const bin = useBin('deep-show');
const temp = useTemp();
const D = { dead: DOC(1), two: DOC(2) };
const W = PAGE[0] * 2;
const H = PAGE[1] * 2;
const PANELS: Panel[] = [{ doc: D.dead, rect: [0, 0, W, H] }, { doc: D.two, rect: [W + 20, 0, W, H] }];

interface Clicks { shown: JsonObject[]; dead: string[]; twelve: string[][]; past: string[] }
function clicks(): Clicks {
  const ev = temp();
  const program = deadHandProgram();
  putEvidence(ev, program.bytes);
  const hand = putEvidence(ev, solidAtlas([32, 48], [[200, 60, 60], [60, 90, 200]]));
  const back = putEvidence(ev, solidAtlas([300, 100], [[90, 160, 90]]));
  const docs = [deadHandDoc(program, hand), twoSetsDoc(hand, back)];
  const opened = (s: Script): { shown: number[]; scopes: number[] } => ({
    shown: [s.present(D.dead, docs[0]!), s.present(D.two, docs[1]!)], scopes: [s.scope('p1'), s.scope('p2')],
  });
  const first = new Script();
  const at = opened(first);
  const before = runShow(bin(), scenario(ev, PANELS, first.calls), 'AC3 the dead hand, the two sets and their scopes');
  const [v1, v2] = at.scopes.map((i, k) => viewOf(before[i]!, `panel p${k + 1}`));
  const s = new Script();
  const shown = opened(s).shown;
  const dead = s.click('p1', toPanel(v1!, DEAD_CLICK));
  const twelve = Array.from({ length: HAND_ROWS }, (_, k) => s.click('p2', toPanel(v2!, handClick(k))));
  const past = s.click('p2', toPanel(v2!, PAST_HAND));
  const r = runShow(bin(), scenario(ev, PANELS, s.calls), 'AC3 the clicks');
  return {
    shown: shown.map((i) => r[i]!), dead: selectionOf(r[dead]!, 'the click on the dead hand'),
    twelve: twelve.map((i, k) => selectionOf(r[i]!, `the click at k = ${k} over two sets`)), past: selectionOf(r[past]!, 'the click past the hand'),
  };
}

const said = (sel: string[]): string => (sel.length ? sel.map((id) => (id.startsWith('hand#') ? `row ${id.slice(5)}` : id === 'back#0' ? "the second set's row" : id)).join(' and ') : 'nothing');
const pt = ([x, y]: Pt): string => `(${x}, ${y})`;
const deadProblems = (c: Clicks): string[] =>
  (JSON.stringify(c.dead) === JSON.stringify(['hand#10']) ? [] : [`with row 11 not alive, click ${pt(DEAD_CLICK)} selects ${said(c.dead)}, not row 10`]);
const twoSetProblems = (c: Clicks): string[] => [
  ...c.twelve.flatMap((got, k) => (got.length === 1 && got[0]!.startsWith('hand#') ? [] : [`with the second set under the first, click ${pt(handClick(k))} selects ${said(got)}, not a row of the first set`])),
  ...(JSON.stringify(c.past) === JSON.stringify(['back#0']) ? [] : [`click ${pt(PAST_HAND)}, past the hand, selects ${said(c.past)}, not the second set's row`]),
];

const honest = once(() => clicks());

describe(`${ID} a dead row is never taken and a set beneath keeps the order rule`, () => {
  it(`${ID} with row 11 not alive a click at (192, 124) selects row 10, and with a second set under the first the twelve clicks still select the first set's rows and a click at (300, 124) selects the second set's row`, () => {
    const c = honest();
    presented(c.shown[0]!, 'the hand with row 11 dead');
    presented(c.shown[1]!, 'the two sets');
    none([...deadProblems(c), ...twoSetProblems(c)], 'the click on the dead hand and the clicks over two sets');
  }, TIMEOUT);
});
