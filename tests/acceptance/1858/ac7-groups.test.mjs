import assert from 'node:assert/strict';
import test from 'node:test';
import { AC, checkWithModules, envelope, probe, refusedAt, shown } from './helpers.mjs';

function flowParams(groups) {
  const node = (id, group) => ({ id, w: 64, h: 32, group });
  return {
    graph: {
      nodes: [node('plan', 'early'), node('build', 'early'), node('test', 'late'), node('ship', 'late')],
      edges: [{ id: 'e1', a: 'plan', b: 'build' }, { id: 'e2', a: 'build', b: 'test' }, { id: 'e3', a: 'test', b: 'ship' }],
    },
    layout: { algo: 'layered', seed: 388, spacing: { rank: 48 } },
    groups,
  };
}

function board(id, groups) {
  return envelope(id, {
    profile: 'board',
    requires: { modules: { graph: '^1' } },
    items: { flow: { id: 'flow', kind: 'graph@1', layer: 'main', name: 'Flow', order: 'a0', params: flowParams(groups) } },
  });
}

test(`${AC.ac7} a graph@1 item with groups "boxes" is refused out_of_range naming items/flow/params/groups`, { timeout: 3_600_000 }, () => {
  const [boxes, box] = checkWithModules([board('closed-groups-boxes', 'boxes'), board('closed-groups-box', 'box')]);
  assert.deepEqual(refusedAt(box, 'items/flow/params/groups').at, [], `groups "box" raises nothing at items/flow/params/groups: ${shown(box.issues)}`);
  const { hit } = refusedAt(boxes, 'items/flow/params/groups', 'out_of_range');
  assert.ok(hit, `groups: "boxes" is refused out_of_range at items/flow/params/groups; the check returned ${shown(boxes.issues)}`);
  assert.equal(boxes.ok, false, 'a refused document does not check clean');
});

test(`${AC.ac7} a graph@1 item with groups "none" checks with nothing at its groups and lays out its nodes without group boxes`, { timeout: 3_600_000 }, () => {
  const [none] = checkWithModules([board('closed-groups-none', 'none')]);
  assert.deepEqual(refusedAt(none, 'items/flow/params/groups').at, [], `groups "none" raises nothing at items/flow/params/groups: ${shown(none.issues)}`);
  const boxed = probe('graph', { params: flowParams('box') });
  assert.deepEqual(boxed.groups, ['early', 'late'], `with groups "box" the same graph draws its two groups' boxes: ${shown(boxed)}`);
  const laid = probe('graph', { params: flowParams('none') });
  assert.deepEqual(laid.nodes.sort(), ['build', 'plan', 'ship', 'test'], `with groups "none" every node is laid out: ${shown(laid)}`);
  assert.deepEqual(laid.groups, [], `with groups "none" no group box is drawn: ${shown(laid.groups)}`);
});
