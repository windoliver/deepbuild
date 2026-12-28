import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { KEY, TRUST, trustGraph } from './fixtures.ts';
import { AC, listedAt, nodeAt, play, type Trace, type Use } from './helpers.ts';
import type { Act } from './programs.ts';

prebuild(() => { logicBin(); });

const FIRST = 10, PROMISE = 20, NEXT = 30, DOUBT = 35, STEPS = 40;
const ACTS: Act[] = [
  { step: 0, do: 'talk', node: 0 }, { step: FIRST, do: 'advance' }, { step: PROMISE, do: 'choose', i: 0 }, { step: NEXT, do: 'advance' }, { step: DOUBT, do: 'set', value: TRUST, to: 0 },
];
interface Listing { node: number; step: number; choices: number[] }
const WANTED: Listing[] = [
  { node: 1, step: FIRST, choices: [KEY.promise, KEY.refuse] },
  { node: 3, step: NEXT, choices: [KEY.onward, KEY.waver, KEY.trusted] },
  { node: 3, step: DOUBT, choices: [KEY.onward, KEY.waver, KEY.trusted] },
];
const listingFaults = (t: Trace): { node: number; step: number; listed: number[] }[] => WANTED
  .map((w) => ({ w, node: nodeAt(t, w.step), listed: listedAt(t, w.step) }))
  .filter(({ w, node, listed }) => node !== w.node || JSON.stringify(listed) !== JSON.stringify(w.choices))
  .map(({ w, listed }) => ({ node: w.node, step: w.step, listed }));
const talk = (use: Use): Trace => play([{ graph: trustGraph(), acts: ACTS, steps: STEPS, use }], `the 12-node talk on ${use}`)[0]!;

describe(`${AC[1]} a talk lists the choices whose conditions hold when their node is entered`, () => {
  it(`${AC[1]} with trust at 1 the first choice node lists 2 of 3, taking "promise" sets trust to 2 and opens objective 3 at that step, and the next choice node lists all 3 whatever trust does later`, () => {
    expect([trustGraph().nodes.length, trustGraph().objectives[3]!.source], 'the fixture has 12 nodes, and objective 3\'s source is speaker 2').toEqual([12, { speaker: 2 }]);
    const t = talk('reference');
    expect(listingFaults(t), 'no node lists a choice too many or too few').toEqual([]);
    expect([t.values[PROMISE - 1]![TRUST], t.values[PROMISE]![TRUST]], 'trust before the step "promise" is taken, and at it').toEqual([1, 2]);
    expect([t.objectives[PROMISE - 1]!.slice(0, 4), t.objectives[PROMISE]!.slice(0, 4)], 'the objectives before that step, and at it').toEqual([[0, 0, 0, 0], [0, 0, 0, 1]]);
    expect(t.journal[PROMISE]!.slice(0, 2), 'the journal lists objective 3 at that step').toEqual([3, -1]);
  }, TIMEOUT);

  it(`${AC[1]} a planted library that reads every condition when the talk starts lists 2 at the next choice node and fails, naming the node and the step`, () => {
    expect(listingFaults(talk('readsAtStart'))[0], 'the first fault names node 3 and the step it is entered').toEqual({ node: 3, step: NEXT, listed: [KEY.onward, KEY.waver] });
  }, TIMEOUT);
});
