import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import test from 'node:test';
import { plantedReplica, replica, root, runReplica } from './helpers.mjs';

const COVERS = ['panel', 'canvas'];

function layersUnder(binary, cover, plant) {
  const args = ['--view', 'needs-you', '--cover', cover];
  const ran = runReplica(binary, args, { plant });
  assert.equal(ran.status, 0, `deep-replica ${args.join(' ')} exited ${ran.status}: ${ran.stderr.slice(-800)}`);
  const layers = ran.read('layers.json');
  assert.ok(layers, `deep-replica wrote no layers.json: ${ran.stderr.slice(-400)}`);
  return layers;
}

function cardFindings({ layers, hits }) {
  const card = layers.find((layer) => layer.kind === 'card');
  assert.ok(card, `no card layer among ${JSON.stringify(layers.map((layer) => layer.kind))}`);
  const others = layers.filter((layer) => layer.kind === 'panel' || layer.kind === 'canvas');
  assert.ok(others.length > 0, 'the covered page composes no panel or canvas layer');
  const findings = others.filter((layer) => !(card.band > layer.band)).map((layer) => `${layer.kind} ${layer.id} sits in band ${layer.band}, not under the card's ${card.band}`);
  assert.ok(hits.length >= 5, `layers.json holds ${hits.length} hits on the card`);
  findings.push(...hits.filter((hit) => hit.layer !== card.id).map((hit) => `the top layer at ${hit.at} is ${hit.layer}, not the card`));
  return findings;
}

for (const cover of COVERS) {
  test(`#4382 AC4 a ${cover} layer composed over the Needs you page sits in a band strictly under the question card, and the card is on top at its centre and corners`, () => {
    assert.deepEqual(cardFindings(layersUnder(replica(), cover)), []);
  });
}

test('#4382 AC4 planted: a panel layer that overrides the question card\'s z-band fails', () => {
  const findings = cardFindings(layersUnder(plantedReplica(), 'panel', 'panel-over-card-band'));
  assert.ok(findings.length > 0, 'a panel that took the card\'s band read as sitting under the card');
});

test('#4382 AC4 the replica\'s 1,000-row list exposes every row with its stable element id and its AXIndex, the same in two runs', () => {
  const snapshotOf = () => {
    const ran = runReplica(replica(), ['--view', 'sidebar', '--rows', '1000']);
    assert.equal(ran.status, 0, `deep-replica --view sidebar --rows 1000 exited ${ran.status}: ${ran.stderr.slice(-800)}`);
    const snapshot = ran.read(join('snapshots', 'sidebar.json'));
    assert.ok(snapshot, 'deep-replica wrote no snapshots/sidebar.json');
    const rows = [];
    const walk = (node) => { if (node.role === 'row') rows.push(node); (node.children ?? []).forEach(walk); };
    walk(snapshot.tree);
    return rows;
  };
  const first = snapshotOf();
  assert.ok(first.length > 0, 'the snapshot holds no row');
  const unnamed = first.filter((row) => typeof row.id !== 'string' || row.id === '');
  assert.deepEqual(unnamed.map((row) => row.name), [], 'rows without a stable element id');
  assert.equal(new Set(first.map((row) => row.id)).size, first.length, 'two rows share an element id');
  const indices = first.map((row) => row.ax_index);
  assert.ok(indices.every(Number.isInteger), `a row has no AXIndex: ${JSON.stringify(indices.slice(0, 10))}`);
  assert.deepEqual(indices, [...indices].sort((a, b) => a - b), 'AXIndex doesn\'t follow row order');
  assert.equal(new Set(indices).size, indices.length, 'two rows share an AXIndex');
  assert.deepEqual(snapshotOf().map((row) => [row.id, row.ax_index]), first.map((row) => [row.id, row.ax_index]), 'a second run gave other ids or indices');
});

test('#4382 AC4 the #339 card-input suite, unchanged, passes on the new shell', () => {
  const ran = spawnSync(process.execPath, ['--test', join(root, 'tests', 'acceptance', '339', 'spike.test.mjs')], { cwd: root, encoding: 'utf8', timeout: 1_800_000, maxBuffer: 1024 ** 3 });
  assert.equal(ran.status, 0, `tests/acceptance/339/spike.test.mjs exited ${ran.status}: ${ran.stdout.slice(-1200)}`);
});
