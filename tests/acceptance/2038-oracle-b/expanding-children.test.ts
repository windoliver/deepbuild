import { describe, it } from 'vitest';
import { failsNaming, none, useDir, useShow } from '../433/helpers.ts';
import { FIRST, PLANTED, SECOND, SLOW, admissionProblems, heightProblems, layOut, sourceLine, type Stage } from './helpers.ts';

const bin = useShow();
const dir = useDir();

const TOLERANCE = 0.01;
const EXPAND = 'SIZE_EXPAND_FILL';

const ONE_EXPANDS: Stage = {
  title: 'one child expands beside a sibling with no height',
  first: { size_flags_vertical: EXPAND },
  second: {},
  want: { first: { x: 0, y: 0, height: 100 }, second: { x: 0, y: 100, height: 0 } },
};
const BESIDE_TWENTY: Stage = {
  title: 'one child expands beside a sibling 20 u tall',
  first: { size_flags_vertical: EXPAND },
  second: { size: [0, 20] },
  want: { first: { x: 0, y: 0, height: 80 }, second: { x: 0, y: 80, height: 20 } },
};
const BOTH_EXPAND: Stage = {
  title: 'both children expand',
  first: { size_flags_vertical: EXPAND },
  second: { size_flags_vertical: EXPAND },
  want: { first: { x: 0, y: 0, height: 50 }, second: { x: 0, y: 50, height: 50 } },
};
const STAGES = [ONE_EXPANDS, BESIDE_TWENTY, BOTH_EXPAND];

describe('#2038.f45c7be2 the upstream VBoxContainer expanding-children case, run on our column word', () => {
  it('#2038.f45c7be2 in a 100 u VBoxContainer with separation 0, the Control flagged SIZE_EXPAND_FILL is 100 u tall beside a sibling of no height, 80 u beside one 20 u tall at y 80, and two flagged ones are 50 u each', () => {
    const seen = layOut(bin(), dir(), STAGES);
    none(seen.flatMap(admissionProblems), `the three documents check with the pack in their packs (${sourceLine})`);
    none(seen.flatMap((s) => heightProblems(s, TOLERANCE)), `the leftover-height rule of ${sourceLine}`);
  }, SLOW);

  it('#2038.f45c7be2 the planted scene2d_expand_dropped is accepted and leaves the flagged Control at its hug height, failing the same comparison and naming child_control_1', () => {
    const seen = layOut(bin(), dir(), [ONE_EXPANDS, BESIDE_TWENTY], PLANTED);
    none(seen.flatMap(admissionProblems), 'the twin accepts SIZE_EXPAND_FILL: both documents check');
    for (const s of seen) failsNaming(heightProblems(s, TOLERANCE).filter((p) => p.includes(' u tall, not ')), [FIRST, s.stage.title], `the planted ${PLANTED}`);
    none(heightProblems(seen[1]!, TOLERANCE).filter((p) => p.includes(`${SECOND} is `)), 'the twin keeps the 20 u sibling at its height');
  }, SLOW);
});
