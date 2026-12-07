import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import {
  AT, EDITED, ID, PLANTED, animatedIds, builtDeepShow, editedBetweenTwoFrames, nodeName, ranBeyondTheEdit, stillIds,
} from './helpers.mjs';

let bin;
before(() => { bin = builtDeepShow(); });

const ranFor = (frame, id) => frame.nodes.filter((n) => n.item === id && n.run === 'ran').map(nodeName);

describe(`${ID} with one item's key changed between two frames, only that item's node and the nodes that read it run on the second, as today`, () => {
  test(`${ID} on a board of ${animatedIds().length} moving rects and ${stillIds().length} still ones, a second frame at ${AT} after ${EDITED}'s fill changed runs ${EDITED}'s nodes and the nodes that read the edit, and no node of an item nothing it reads changed`, () => {
    const run = editedBetweenTwoFrames(bin);
    assert.ok(ranFor(run.after, EDITED).length > 0, `the second frame runs a node of ${EDITED}, whose key changed`);
    assert.deepEqual(ranBeyondTheEdit(run), [], 'the second frame runs no node outside the edited item and the readers of the edit, by the schedule\'s declared reads');
    const stillRan = stillIds().flatMap((id) => ranFor(run.after, id));
    assert.deepEqual(stillRan, [], 'no node of a still rect runs on the second frame');
  });

  test(`${ID} a planted module whose shared evaluation marks every item changed, started as deep-show run --planted ${PLANTED}, fails that check, naming the nodes it ran for every still rect`, () => {
    const run = editedBetweenTwoFrames(bin, ['--planted', PLANTED]);
    const named = ranBeyondTheEdit(run);
    assert.notDeepEqual(named, [], 'the planted module runs nodes outside the edited item and the readers of the edit');
    const unnamed = stillIds().filter((id) => !named.some((n) => n.endsWith(` ${id}`)));
    assert.deepEqual(unnamed, [], `the failure names a node it ran for every still rect: ${named.slice(0, 20).join(', ')}`);
  });
});
