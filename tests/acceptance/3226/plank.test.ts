import { describe, it } from 'vitest';
import { TIMEOUT, UNBALANCED, audited, distanceFailures, none, passFailures, plankOnBlocks, sceneCheck, useBuild, useFolders } from './helpers.ts';

const ID = '#3226.b445d5ed';
const bin = useBuild();
const folder = useFolders();

describe(`${ID} a plank on blocks`, () => {
  it(`${ID} a plank across two blocks passes with its centre between them`, () => {
    const row = audited(bin(), folder(), { doc: plankOnBlocks(true, 0), check: sceneCheck() }, 'the plank on two blocks');
    none(passFailures(row, 'the scene audit of the plank on two blocks'), 'the plank across two blocks passes');
  }, TIMEOUT);

  it(`${ID} with one block removed and its centre 0.3 m past the other it fails as unbalanced, naming 0.3 m`, () => {
    const row = audited(bin(), folder(), { doc: plankOnBlocks(false, -0.4), check: sceneCheck() }, 'the plank on one block');
    none(distanceFailures(row, UNBALANCED, ['block-left', 'plank'], 0.3, 1e-9, 'the scene audit of the plank 0.3 m past its one block'), 'the plank on one block fails, naming 0.3 m');
  }, TIMEOUT);
});
