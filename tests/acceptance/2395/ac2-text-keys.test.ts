import { describe, expect, it } from 'vitest';
import { PAGE, PAIR_CLICK, pairDoc } from './fixtures.ts';
import {
  AC, DOC, Script, TIMEOUT, failsNaming, none, once, presented, putEvidence, runShow, scenario, selectionOf, solidAtlas, toPanel, useBin, useTemp, viewOf,
  type JsonObject, type Panel, type Planted,
} from './helpers.ts';

const ID = AC[2];
const bin = useBin('deep-show');
const temp = useTemp();
const D = { pair: DOC(1), exchanged: DOC(2) };
const SIZE = PAGE.map((v) => (v + 40) * 2);
const PANELS: Panel[] = [{ doc: D.pair, rect: [0, 0, SIZE[0]!, SIZE[1]!] }, { doc: D.exchanged, rect: [SIZE[0]! + 20, 0, SIZE[0]!, SIZE[1]!] }];

interface Pair { shown: JsonObject[]; written: string[]; exchanged: string[] }
function twoClicks(planted?: Planted): Pair {
  const ev = temp();
  const atlas = putEvidence(ev, solidAtlas([32, 32], [[200, 60, 60], [60, 90, 200]]));
  const docs = [pairDoc(atlas, false), pairDoc(atlas, true)];
  const opened = (s: Script): { shown: number[]; scopes: number[] } => ({
    shown: [s.present(D.pair, docs[0]!), s.present(D.exchanged, docs[1]!)], scopes: [s.scope('p1'), s.scope('p2')],
  });
  const first = new Script();
  const at = opened(first);
  const before = runShow(bin(), scenario(ev, PANELS, first.calls, planted), 'AC2 the two pairs and their scopes');
  const [v1, v2] = at.scopes.map((i, k) => viewOf(before[i]!, `panel p${k + 1}`));
  const s = new Script();
  const shown = opened(s).shown;
  const c1 = s.click('p1', toPanel(v1!, PAIR_CLICK));
  const c2 = s.click('p2', toPanel(v2!, PAIR_CLICK));
  const r = runShow(bin(), scenario(ev, PANELS, s.calls, planted), 'AC2 the two clicks');
  return { shown: shown.map((i) => r[i]!), written: selectionOf(r[c1]!, 'the click as written'), exchanged: selectionOf(r[c2]!, 'the click with the centers exchanged') };
}

const said = (sel: string[]): string => (sel.length ? sel.map((id) => `\`${id.replace(/^pair#/, '')}\``).join(' and ') : 'nothing');
const problems = (p: Pair): string[] => [
  ...(JSON.stringify(p.written) === JSON.stringify(['pair#a']) ? [] : [`the first click, (230, 230) with \`b\` at (216, 216) and \`a\` at (224, 224), selects ${said(p.written)}, not \`a\``]),
  ...(JSON.stringify(p.exchanged) === JSON.stringify(['pair#b']) ? [] : [`the second click, (230, 230) with the centers exchanged, selects ${said(p.exchanged)}, not \`b\``]),
];

const honest = once(() => twoClicks());

describe(`${ID} two text-keyed rows are taken by their place in the draw, never by their keys`, () => {
  it(`${ID} a click at (230, 230) selects a, and with the two centers exchanged it selects b`, () => {
    const p = honest();
    p.shown.forEach((r, i) => presented(r, i ? 'the pair with the centers exchanged' : 'the pair'));
    none(problems(p), 'the two clicks');
  }, TIMEOUT);

  it(`${ID} planted rows_stacked_by_key selects b both times and fails, naming the first click`, () => {
    const twin = twoClicks('rows_stacked_by_key');
    expect([twin.written, twin.exchanged], 'the planted scope stacks by key: it takes b both times').toEqual([['pair#b'], ['pair#b']]);
    failsNaming(problems(twin), [/the first click/, /\(230, 230\)/], 'the two clicks under rows_stacked_by_key');
  }, TIMEOUT);
});
