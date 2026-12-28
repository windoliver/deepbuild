import {
  DOC, Script, codeOff, figure, isObject, num, pagePixel, pairOf, presented, runShow, same, scenario, scopeView, show, stateOf, toPanel, uiFocusOf, uiOf,
  viewImage, type Box, type JsonObject, type JsonValue, type Planted, type Pt, type Rgb,
} from './helpers.ts';

export const LIST_BOX: Box = [100, 50, 200, 240];
export const LIST_CENTRE: Pt = [200, 170];
export const MAX_Y = 239_760;
export const scrollDoc = (): JsonObject =>
  figure('scroll-10000', [{ id: 'list', kind: 'ui.scroll@1', name: 'List', order: 'a1', params: { box: [...LIST_BOX], rows: { count: 10_000, height: 24 } } }]);

export interface ScrollState { offset: Pt; max: Pt; focus: number | null; drawn: Pt | null }
export function scrollOf(reply: JsonObject, what: string): ScrollState {
  const ui = uiOf(reply, 'list', 'ui.scroll@1', what);
  return {
    offset: pairOf(ui['offset'], `${what}: list.offset`),
    max: pairOf(ui['max'], `${what}: list.max`),
    focus: ui['focus'] === null ? null : num(ui['focus'], `${what}: list.focus`),
    drawn: ui['drawn'] === null ? null : pairOf(ui['drawn'], `${what}: list.drawn`),
  };
}
export const drawnAt = (y: number): Pt => [Math.floor(y / 24), Math.min(10_000, Math.ceil((y + 240) / 24)) - 1];

export type Navigation = 'keys' | 'pad';
export function rowFiftyFailures(bin: string, evidence: string, how: Navigation, planted?: Planted): string[] {
  const D = DOC(1);
  const s = new Script();
  s.present(D, scrollDoc());
  const start = s.scope();
  const step = (): number => (how === 'keys' ? s.key('ArrowDown') : s.pad('down'));
  const enter = step();
  for (let k = 0; k < 50; k++) step();
  const end = s.scope();
  const what = `row 50 by ${how === 'keys' ? 'ArrowDown' : 'the d-pad\'s down'}`;
  const r = runShow(bin, scenario(evidence, D, s.calls, planted), what);
  presented(r[0]!, `${what}: the list`);
  const press = how === 'keys' ? 'ArrowDown' : 'd-pad down';
  const failures: string[] = [];
  const first = scrollOf(r[start]!, `${what}: at the start`);
  if (!same(first.offset, [0, 0]) || !same(first.drawn, [0, 9])) failures.push(`at the start the list's offset is ${show(first.offset)} and its drawn rows ${show(first.drawn)}, not [0, 0] and [0, 9]: row 50 isn't off screen there`);
  const entered = scrollOf(r[enter]!, `${what}: the first ${press}`);
  const holder = uiFocusOf(r[enter]!, `${what}: the first ${press}`);
  if (holder !== 'list' || entered.focus !== 0 || !same(entered.offset, [0, 0])) failures.push(`the first ${press} gives ui_focus ${show(holder)}, focus ${show(entered.focus)} and offset ${show(entered.offset)}, not list, row 0 and [0, 0]`);
  const last = scrollOf(r[end]!, `${what}: after 51 presses`);
  if (last.focus !== 50) failures.push(`after ${press} × 51 the list's focus is ${show(last.focus)}, not row 50`);
  if (!same(last.offset, [0, 984])) failures.push(`with ${press} focusing row 50 the offset is ${show(last.offset)}, not [0, 984]: row 50, at [1200, 1224), isn't shown whole in the viewport [${last.offset[1]}, ${last.offset[1] + 240})`);
  if (!same(last.drawn, [41, 50])) failures.push(`with ${press} focusing row 50 the drawn rows are ${show(last.drawn)}, not [41, 50]`);
  return failures;
}

export const TABS_BOX: Box = [40, 40, 320, 320];
export const BAR = 32;
export const PANE_CENTRE: Pt = [200, 216];
const PANE_BOX: Box = [40, 72, 320, 288];
export const PANES = ['p1', 'p2', 'p3', 'p4'] as const;
export type Pane = (typeof PANES)[number];
const ROLE: Record<Pane, string> = { p1: 'term_red', p2: 'term_green', p3: 'term_blue', p4: 'term_yellow' };
const ORDER: Record<Pane, string> = { p1: 'a2', p2: 'a3', p3: 'a4', p4: 'a5' };
const swatchAt = (p: Pane): Pt => [48 + 88 * PANES.indexOf(p), 380];

export function tabsDoc(tabs: Pane[], active: number, panes: Pane[]): JsonObject {
  return figure('tabs', [
    { id: 'tabs', kind: 'ui.tabs@1', name: 'Tabs', order: 'a1', params: { box: [...TABS_BOX], tabs: [...tabs], active, bar: BAR } },
    ...panes.map((p) => ({ id: p, kind: 'rect@1', name: `Pane ${p}`, order: ORDER[p], params: { box: [...PANE_BOX], paint: { fill: { role: ROLE[p] } } }, at: { pos: [0, 0, 0] } })),
    ...PANES.map((p) => ({ id: `swatch-${p}`, kind: 'rect@1', name: `Swatch ${p}`, order: `a6${PANES.indexOf(p)}`, params: { box: [swatchAt(p)[0] - 8, 372, 16, 16], paint: { fill: { role: ROLE[p] } } } })),
  ]);
}
const headerCentre = (k: number, n: number): Pt => [TABS_BOX[0] + ((k + 0.5) * TABS_BOX[2]) / n, TABS_BOX[1] + BAR / 2];

export type TabAction = { header: number; of: number } | { key: string } | { revise: { tabs: Pane[]; active: number; panes: Pane[] } };
export interface TabStep { name: string; act: TabAction | null; shown: Pane; index: number }
export const TAB_STEPS: TabStep[] = [
  { name: 'the first presentation, active 0', act: null, shown: 'p1', index: 0 },
  { name: 'a press on header 2', act: { header: 2, of: 3 }, shown: 'p3', index: 2 },
  { name: 'ArrowLeft', act: { key: 'ArrowLeft' }, shown: 'p2', index: 1 },
  { name: 'ArrowRight', act: { key: 'ArrowRight' }, shown: 'p3', index: 2 },
  { name: 'ArrowRight at the last tab', act: { key: 'ArrowRight' }, shown: 'p3', index: 2 },
  { name: 'a revision changing active to 1', act: { revise: { tabs: ['p1', 'p2', 'p3'], active: 1, panes: ['p1', 'p2', 'p3'] } }, shown: 'p2', index: 1 },
  { name: 'a revision adding tab p4', act: { revise: { tabs: ['p1', 'p2', 'p3', 'p4'], active: 1, panes: ['p1', 'p2', 'p3', 'p4'] } }, shown: 'p2', index: 1 },
  { name: 'a revision reordering the tabs to p3, p4, p1, p2', act: { revise: { tabs: ['p3', 'p4', 'p1', 'p2'], active: 1, panes: ['p1', 'p2', 'p3', 'p4'] } }, shown: 'p2', index: 3 },
  { name: 'a revision removing the shown tab p2', act: { revise: { tabs: ['p3', 'p4', 'p1'], active: 1, panes: ['p1', 'p3', 'p4'] } }, shown: 'p1', index: 2 },
  { name: 'a revision giving active -1', act: { revise: { tabs: ['p3', 'p4', 'p1'], active: -1, panes: ['p1', 'p3', 'p4'] } }, shown: 'p3', index: 0 },
  { name: 'a revision giving active 3 of 3 tabs', act: { revise: { tabs: ['p3', 'p4', 'p1'], active: 3, panes: ['p1', 'p3', 'p4'] } }, shown: 'p1', index: 2 },
];

const wordIn = (text: string, word: string): boolean => new RegExp(`(^|[^A-Za-z0-9_-])${word}([^A-Za-z0-9_-]|$)`).test(text);
const paneOfColour = (c: Rgb, swatches: Record<Pane, Rgb>): Pane | null => {
  const near = PANES.map((p) => [p, codeOff(c, swatches[p])] as const).sort((a, b) => a[1] - b[1])[0]!;
  return near[1] <= 8 ? near[0] : null;
};

export function tabsFailures(bin: string, evidence: string, planted?: Planted): string[] {
  const D = DOC(3);
  const first = tabsDoc(['p1', 'p2', 'p3'], 0, ['p1', 'p2', 'p3']);
  const view = scopeView(bin, evidence, D, first, 'the tabs');
  const s = new Script();
  s.present(D, first);
  const marks = TAB_STEPS.map((step) => {
    const a = step.act;
    if (a && 'header' in a) s.click(toPanel(view, headerCentre(a.header, a.of)));
    else if (a && 'key' in a) s.key(a.key);
    else if (a && 'revise' in a) s.present(D, tabsDoc(a.revise.tabs, a.revise.active, a.revise.panes));
    const revision = a && 'revise' in a ? s.calls.length - 1 : null;
    const scope = s.scope();
    const picture = s.view();
    const [, release] = s.click(toPanel(view, PANE_CENTRE));
    return { step, revision, scope, picture, release };
  });
  const r = runShow(bin, scenario(evidence, D, s.calls, planted), 'the tabs, step by step');
  presented(r[0]!, 'the tabs');
  const failures: string[] = [];
  for (const { step, revision, scope, picture, release } of marks) {
    const what = `after ${step.name}`;
    if (revision !== null) presented(r[revision]!, `the tabs ${what}`);
    const ui = uiOf(r[scope]!, 'tabs', 'ui.tabs@1', what);
    if (ui['shown'] !== step.shown || ui['index'] !== step.index) failures.push(`${what}: the tabs show ${show(ui['shown'])} at index ${show(ui['index'])}, not ${step.shown} at ${step.index}`);
    const im = viewImage(evidence, r[picture]!, what);
    const swatches = Object.fromEntries(PANES.map((p) => [p, pagePixel(im, swatchAt(p))])) as Record<Pane, Rgb>;
    const drawn = paneOfColour(pagePixel(im, PANE_CENTRE), swatches);
    if (drawn !== step.shown) failures.push(`${what}: the live view shows ${drawn ? `${drawn}'s fill` : `${show(pagePixel(im, PANE_CENTRE))}, no pane's fill,`} in the pane area, not the shown pane ${step.shown}'s`);
    const after = uiOf(r[release]!, 'tabs', 'ui.tabs@1', `${what}, a press in the pane area`);
    if (after['hit'] !== step.shown) failures.push(`${what}: a press in the pane area met ${show(after['hit'])}, not the shown pane ${step.shown}`);
    const selection = stateOf(r[release]!, `${what}, a press in the pane area`)['selection'];
    const selected = Array.isArray(selection) ? selection.map((x: JsonValue) => (isObject(x) || Array.isArray(x) ? JSON.stringify(x) : String(x))) : [];
    for (const p of PANES.filter((p) => p !== step.shown)) if (selected.some((x) => wordIn(x, p))) failures.push(`${what}: a press in the pane area selected ${p}, an inactive pane`);
  }
  return failures;
}
