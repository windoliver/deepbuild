import { describe, it } from 'vitest';
import { FULL, TIMEOUT, failsNaming, useBuilds, useChildren, useTemp } from '../549/helpers.ts';
import { AC, PLANTED, exportFramed, imageFailures } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();

describe(`${AC[3]} a planted export whose gate reads image@1 alone`, () => {
  it(`${AC[3]} ${PLANTED}'s bundle of the same document fails criterion 1's check on the missing images row`, async () => {
    const exported = await exportFramed(builds.show(), temp, 'the plate exported to the web', PLANTED);
    failsNaming(imageFailures(exported, 'the planted bundle'), [/images has no row for the plate's picture/, new RegExp(exported.asset)], PLANTED);
  }, TIMEOUT);
});
