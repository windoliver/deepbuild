import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { AC1, baseTrees, copied, firstDifference, firstTree, PANELS, RECORD, REPO, SLOTS, TREES, wrongImports } from './panels.mjs';

test(`${AC1} all 12 panels and the guide's sample import only @deepbuild/panel`, () => {
  const panels = readdirSync(join(REPO, 'crates/deep-app/panels')).filter((name) => existsSync(join(REPO, 'crates/deep-app/panels', name, 'main.js')));
  assert.deepEqual(panels.sort(), [...PANELS].sort(), 'the 12 panels are the ones the base has');
  const wrong = TREES.flatMap(([name, dir]) => wrongImports(name, join(REPO, dir)));
  assert.deepEqual(wrong, [], wrong.join('\n'));
});

test(`${AC1} planted: a panel whose script imports "gpui-kit" fails the import check, naming its file and line`, () => {
  const dir = copied('crates/deep-app/panels/338-tab', (text) => text.replace('from "@deepbuild/panel";', 'from "@deepbuild/panel";\nimport { Icon } from "gpui-kit";'));
  const wrong = wrongImports('338-tab', dir);
  assert.ok(wrong.some((line) => /main\.js:\d+ imports "gpui-kit"/.test(line)), `no finding names main.js and its line: ${JSON.stringify(wrong)}`);
});

test(`${AC1} each one's panel tree holds the merge base's kinds and texts, node for node`, async () => {
  const base = baseTrees();
  const differ = [];
  for (const [name, dir] of TREES) {
    let tree;
    try { tree = await firstTree(copied(dir)); } catch (error) { if (/^BLOCKED/.test(error.message)) throw error; differ.push(`${name}: no tree: ${error.message}`); continue; }
    const found = firstDifference(base[name], tree);
    if (found) differ.push(`${name}: ${found}`);
  }
  assert.deepEqual(differ, [], differ.join('\n'));
});

test(`${AC1} the view each panel registers in a slot holds the merge base's kinds and texts, node for node`, async () => {
  const base = baseTrees();
  const differ = [];
  for (const [name, slot] of SLOTS) {
    let tree;
    try { tree = await firstTree(copied(`crates/deep-app/panels/${name}`), ['--slot', slot, '--record', join(REPO, RECORD)]); } catch (error) { if (/^BLOCKED/.test(error.message)) throw error; differ.push(`${name}.${slot}: no tree: ${error.message}`); continue; }
    const found = firstDifference(base[`${name}.${slot}`], tree);
    if (found) differ.push(`${name}.${slot}: ${found}`);
  }
  assert.deepEqual(differ, [], differ.join('\n'));
});

test(`${AC1} planted: a panel whose text changed fails the tree comparison, naming the node`, async () => {
  const dir = copied('crates/deep-app/panels/338-tab', (text) => text.replace('"script tab"', '"script tabs"'));
  const found = firstDifference(baseTrees()['338-tab.tab'], await firstTree(dir, ['--slot', 'tab', '--record', join(REPO, RECORD)]));
  assert.match(String(found), /script tabs/, `the comparison passed a changed text: ${found}`);
});
