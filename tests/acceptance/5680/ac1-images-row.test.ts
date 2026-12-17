import { describe, it } from 'vitest';
import { FULL, TIMEOUT, none, useBuilds, useChildren, useTemp } from '../549/helpers.ts';
import { AC, exportFramed, imageFailures } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();

describe(`${AC[1]} the web export of a document whose only picture is one nine_patch@1`, () => {
  it(`${AC[1]} the bundle's images lists the 64 × 64 source of the nine_patch@1 drawn at 320 × 180 with margins 10, 20, 30, 40, its level a file the bundle holds`, async () => {
    const exported = await exportFramed(builds.show(), temp, 'the plate exported to the web');
    none(imageFailures(exported, 'the plate\'s bundle'), 'the bundle\'s images against the document\'s one picture');
  }, TIMEOUT);
});
