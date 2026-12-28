import { describe, test } from 'vitest';
import { AC2, TIMEOUT, drawToggleCases, judgeToggleCases, none, useDeepShow, useTemp } from './helpers.ts';

const CRITERION = 'A toggle\'s value is written where it binds in a panel\'s `view`, in `eval` with `pixels: true`, and in an export, and the three draw the same frame for the same value. One test holds this on a 3D document and a 2D one.';

describe(`${AC2} (AC2): ${CRITERION}`, () => {
  const deepShow = useDeepShow();
  const temp = useTemp();

  test(`${AC2} (AC2): a document-class toggle bound to two items' visible, turned off and on by Tab and Enter in its panel, draws in view, in eval with pixels: true and in a PNG still export the frame of the document with that value written at both paths, the three alike, on a 3D room and a 2D sheet`, () => {
    const bin = deepShow();
    const failures = (['3D', '2D'] as const).flatMap((dimension) => judgeToggleCases(dimension, drawToggleCases(bin, temp(), dimension)));
    none(failures, 'the toggle\'s value is written where it binds on every surface, and the surfaces agree');
  }, TIMEOUT);
});
