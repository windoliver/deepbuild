import { describe, expect, it } from 'vitest';
import { AC, DOC, Script, binOf, fieldsOf, figure, item, play, prebuild, uiOf, useTemp, type JsonObject, type JsonValue, type Pt } from './helpers.ts';

prebuild();
const temp = useTemp();
const PAGE: Pt = [360, 720];
const TREE = 'ui.tree@1';

type Row = [string, string?];
type Step = { rows: Row[]; shown: string[]; focus: string | null } | { key: string; focus: string };
interface Options { hide_root?: boolean; wrap?: boolean }

const under = (parent: string, ids: string[]): Row[] => ids.map((id) => [id, parent]);
const numbered = (prefix: string, n: number): string[] => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
function treeDoc(rows: Row[], o: Options): JsonObject {
  const list = rows.map(([id, parent]) => (parent === undefined ? { id } : { id, parent }));
  return figure('tree', PAGE, [item('tree', TREE, 'b1', { box: [20, 20, 320, 680], rows: list, ...o })]);
}
const keys = (focus: string[], key = 'ArrowDown'): Step[] => focus.map((f) => ({ key, focus: f }));

function walk(steps: Step[], o: Options, what: string): void {
  const s = new Script();
  const at: number[] = [];
  for (const step of steps) {
    if ('rows' in step) { s.show(DOC(2), treeDoc(step.rows, o)); at.push(s.scope()); } else at.push(s.key(step.key));
  }
  const r = play(binOf(), temp(), s, [{ doc: DOC(2), size: PAGE }], what);
  const labels = steps.map((step, i) => ('rows' in step ? `revision ${steps.slice(0, i + 1).filter((x) => 'rows' in x).length}` : step.key));
  const actual = steps.map((step, i): JsonValue => ({
    step: labels[i]!,
    ...fieldsOf(uiOf(r[at[i]!]!, 'tree', TREE, `${what}, step ${i} (${labels[i]})`), 'rows' in step ? ['shown', 'focus'] : ['focus']),
  }));
  const expected = steps.map((step, i): JsonValue => ('rows' in step ? { step: labels[i]!, shown: step.shown, focus: step.focus } : { step: labels[i]!, focus: step.focus }));
  expect(actual, `${what}: the shown rows and the focused row ID at every step`).toEqual(expected);
}

const ROOT: Row = ['root'];
const C123: Row[] = [ROOT, ...under('root', ['c1', 'c2', 'c3'])];
const NESTED: Row[] = [...C123, ...under('c2', ['n1', 'n2', 'n3'])];

describe('upstream Tree "Create and remove items."', () => {
  it(`${AC[2]} rows inserted first, removed and added back at the end show in rows order, and focus follows its row ID or takes the removed row's index`, () => {
    walk([
      { rows: [ROOT, ...under('root', ['c1', 'c2'])], shown: ['root', 'c1', 'c2'], focus: null },
      { rows: [ROOT, ...under('root', ['c3', 'c1', 'c2'])], shown: ['root', 'c3', 'c1', 'c2'], focus: null },
      ...keys(['root', 'c3']),
      { rows: [ROOT, ...under('root', ['c1', 'c2'])], shown: ['root', 'c1', 'c2'], focus: 'c1' },
      { rows: [ROOT, ...under('root', ['c1', 'c2', 'c3', 'c4'])], shown: ['root', 'c1', 'c2', 'c3', 'c4'], focus: 'c1' },
      { key: 'End', focus: 'c4' },
    ], {}, 'Create and remove items');
  });
});

describe('upstream Tree "Clear items."', () => {
  it(`${AC[2]} clearing the root's ten children leaves the root shown and moves focus from the last child to it`, () => {
    const ten = numbered('c', 10);
    walk([
      { rows: [ROOT, ...under('root', ten)], shown: ['root', ...ten], focus: null },
      { key: 'ArrowDown', focus: 'root' },
      { key: 'End', focus: 'c9' },
      { rows: [ROOT], shown: ['root'], focus: 'root' },
    ], {}, 'Clear items');
  });
});

describe('upstream Tree "Get last item."', () => {
  it(`${AC[2]} End reaches the last of ten children, then the last of ten rows nested under it`, () => {
    const ten = numbered('c', 10);
    const nested = numbered('n', 10);
    walk([
      { rows: [ROOT, ...under('root', ten)], shown: ['root', ...ten], focus: null },
      { key: 'ArrowDown', focus: 'root' },
      { key: 'End', focus: 'c9' },
      { rows: [ROOT, ...under('root', ten), ...under('c9', nested)], shown: ['root', ...ten, ...nested], focus: 'c9' },
      { key: 'End', focus: 'n9' },
    ], {}, 'Get last item');
  });
});

describe('upstream Tree "Get last item after removal."', () => {
  it(`${AC[2]} removing the focused last row focuses the new last row, and adding it back makes End reach it again`, () => {
    const two: Row[] = [ROOT, ...under('root', ['c1', 'c2'])];
    walk([
      { rows: two, shown: ['root', 'c1', 'c2'], focus: null },
      { key: 'ArrowDown', focus: 'root' },
      { key: 'End', focus: 'c2' },
      { rows: [ROOT, ['c1', 'root']], shown: ['root', 'c1'], focus: 'c1' },
      { rows: two, shown: ['root', 'c1', 'c2'], focus: 'c1' },
      { key: 'End', focus: 'c2' },
    ], {}, 'Get last item after removal');
  });
});

describe('upstream Tree "Previous and Next items."', () => {
  it(`${AC[2]} with wrap false and the root shown, Down and Up walk the shown rows depth first and stop at the ends`, () => {
    walk([
      { rows: C123, shown: ['root', 'c1', 'c2', 'c3'], focus: null },
      { key: 'ArrowDown', focus: 'root' },
      { key: 'ArrowUp', focus: 'root' },
      ...keys(['c1', 'c2', 'c3', 'c3']),
      ...keys(['c2', 'c1', 'root'], 'ArrowUp'),
      { rows: NESTED, shown: ['root', 'c1', 'c2', 'n1', 'n2', 'n3', 'c3'], focus: 'root' },
      ...keys(['c1', 'c2', 'n1', 'n2', 'n3', 'c3', 'c3']),
      ...keys(['n3', 'n2', 'n1', 'c2'], 'ArrowUp'),
    ], { wrap: false }, 'Previous and Next items');
  });
});

describe('upstream Tree "Previous and Next items with hide root."', () => {
  it(`${AC[2]} with wrap false and hide_root true, the first child has no previous row and the last no next`, () => {
    walk([
      { rows: C123, shown: ['c1', 'c2', 'c3'], focus: null },
      { key: 'ArrowDown', focus: 'c1' },
      { key: 'ArrowUp', focus: 'c1' },
      ...keys(['c2', 'c3', 'c3']),
      ...keys(['c2', 'c1'], 'ArrowUp'),
    ], { wrap: false, hide_root: true }, 'Previous and Next items with hide root');
  });
});

describe('upstream Tree "Previous and Next items wrapping."', () => {
  it(`${AC[2]} with wrap true and the root shown, Down past the last row reaches the root and Up from the root the last row, nested rows included`, () => {
    walk([
      { rows: C123, shown: ['root', 'c1', 'c2', 'c3'], focus: null },
      { key: 'ArrowDown', focus: 'root' },
      { key: 'ArrowUp', focus: 'c3' },
      ...keys(['root', 'c1', 'c2', 'c3']),
      { rows: NESTED, shown: ['root', 'c1', 'c2', 'n1', 'n2', 'n3', 'c3'], focus: 'c3' },
      { key: 'ArrowUp', focus: 'n3' },
      ...keys(['c3', 'root', 'c1', 'c2', 'n1', 'n2']),
      ...keys(['n1', 'c2'], 'ArrowUp'),
    ], { wrap: true }, 'Previous and Next items wrapping');
  });
});

describe('upstream Tree "Previous and Next items wrapping with hide root."', () => {
  it(`${AC[2]} with wrap true and hide_root true, Down past the last child reaches the first child and Up from the first the last`, () => {
    walk([
      { rows: C123, shown: ['c1', 'c2', 'c3'], focus: null },
      { key: 'ArrowDown', focus: 'c1' },
      { key: 'ArrowUp', focus: 'c3' },
      ...keys(['c1', 'c2', 'c3', 'c1']),
      ...keys(['c3', 'c2'], 'ArrowUp'),
    ], { wrap: true, hide_root: true }, 'Previous and Next items wrapping with hide root');
  });
});
