import assert from 'node:assert/strict';
import test from 'node:test';
import { AC3, catalogComponents, examplePanel, firstTree, holdsKind, writePanel } from './panels.mjs';

test(`${AC3} every catalog name renders in light and dark, its tree holding a node of its kind`, async () => {
  const failures = [];
  const components = catalogComponents();
  for (const { name, example } of components) {
    for (const theme of ['light', 'dark']) {
      try {
        const tree = await firstTree(writePanel(examplePanel(name, example)), ['--theme', theme]);
        if (!holdsKind(tree, name)) failures.push(`${name} in ${theme}: its tree holds no ${name} node: ${JSON.stringify(tree)}`);
      } catch (error) {
        if (/^BLOCKED/.test(error.message)) throw error;
        failures.push(`${name} in ${theme}: ${error.message}`);
      }
    }
  }
  assert.deepEqual(failures, [], `${failures.length} of ${components.length * 2} draws don't render:\n${failures.join('\n')}`);
});

test(`${AC3} planted: a panel that draws a plain div where the catalog name goes fails the render judge, naming it`, async () => {
  const [{ name }] = catalogComponents();
  const tree = await firstTree(writePanel(examplePanel(name, 'div().child("stand-in")')), ['--theme', 'light']);
  assert.equal(holdsKind(tree, name), false, `the judge found a ${name} node in a panel that draws none: ${JSON.stringify(tree)}`);
});
