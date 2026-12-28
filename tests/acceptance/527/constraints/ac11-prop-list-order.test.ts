import { describe, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, heldChannel, marker, none, propFailures, requireMetal, rigged, sceneDoc, useBin, useDir, type JsonObject, type PropCase, type Rigged } from './helpers.ts';
import { HOLDER, type V3 } from './reference.ts';

const ITEM = 'cup';
const held: JsonObject = { owner: ITEM, kind: 'child_of', parent: 'figure#hand' };
const copied: JsonObject = { owner: ITEM, kind: 'copy', what: 'location', target: 'goal', space: 'world' };
const limited: JsonObject = { owner: ITEM, kind: 'limit', what: 'location', bounds: [[-100, 3], null, null], space: 'world' };

const caseOf = (rig: Rigged, name: string, constraints: JsonObject, want: V3): PropCase => ({
  name, want,
  doc: sceneDoc({
    id: `prop-order-527-${name.replace(/\W+/g, '-')}`, title: `A cup held on a hand: ${name}`, rig, fps: 10,
    items: { [ITEM]: marker([1, 0, 0]), goal: marker([4, 5, 0]) },
    channels: { turn: heldChannel('items/figure#hand/at/rot', [0, 0, 90]) },
    constraints,
  }),
});

describe(AC[11], () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const failures = (planted?: string): string[] => {
    const rig = rigged(dir(), 'figure', HOLDER, 'a hand bone at (1, 2, 0)');
    return propFailures(gpu(), dir(), rig, ITEM, [
      caseOf(rig, 'child_of alone', { hold: held }, [1, 3, 0]),
      caseOf(rig, 'child_of, copy then limit', { hold: held, follow: copied, clamp: limited }, [3, 5, 0]),
      caseOf(rig, 'child_of, limit then copy', { hold: held, clamp: limited, follow: copied }, [4, 5, 0]),
    ], planted);
  };

  it(`${AC[11]} a cup held by child_of at (1, 0, 0) in the space of a bone at (1, 2, 0) turned +90° about z reads (1, 3, 0) m, then (3, 5, 0) m with a world copy toward (4, 5, 0) followed by a world limit of x to 3 m, and (4, 5, 0) m with the two in the other order, each within 1e-6 m; the twin that sorts constraints by kind fails naming the cup`, () => {
    requireMetal();
    none(failures(), 'the cup follows the hand and its constraints apply in list order');
    failsNaming(failures('constraints_sorted_by_kind'), [ITEM], 'constraints_sorted_by_kind');
  }, TIMEOUT);
});
