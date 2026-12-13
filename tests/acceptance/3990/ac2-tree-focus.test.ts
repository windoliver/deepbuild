import { describe, it } from 'vitest';
import { AC, DOC, Script, TIMEOUT, arr, binOf, figure, none, prebuild, presented, runShow, same, scenario, show, str, uiOf, useTemp, type JsonObject } from './helpers.ts';

prebuild();
const temp = useTemp();

type Row = [string, string | null];
const FULL: Row[] = [['root', null], ['a', 'root'], ['a1', 'a'], ['a2', 'a'], ['b', 'root'], ['b1', 'b'], ['b2', 'b'], ['c', 'root']];
const REMOVED: Row[] = [['root', null], ['a', 'root'], ['a1', 'a'], ['a2', 'a'], ['c', 'root']];
const REORDERED: Row[] = [['root', null], ['c', 'root'], ['a', 'root'], ['a1', 'a'], ['a2', 'a']];

const treeDoc = (rows: Row[], hideRoot: boolean): JsonObject => figure(`tree-${hideRoot ? 'hidden-root' : 'shown-root'}`, [{
  id: 'tree', kind: 'ui.tree@1', name: 'Tree', order: 'a1',
  params: { box: [40, 40, 240, 320], rows: rows.map(([id, parent]) => ({ id, ...(parent ? { parent } : {}), label: `Row ${id}` })), hide_root: hideRoot },
}]);

type Act = { key: string } | { rows: Row[]; as: string };
interface Step { act: Act; focus: string; shown: string[] }

const SHOWN_ROOT: Step[] = [
  { act: { key: 'ArrowDown' }, focus: 'root', shown: ['root', 'a', 'a1', 'a2', 'b', 'b1', 'b2', 'c'] },
  { act: { key: 'ArrowUp' }, focus: 'c', shown: ['root', 'a', 'a1', 'a2', 'b', 'b1', 'b2', 'c'] },
  { act: { key: 'ArrowDown' }, focus: 'root', shown: ['root', 'a', 'a1', 'a2', 'b', 'b1', 'b2', 'c'] },
  { act: { key: 'ArrowDown' }, focus: 'a', shown: ['root', 'a', 'a1', 'a2', 'b', 'b1', 'b2', 'c'] },
  { act: { key: 'ArrowLeft' }, focus: 'a', shown: ['root', 'a', 'b', 'b1', 'b2', 'c'] },
  { act: { key: 'ArrowDown' }, focus: 'b', shown: ['root', 'a', 'b', 'b1', 'b2', 'c'] },
  { act: { key: 'ArrowLeft' }, focus: 'b', shown: ['root', 'a', 'b', 'c'] },
  { act: { key: 'ArrowRight' }, focus: 'b', shown: ['root', 'a', 'b', 'b1', 'b2', 'c'] },
  { act: { key: 'ArrowRight' }, focus: 'b1', shown: ['root', 'a', 'b', 'b1', 'b2', 'c'] },
  { act: { key: 'ArrowDown' }, focus: 'b2', shown: ['root', 'a', 'b', 'b1', 'b2', 'c'] },
  { act: { key: 'ArrowLeft' }, focus: 'b', shown: ['root', 'a', 'b', 'b1', 'b2', 'c'] },
  { act: { rows: REMOVED, as: 'a revision removing b, b1 and b2' }, focus: 'c', shown: ['root', 'a', 'c'] },
  { act: { rows: REORDERED, as: 'a revision moving c before a' }, focus: 'c', shown: ['root', 'c', 'a'] },
  { act: { key: 'ArrowDown' }, focus: 'a', shown: ['root', 'c', 'a'] },
  { act: { key: 'ArrowDown' }, focus: 'root', shown: ['root', 'c', 'a'] },
  { act: { key: 'ArrowUp' }, focus: 'a', shown: ['root', 'c', 'a'] },
  { act: { key: 'ArrowRight' }, focus: 'a', shown: ['root', 'c', 'a', 'a1', 'a2'] },
  { act: { key: 'End' }, focus: 'a2', shown: ['root', 'c', 'a', 'a1', 'a2'] },
  { act: { key: 'ArrowDown' }, focus: 'root', shown: ['root', 'c', 'a', 'a1', 'a2'] },
];

const HIDDEN_ROOT: Step[] = [
  { act: { key: 'ArrowDown' }, focus: 'a', shown: ['a', 'a1', 'a2', 'b', 'b1', 'b2', 'c'] },
  { act: { key: 'ArrowUp' }, focus: 'c', shown: ['a', 'a1', 'a2', 'b', 'b1', 'b2', 'c'] },
  { act: { key: 'ArrowDown' }, focus: 'a', shown: ['a', 'a1', 'a2', 'b', 'b1', 'b2', 'c'] },
  { act: { key: 'ArrowLeft' }, focus: 'a', shown: ['a', 'b', 'b1', 'b2', 'c'] },
  { act: { key: 'ArrowDown' }, focus: 'b', shown: ['a', 'b', 'b1', 'b2', 'c'] },
  { act: { key: 'ArrowLeft' }, focus: 'b', shown: ['a', 'b', 'c'] },
  { act: { key: 'ArrowRight' }, focus: 'b', shown: ['a', 'b', 'b1', 'b2', 'c'] },
  { act: { key: 'ArrowRight' }, focus: 'b1', shown: ['a', 'b', 'b1', 'b2', 'c'] },
  { act: { key: 'ArrowDown' }, focus: 'b2', shown: ['a', 'b', 'b1', 'b2', 'c'] },
  { act: { key: 'ArrowLeft' }, focus: 'b', shown: ['a', 'b', 'b1', 'b2', 'c'] },
  { act: { rows: REMOVED, as: 'a revision removing b, b1 and b2' }, focus: 'c', shown: ['a', 'c'] },
  { act: { rows: REORDERED, as: 'a revision moving c before a' }, focus: 'c', shown: ['c', 'a'] },
  { act: { key: 'ArrowDown' }, focus: 'a', shown: ['c', 'a'] },
  { act: { key: 'ArrowDown' }, focus: 'c', shown: ['c', 'a'] },
  { act: { key: 'ArrowUp' }, focus: 'a', shown: ['c', 'a'] },
  { act: { key: 'ArrowRight' }, focus: 'a', shown: ['c', 'a', 'a1', 'a2'] },
  { act: { key: 'End' }, focus: 'a2', shown: ['c', 'a', 'a1', 'a2'] },
  { act: { key: 'ArrowDown' }, focus: 'c', shown: ['c', 'a', 'a1', 'a2'] },
];

function treeFailures(hideRoot: boolean, steps: Step[]): string[] {
  const bin = binOf();
  const D = DOC(hideRoot ? 6 : 5);
  const s = new Script();
  s.present(D, treeDoc(FULL, hideRoot));
  const start = s.scope();
  const marks = steps.map((step) => {
    const revision = 'rows' in step.act ? s.present(D, treeDoc(step.act.rows, hideRoot)) : null;
    if ('key' in step.act) s.key(step.act.key);
    return { step, revision, scope: s.scope() };
  });
  const r = runShow(bin, scenario(temp(), D, s.calls), `the tree with hide_root ${hideRoot}`);
  presented(r[0]!, `the tree with hide_root ${hideRoot}`);
  const failures: string[] = [];
  const first = uiOf(r[start]!, 'tree', 'ui.tree@1', 'the tree at the start');
  if (first['focus'] !== null) failures.push(`at the start the tree's focus is ${show(first['focus'])}, not null`);
  marks.forEach(({ step, revision, scope }, k) => {
    const name = `step ${k + 1}, ${'key' in step.act ? step.act.key : step.act.as}`;
    if (revision !== null) presented(r[revision]!, `the tree after ${name}`);
    const ui = uiOf(r[scope]!, 'tree', 'ui.tree@1', `after ${name}`);
    const shown = arr(ui['shown'], `after ${name}: tree.shown`).map((x, i) => str(x, `after ${name}: tree.shown[${i}]`));
    if (ui['focus'] !== step.focus) failures.push(`after ${name} the focused row is ${show(ui['focus'])}, not ${step.focus}`);
    if (!same(shown, step.shown)) failures.push(`after ${name} the shown rows are ${show(shown)}, not ${show(step.shown)}`);
  });
  return failures;
}

describe(`${AC[2]} a 3-level ui.tree@1`, () => {
  it(`${AC[2]} with hide_root false, expand, collapse, remove, reorder and wrapping next and previous focus the expected row on every step`, () => {
    none(treeFailures(false, SHOWN_ROOT), 'the tree with hide_root false');
  }, TIMEOUT);

  it(`${AC[2]} with hide_root true, expand, collapse, remove, reorder and wrapping next and previous focus the expected row on every step`, () => {
    none(treeFailures(true, HIDDEN_ROOT), 'the tree with hide_root true');
  }, TIMEOUT);
});
