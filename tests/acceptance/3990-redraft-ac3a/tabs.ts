import {
  DOC, Script, codeOff, decodePng, getEvidence, isObject, listedIn, panelPixel, runShow, scenario, show, stateOf, toPanel, viewOf,
  type JsonObject, type Planted, type Pt, type Rect, type Rgb, type View,
} from './helpers.ts';

export const PAGE: Pt = [240, 200];
export const PANEL: Rect = [0, 0, 480, 400];
export const TABS_BOX: Rect = [20, 20, 200, 160];
export const BAR = 32;
export const PANE_AREA_PRESS: Pt = [120, 116];
export const TABS_DOC = DOC(1);

export type PaneId = 'pane_a' | 'pane_b' | 'pane_c' | 'pane_d';
interface Pane { box: Rect; order: string; role: string; fill: Rgb; ownPoint: Pt }
export const PANES: Record<PaneId, Pane> = {
  pane_a: { box: [20, 52, 140, 90], order: 'c1', role: 'term_bright_red', fill: [0xfd, 0x14, 0x29], ownPoint: [50, 71] },
  pane_b: { box: [80, 52, 140, 90], order: 'c2', role: 'term_bright_green', fill: [0x0f, 0x9f, 0x66], ownPoint: [190, 71] },
  pane_c: { box: [20, 90, 140, 90], order: 'c3', role: 'term_bright_blue', fill: [0x15, 0x85, 0xf4], ownPoint: [50, 161] },
  pane_d: { box: [80, 90, 140, 90], order: 'c4', role: 'term_bright_yellow', fill: [0x8c, 0x8c, 0x13], ownPoint: [190, 161] },
};
const FILL_SLACK = 16;

export function tabsDoc(tabs: PaneId[], active: number): JsonObject {
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } },
    { id: 'tabs', kind: 'ui.tabs@1', name: 'Tabs', order: 'b0', params: { box: TABS_BOX, tabs, active, bar: BAR } },
    ...tabs.map((id): JsonObject => ({ id, kind: 'rect@1', name: id, role: 'part', order: PANES[id].order, params: { box: PANES[id].box, paint: { fill: { role: PANES[id].role } } } })),
  ];
  return {
    format: 1, id: 'tabs-walk', profile: 'figure', title: '#3990 tabs walk', description: 'The #3990 redraft acceptance tests\' tabs fixture.',
    size: PAGE, seed: 3990, camera: 'cam', transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { input: '^1' } },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
  };
}

export const headerCentre = (k: number, n: number): Pt => [TABS_BOX[0] + ((k + 0.5) * TABS_BOX[2]) / n, TABS_BOX[1] + BAR / 2];

interface Step { name: string; panes: PaneId[]; shown: PaneId; index: number; revision: number | null; scope: number; press: number; view: number }
export interface Walk { script: Script; steps: Step[] }

export function walkTabs(v: View): Walk {
  const s = new Script();
  const steps: Step[] = [];
  let panes: PaneId[] = [];
  const settle = (name: string, revision: number | null, shown: PaneId, index: number): void => {
    const scope = s.scope();
    const press = s.click(toPanel(v, PANE_AREA_PRESS))[1];
    const view = s.view();
    steps.push({ name, panes: [...panes], shown, index, revision, scope, press, view });
  };
  const revise = (name: string, tabs: PaneId[], active: number, shown: PaneId, index: number, removes: PaneId[] = []): void => {
    panes = tabs;
    settle(name, s.present(TABS_DOC, tabsDoc(tabs, active), removes), shown, index);
  };
  const header = (k: number, shown: PaneId, index: number): void => {
    s.click(toPanel(v, headerCentre(k, panes.length)));
    settle(`a press on header ${k} of ${panes.length}`, null, shown, index);
  };
  const key = (k: string, shown: PaneId, index: number): void => { s.key(k); settle(`the key ${k}`, null, shown, index); };

  revise('presented with tabs [a, b, c] and active 1', ['pane_a', 'pane_b', 'pane_c'], 1, 'pane_b', 1);
  header(2, 'pane_c', 2);
  key('ArrowLeft', 'pane_b', 1);
  key('ArrowLeft', 'pane_a', 0);
  key('ArrowLeft', 'pane_a', 0);
  key('ArrowRight', 'pane_b', 1);
  revise('a revision adding pane_d first: tabs [d, a, b, c], active 1', ['pane_d', 'pane_a', 'pane_b', 'pane_c'], 1, 'pane_b', 2);
  key('ArrowRight', 'pane_c', 3);
  key('ArrowRight', 'pane_c', 3);
  key('ArrowLeft', 'pane_b', 2);
  key('ArrowLeft', 'pane_a', 1);
  revise('a revision reordering: tabs [c, d, b, a], active 1', ['pane_c', 'pane_d', 'pane_b', 'pane_a'], 1, 'pane_a', 3);
  revise('a revision removing the shown pane_a: tabs [c, d, b], active 1', ['pane_c', 'pane_d', 'pane_b'], 1, 'pane_b', 2, ['pane_a']);
  revise('a revision with active -1', ['pane_c', 'pane_d', 'pane_b'], -1, 'pane_c', 0);
  header(1, 'pane_d', 1);
  revise('a revision with active 3 (n)', ['pane_c', 'pane_d', 'pane_b'], 3, 'pane_b', 2);
  header(0, 'pane_c', 0);
  revise('a revision with active 64', ['pane_c', 'pane_d', 'pane_b'], 64, 'pane_b', 2);
  revise('a revision with active 1', ['pane_c', 'pane_d', 'pane_b'], 1, 'pane_d', 1);
  return { script: s, steps };
}

export function tabsCamera(bin: string, evidence: string): View {
  const s = new Script();
  s.present(TABS_DOC, tabsDoc(['pane_a', 'pane_b', 'pane_c'], 1));
  const i = s.scope();
  const replies = runShow(bin, scenario(evidence, TABS_DOC, PANEL, s.calls), 'the tabs fixture presented and its scope read');
  return viewOf(stateOf(replies[i]!, 'the tabs fixture\'s scope'), 'the tabs fixture\'s scope');
}

const near = (got: Rgb, want: Rgb): boolean => codeOff(got, want) <= FILL_SLACK;
const colorName = (c: Rgb): string => {
  const pane = (Object.keys(PANES) as PaneId[]).find((id) => near(c, PANES[id].fill));
  return pane ? `${pane}'s fill` : `rgb(${c.join(', ')})`;
};

export function judgeTabsWalk(bin: string, evidence: string, v: View, planted?: Planted): string[] {
  const walk = walkTabs(v);
  const replies = runShow(bin, scenario(evidence, TABS_DOC, PANEL, walk.script.calls, planted), 'the tabs walk');
  const failures: string[] = [];
  for (const step of walk.steps) {
    const at = `after ${step.name}`;
    if (step.revision !== null) {
      const r = replies[step.revision]!;
      const errors = [...listedIn(r, 'issues'), ...listedIn(r, 'notices')].filter((i) => i['severity'] === 'error' || i['code'] === 'unknown_kind');
      if (r['outcome'] !== 'presented' || errors.length) failures.push(`${at}: the revision is refused or skips an item: outcome ${show(r['outcome'])}, issues and notices ${show(errors.map((i) => ({ code: i['code'], severity: i['severity'], ids: i['ids'] ?? null, path: i['path'] ?? null })), 600)}`);
    }
    const ui = stateOf(replies[step.scope]!, `${at}: scope`)['ui'];
    const tabs = isObject(ui) ? ui['tabs'] : undefined;
    if (!isObject(tabs)) failures.push(`${at}: state.ui.tabs is missing (state.ui ${show(ui ?? null, 300)})`);
    else {
      if (tabs['kind'] !== 'ui.tabs@1') failures.push(`${at}: state.ui.tabs.kind is ${show(tabs['kind'])}, not ui.tabs@1`);
      if (tabs['shown'] !== step.shown || tabs['index'] !== step.index) failures.push(`${at}: the tabs show ${show(tabs['shown'] ?? null)} at index ${show(tabs['index'] ?? null)}, not ${step.shown} at index ${step.index}`);
    }
    const pressed = stateOf(replies[step.press]!, `${at}: the press in the pane area`);
    const pressedUi = pressed['ui'];
    const hit = isObject(pressedUi) && isObject(pressedUi['tabs']) ? pressedUi['tabs']['hit'] : undefined;
    if (hit !== step.shown) {
      const inactive = typeof hit === 'string' && hit !== step.shown && hit in PANES;
      failures.push(`${at}: a press in the pane area hit ${show(hit ?? null)}${inactive ? ', an inactive pane,' : ','} not the shown pane ${step.shown}`);
    }
    const selection = Array.isArray(pressed['selection']) ? pressed['selection'].map(String) : [];
    for (const id of selection.filter((id) => id in PANES && id !== step.shown)) failures.push(`${at}: a press in the pane area selected ${id}, an inactive pane, not only the shown pane ${step.shown}`);
    const snap = replies[step.view]!['snapshot'];
    if (!isObject(snap) || typeof snap['sha256'] !== 'string') { failures.push(`${at}: view gave no snapshot (${show(replies[step.view], 300)})`); continue; }
    const im = decodePng(getEvidence(evidence, snap['sha256'], `${at}: view`));
    const centre = panelPixel(im, v, PANE_AREA_PRESS);
    if (!near(centre, PANES[step.shown].fill)) failures.push(`${at}: the view shows ${colorName(centre)} where every pane lies, not the shown pane ${step.shown}'s fill`);
    for (const id of step.panes) {
      const own = panelPixel(im, v, PANES[id].ownPoint);
      if (id === step.shown && !near(own, PANES[id].fill)) failures.push(`${at}: the shown pane ${id} doesn't draw at its own point: the view shows ${colorName(own)}`);
      if (id !== step.shown && near(own, PANES[id].fill)) failures.push(`${at}: the inactive pane ${id} draws at its own point while ${step.shown} is shown`);
    }
  }
  return failures;
}
