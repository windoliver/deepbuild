import { describe, expect, it } from 'vitest';
import {
  AC, DOC, Script, accentRect, binOf, cameraOf, codeOff, fieldsOf, figure, item, once, pagePixel, play, prebuild, toPanel, uiOf, useTemp, viewImage,
  type JsonObject, type JsonValue, type Pt,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const PAGE: Pt = [400, 300];
const TABS = 'ui.tabs@1';
const BOX = [20, 20, 360, 240];
const PANES: Record<string, number[]> = { tab0: [40, 100, 80, 120], tab1: [160, 100, 80, 120], tab2: [280, 100, 80, 120] };
const SWATCH = [356, 268, 24, 24];
const centre = (b: number[]): Pt => [b[0]! + b[2]! / 2, b[1]! + b[3]! / 2];
const camera = once(() => cameraOf(binOf(), temp(), PAGE, 'the tabs page'));

function tabsDoc(tabs: string[], active?: JsonValue): JsonObject {
  return figure('tabs', PAGE, [
    item('tabs', TABS, 'b1', { box: BOX, tabs, ...(active === undefined ? {} : { active }) }),
    ...tabs.map((id) => accentRect(id, `c${id.slice(-1)}`, PANES[id]!)),
    accentRect('swatch', 'c9', SWATCH),
  ]);
}

interface Shown { shown: string | null; index: number | null; hit?: string | null; drawn?: string[] }
type Step = ({ tabs: string[]; active?: JsonValue } | { click: Pt }) & Shown;

function drawnPanes(reply: JsonObject, evidence: string, what: string): string[] {
  const im = viewImage(reply, evidence, what);
  const accent = pagePixel(im, PAGE, centre(SWATCH));
  return Object.keys(PANES).filter((id) => codeOff(pagePixel(im, PAGE, centre(PANES[id]!)), accent) <= 6);
}

function walk(steps: Step[], what: string): void {
  const ev = temp();
  const s = new Script();
  const at: { state: number; view?: number }[] = [];
  let panes: string[] = [];
  for (const step of steps) {
    if ('tabs' in step) {
      s.show(DOC(3), tabsDoc(step.tabs, step.active), panes.filter((id) => !step.tabs.includes(id)));
      panes = step.tabs;
      const state = s.scope();
      at.push(step.drawn ? { state, view: s.view() } : { state });
    } else at.push({ state: s.click(toPanel(camera(), step.click)) });
  }
  const r = play(binOf(), ev, s, [{ doc: DOC(3), size: PAGE }], what);
  const labels = steps.map((step) => ('tabs' in step ? `tabs ${JSON.stringify(step.tabs)}${step.active === undefined ? '' : `, active ${JSON.stringify(step.active)}`}` : `press at (${step.click.join(', ')})`));
  const actual = steps.map((step, i): JsonValue => {
    const keys = ['shown', 'index', ...(step.hit === undefined ? [] : ['hit'])];
    const got = fieldsOf(uiOf(r[at[i]!.state]!, 'tabs', TABS, `${what}: ${labels[i]}`), keys);
    return { step: labels[i]!, ...got, ...(at[i]!.view === undefined ? {} : { drawn: drawnPanes(r[at[i]!.view!]!, ev, `${what}: ${labels[i]}`) }) };
  });
  const expected = steps.map((step, i): JsonValue => ({
    step: labels[i]!, shown: step.shown, index: step.index,
    ...(step.hit === undefined ? {} : { hit: step.hit }), ...(step.drawn === undefined ? {} : { drawn: step.drawn }),
  }));
  expect(actual, `${what}: the shown pane, its index, the hit pane and the panes drawn at every step`).toEqual(expected);
}

const ALL = ['tab0', 'tab1', 'tab2'];

describe('upstream TabContainer "tab operations": "add tabs by adding children"', () => {
  it(`${AC[3]} with no tab nothing is shown; the first tab added is shown and a second added keeps it`, () => {
    walk([
      { tabs: [], shown: null, index: null },
      { tabs: ['tab0'], shown: 'tab0', index: 0 },
      { tabs: ['tab0', 'tab1'], shown: 'tab0', index: 0 },
    ], 'add tabs');
  });
});

describe('upstream TabContainer "tab operations": "remove tabs by removing children"', () => {
  it(`${AC[3]} removing other tabs keeps the shown pane by ID, removing the last leaves none, and removing the shown pane shows the tab at its index clamped`, () => {
    walk([
      { tabs: ALL, active: 1, shown: 'tab1', index: 1 },
      { tabs: ['tab1', 'tab2'], active: 1, shown: 'tab1', index: 0 },
      { tabs: ['tab1'], active: 1, shown: 'tab1', index: 0 },
      { tabs: [], active: 1, shown: null, index: null },
      { tabs: ALL, active: 1, shown: 'tab1', index: 1 },
      { tabs: ALL, active: 2, shown: 'tab2', index: 2 },
      { tabs: ['tab0', 'tab1'], active: 2, shown: 'tab1', index: 1 },
    ], 'remove tabs');
  });
});

describe('upstream TabContainer "tab operations": "move tabs by moving children"', () => {
  it(`${AC[3]} reordering the tabs keeps the shown pane by ID at its new index`, () => {
    walk([
      { tabs: ALL, active: 1, shown: 'tab1', index: 1 },
      { tabs: ['tab1', 'tab2', 'tab0'], active: 1, shown: 'tab1', index: 0 },
      { tabs: ['tab2', 'tab1', 'tab0'], active: 1, shown: 'tab1', index: 1 },
    ], 'move tabs');
  });
});

describe('upstream TabContainer "tab operations": "set current tab"', () => {
  it(`${AC[3]} changing active shows that tab's pane alone, and an out-of-range active shows the nearest tab's pane alone, never none`, () => {
    walk([
      { tabs: ALL, shown: 'tab0', index: 0, drawn: ['tab0'] },
      { tabs: ALL, active: 1, shown: 'tab1', index: 1, drawn: ['tab1'] },
      { tabs: ALL, active: -5, shown: 'tab0', index: 0, drawn: ['tab0'] },
      { tabs: ALL, active: 5, shown: 'tab2', index: 2, drawn: ['tab2'] },
    ], 'set current tab');
  });
});

describe('upstream TabContainer "initialization"', () => {
  it(`${AC[3]} the first presentation shows tab 0 by default, the tab active names, and the last tab for an active past the end`, () => {
    const cases: [string[], JsonValue | undefined, string, number][] = [
      [['tab0', 'tab1'], undefined, 'tab0', 0],
      [ALL, 1, 'tab1', 1],
      [['tab0', 'tab1'], 100, 'tab1', 1],
    ];
    const s = new Script();
    cases.forEach(([tabs, active], i) => s.show(DOC(40 + i), tabsDoc(tabs, active)));
    const at = cases.map((_, i) => s.scope(`p${i + 1}`));
    const r = play(binOf(), temp(), s, cases.map((_, i) => ({ doc: DOC(40 + i), size: PAGE })), 'initialization');
    expect(cases.map(([tabs, active], i) => ({ tabs, active: active ?? null, ...fieldsOf(uiOf(r[at[i]!]!, 'tabs', TABS, `initialization ${i + 1}`), ['shown', 'index']) })))
      .toEqual(cases.map(([tabs, active, shown, index]) => ({ tabs, active: active ?? null, shown, index })));
  });
});

describe('upstream TabContainer "layout and offset": "tabs are arranged next to each other"', () => {
  it(`${AC[3]} the headers split the bar's whole width in tabs order, and a press below the bar meets no header`, () => {
    walk([
      { tabs: ALL, shown: 'tab0', index: 0 },
      { click: [142, 36], shown: 'tab1', index: 1 },
      { click: [378, 36], shown: 'tab2', index: 2 },
      { click: [22, 50], shown: 'tab0', index: 0 },
      { click: [378, 54], shown: 'tab0', index: 0, hit: null },
    ], 'layout');
  });
});

describe('upstream TabContainer "Mouse interaction": "Click to change current"', () => {
  it(`${AC[3]} a press on a header shows its tab, again keeps it, and a press in the pane area meets the shown pane and never an inactive one`, () => {
    walk([
      { tabs: ALL, shown: 'tab0', index: 0, hit: null },
      { click: [200, 36], shown: 'tab1', index: 1, hit: null },
      { click: [200, 36], shown: 'tab1', index: 1, hit: null },
      { click: centre(PANES['tab1']!), shown: 'tab1', index: 1, hit: 'tab1' },
      { click: centre(PANES['tab0']!), shown: 'tab1', index: 1, hit: null },
    ], 'Click to change current');
  });
});
