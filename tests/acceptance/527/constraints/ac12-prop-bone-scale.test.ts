import { describe, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, heldChannel, marker, none, propFailures, requireMetal, rigged, sceneDoc, useBin, useDir, type JsonObject, type PropCase, type Rigged } from './helpers.ts';
import { HOLDER, type V3 } from './reference.ts';

const ITEM = 'cup';
const held: JsonObject = { owner: ITEM, kind: 'child_of', parent: 'figure#hand' };
const halfway: JsonObject = { owner: ITEM, kind: 'copy', what: 'location', target: 'goal', space: 'world', influence: 0.5 };

const caseOf = (rig: Rigged, name: string, constraints: JsonObject, want: V3): PropCase => ({
  name, want,
  doc: sceneDoc({
    id: `prop-scale-527-${name.replace(/\W+/g, '-')}`, title: `A cup held on a scaled hand: ${name}`, rig, fps: 10,
    items: { [ITEM]: marker([1, 0, 0]), goal: marker([5, 4, 0]) },
    channels: { turn: heldChannel('items/figure#hand/at/rot', [0, 0, 90]), stretch: heldChannel('items/figure#hand/at/scale', [2, 1, 1]) },
    constraints,
  }),
});

describe(AC[12], () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const scaled = (rig: Rigged): PropCase => caseOf(rig, 'child_of under the bone scale', { hold: held }, [1, 4, 0]);
  const copied = (rig: Rigged): PropCase => caseOf(rig, 'child_of, then a world copy at influence 0.5', { hold: held, follow: halfway }, [3, 4, 0]);
  const failures = (cases: ((rig: Rigged) => PropCase)[], planted?: string): string[] => {
    const rig = rigged(dir(), 'figure', HOLDER, 'a hand bone at (1, 2, 0)');
    return propFailures(gpu(), dir(), rig, ITEM, cases.map((c) => c(rig)), planted);
  };

  it(`${AC[12]} with the hand's scale channel at (2, 1, 1) the cup reads (1, 4, 0) m and a world copy toward (5, 4, 0) at influence 0.5 then reads (3, 4, 0) m, each within 1e-6 m; the twin that scales after it rotates and the twin that takes the world target in the bone's space each fail naming the cup`, () => {
    requireMetal();
    none(failures([scaled, copied]), 'the cup takes the bone world × T·R·S and a world copy reads the world');
    failsNaming(failures([scaled], 'prop_scales_after_rotating'), [ITEM], 'prop_scales_after_rotating');
    failsNaming(failures([copied], 'copy_target_in_bone_space'), [ITEM], 'copy_target_in_bone_space');
  }, TIMEOUT);
});
