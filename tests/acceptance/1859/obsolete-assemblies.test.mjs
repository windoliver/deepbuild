import assert from 'node:assert/strict';
import test from 'node:test';
import { check, shown } from './helpers.mjs';

// Untagged: a regression guard that the obsolete AC2 refusal was not added (README.md, AC2). It counts toward no criterion.
function figure(id, assemblies) {
  return {
    format: 1, id, profile: 'figure', title: 'A rig', description: 'A figure with one assembly, taken apart upward.',
    size: [640, 360], layers: { main: { writer: 'agent-a', title: 'Main', order: 'a1' } }, items: {}, assemblies,
  };
}

test('a document with one entry in assemblies raises nothing at assemblies or under it, and with assemblies: {} checks clean', { timeout: 3_600_000 }, () => {
  const [one, empty] = check([
    figure('rig-one', { rig: { parent: null, at: { pos: [0, 0, 0] }, apart: [0, 0.4, 0], order: 0, value: 0 } }),
    figure('rig-none', {}),
  ]);
  const under = (r) => r.issues.filter((i) => i.path === 'assemblies' || i.path.startsWith('assemblies/'));
  assert.deepEqual(under(one), [], `one assembly raises nothing at assemblies: ${shown(one.issues)}`);
  assert.deepEqual(empty.issues, [], `assemblies: {} checks clean: ${shown(empty.issues)}`);
  assert.equal(empty.ok, true);
});
