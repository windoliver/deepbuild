import { describe, it } from 'vitest';
import {
  AC, Script, TIMEOUT, binOf, codeOff, failsNaming, isObject, issueCodes, none, pagePixel, prebuild, runShow, scenario, show,
  toPanel, useTemp, viewImage, viewOf, type JsonObject, type JsonValue, type Pt, type Rgb, type View,
} from './helpers.ts';

prebuild();
const temp = useTemp();

const D = '01JB3990D00000000000000001';
const PAGE: Pt = [256, 256];
const BOX = [16, 16, 192, 192];
const BAR = 32;
const PANE_BOX = [16, 48, 192, 160];
const IN_PANES: Pt = [112, 128];
const PANES = ['pane_a', 'pane_b', 'pane_c', 'pane_d'] as const;
type Pane = (typeof PANES)[number];
const FILL: Record<Pane, string> = { pane_a: 'ink', pane_b: 'muted', pane_c: 'focus', pane_d: 'session_readout' };
const STACK: Record<Pane, string> = { pane_a: 'a2', pane_b: 'a3', pane_c: 'a4', pane_d: 'a5' };
const swatchCentre = (p: Pane): Pt => [36 + 48 * PANES.indexOf(p), 232];
const headerCentre = (k: number, n: number): Pt => [BOX[0]! + ((k + 0.5) * BOX[2]!) / n, BOX[1]! + BAR / 2];

function tabsDoc(tabs: Pane[], active: number, panes: Pane[]): JsonObject {
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } },
    { id: 'tabs', kind: 'ui.tabs@1', name: 'Tabs', order: 'a1', params: { box: BOX, tabs, active, bar: BAR } },
    ...panes.map((p) => ({ id: p, kind: 'rect@1', name: `Pane ${p}`, order: STACK[p], params: { box: PANE_BOX, paint: { fill: { role: FILL[p] } } } })),
    ...PANES.map((p) => {
      const [x, y] = swatchCentre(p);
      return { id: `swatch_${p}`, kind: 'rect@1', name: `Swatch of ${p}`, order: 'a6', params: { box: [x - 20, y - 16, 40, 32], paint: { fill: { role: FILL[p] } } } };
    }),
  ];
  return {
    format: 1, id: 'tabs-panes', profile: 'figure', title: '#3990 tab panes', description: 'A ui.tabs@1 container over rect@1 panes stacked on one pane area.',
    size: PAGE, seed: 3990, camera: 'cam', transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { input: '^1' } },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
  };
}

const ABC: Pane[] = ['pane_a', 'pane_b', 'pane_c'];
interface Step { name: string; act: (s: Script, v: View) => number; shown: Pane; index: number }
const STEPS: Step[] = [
  { name: 'the first presentation of tabs [pane_a, pane_b, pane_c] with active 0', act: (s) => s.present(D, tabsDoc(ABC, 0, ABC)), shown: 'pane_a', index: 0 },
  { name: 'a press on header 2', act: (s, v) => s.click(toPanel(v, headerCentre(2, 3)))[1], shown: 'pane_c', index: 2 },
  { name: 'ArrowLeft with the tabs focused', act: (s) => s.key('ArrowLeft'), shown: 'pane_b', index: 1 },
  { name: 'ArrowLeft again', act: (s) => s.key('ArrowLeft'), shown: 'pane_a', index: 0 },
  { name: 'a revision changing active to 2', act: (s) => s.present(D, tabsDoc(ABC, 2, ABC)), shown: 'pane_c', index: 2 },
  { name: 'a revision with active -1', act: (s) => s.present(D, tabsDoc(ABC, -1, ABC)), shown: 'pane_a', index: 0 },
  { name: 'a revision with active 3, the tab count', act: (s) => s.present(D, tabsDoc(ABC, 3, ABC)), shown: 'pane_c', index: 2 },
  { name: 'a revision adding pane_d as the first tab', act: (s) => s.present(D, tabsDoc(['pane_d', ...ABC], 3, [...ABC, 'pane_d'])), shown: 'pane_c', index: 3 },
  { name: 'a revision reordering the tabs to [pane_c, pane_d, pane_a, pane_b]', act: (s) => s.present(D, tabsDoc(['pane_c', 'pane_d', 'pane_a', 'pane_b'], 3, [...ABC, 'pane_d'])), shown: 'pane_c', index: 0 },
  { name: 'a revision removing the shown pane_c', act: (s) => s.present(D, tabsDoc(['pane_d', 'pane_a', 'pane_b'], 3, ['pane_a', 'pane_b', 'pane_d']), ['pane_c']), shown: 'pane_d', index: 0 },
  { name: 'a revision with active 64, past the last of 3 tabs', act: (s) => s.present(D, tabsDoc(['pane_d', 'pane_a', 'pane_b'], 64, ['pane_a', 'pane_b', 'pane_d'])), shown: 'pane_b', index: 2 },
];

function firstView(bin: string, ev: string): View {
  const s = new Script();
  STEPS[0]!.act(s, { target: [0, 0], width: 1, rect: [0, 0, 1, 1] });
  const i = s.scope();
  const r = runShow(bin, scenario(ev, D, s.calls), 'the fixture presented and its scope read');
  return viewOf(r[i]!['state'] as JsonObject, 'the first scope');
}

const tabsState = (reply: JsonObject): JsonValue | undefined => {
  const state = reply['state'];
  const ui = isObject(state) ? state['ui'] : undefined;
  return isObject(ui) ? ui['tabs'] : undefined;
};

function judge(planted?: string): string[] {
  const ev = temp();
  const bin = binOf();
  const v = firstView(bin, ev);
  const s = new Script();
  const marks = STEPS.map((step) => {
    const act = step.act(s, v);
    const look = s.scope();
    const pic = s.view();
    s.wait(1000);
    const [, up] = s.click(toPanel(v, IN_PANES));
    return { step, act, look, pic, up };
  });
  const r = runShow(bin, scenario(ev, D, s.calls, planted), `AC3 the tabs fixture${planted ? ` (planted ${planted})` : ''}`);
  const failures: string[] = [];
  let swatches: Record<Pane, Rgb> | null = null;
  for (const { step, act, look, pic, up } of marks) {
    const at = step.name;
    const acted = r[act]!;
    if (s.calls[act]!['call'] === 'deep_show') {
      const errors = issueCodes(acted).filter((i) => i.severity === 'error');
      if (acted['outcome'] !== 'presented' || errors.length) failures.push(`${at}: the revision is ${show(acted['outcome'])}, its issues ${show(issueCodes(acted))}`);
    }
    if (!isObject(r[look]!['state'])) {
      failures.push(`${at}: deep-show stops answering the scope: ${show(r[look], 600)}`);
      continue;
    }
    const tabs = tabsState(r[look]!);
    if (!isObject(tabs) || tabs['kind'] !== 'ui.tabs@1') {
      failures.push(`${at}: state.ui.tabs is ${show(tabs)}, not a ui.tabs@1 state (state.ui ${show((r[look]!['state'] as JsonObject)['ui'])})`);
    } else if (tabs['shown'] !== step.shown || tabs['index'] !== step.index) {
      failures.push(`${at}: the tabs show ${show(tabs['shown'])} at index ${show(tabs['index'])}, not ${step.shown} at ${step.index}`);
    }

    const im = viewImage(ev, r[pic]!, `${at}: the live view`);
    if (!swatches) {
      swatches = Object.fromEntries(PANES.map((p) => [p, pagePixel(im, PAGE, swatchCentre(p))])) as Record<Pane, Rgb>;
      for (const [i, p] of PANES.entries()) for (const q of PANES.slice(i + 1)) {
        if (codeOff(swatches[p], swatches[q]) <= 40) failures.push(`the fixture's fills of ${p} (${FILL[p]}) and ${q} (${FILL[q]}) draw ${show(swatches[p])} and ${show(swatches[q])}, too close to tell apart`);
      }
    }
    const seen = pagePixel(im, PAGE, IN_PANES);
    const nearest = [...PANES].sort((a, b) => codeOff(seen, swatches![a]) - codeOff(seen, swatches![b]))[0]!;
    if (codeOff(seen, swatches[step.shown]) > 6) {
      const which = codeOff(seen, swatches[nearest]) <= 6 ? `the fill of ${nearest}, which isn't the shown pane` : 'no pane\'s fill: no pane shows';
      failures.push(`${at}: the live view shows ${show(seen)} in the pane area at (${IN_PANES.join(', ')}), ${which}, not ${step.shown}'s ${show(swatches[step.shown])}`);
    }

    const pressed = r[up]!;
    const after = tabsState(pressed);
    const hit = isObject(after) ? after['hit'] : undefined;
    const inactive = PANES.filter((p) => p !== step.shown);
    if (hit !== step.shown) {
      const wrong = typeof hit === 'string' && (inactive as string[]).includes(hit) ? `: it meets the inactive pane ${hit}` : '';
      failures.push(`${at}: a press in the pane area at (${IN_PANES.join(', ')}) gives state.ui.tabs.hit ${show(hit)}, not the shown pane ${step.shown}${wrong}`);
    }
    const state = isObject(pressed['state']) ? pressed['state'] : {};
    const reached = [...(Array.isArray(state['selection']) ? state['selection'] : []), state['hover'] ?? null].filter((x): x is string => typeof x === 'string' && (inactive as string[]).includes(x));
    if (reached.length) failures.push(`${at}: a press in the pane area at (${IN_PANES.join(', ')}) meets the inactive pane ${reached[0]} through the scope (selection ${show(state['selection'])}, hover ${show(state['hover'])})`);
  }
  return failures;
}

describe(`${AC[3]} a ui.tabs@1 container over stacked rect@1 panes keeps exactly one pane shown and pressed through add, remove, reorder, switching and out-of-range active`, () => {
  it(`${AC[3]} after each revision, header press, key and out-of-range active, exactly one pane shows, deep-show still answers and a press in the pane area meets only the shown pane`, () => {
    none(judge(), 'the tabs fixture');
  }, TIMEOUT);

  it(`${AC[4]} planted ui_tabs_hit_inactive_panes lets a press in the pane area meet an inactive pane, and criterion 3's judgement fails it, naming that pane`, () => {
    failsNaming(judge('ui_tabs_hit_inactive_panes'), /meets the inactive pane pane_[a-d]/, 'the tabs fixture under ui_tabs_hit_inactive_panes');
  }, TIMEOUT);
});
