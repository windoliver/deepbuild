import { describe, it } from 'vitest';
import { failsNaming, none, useDir, useGpu } from '../../423/helpers.ts';
import { matrixTurnGlb } from './fixtures.ts';
import { AC, TIMEOUT, admittedMesh, idsOf, probeOne, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function armFailures(planted?: Planted): string[] {
  const ids = idsOf(admittedMesh(probeOne(gpu(), dir(), matrixTurnGlb(), 'the turned node', planted), 'the turned node'), 'the turned node');
  const arm = ids.find((r) => r.node === 1);
  if (!arm) return [`the probe lists no import ID for node 1, the child arm: ${JSON.stringify(ids)}`];
  const at = arm.world.slice(12, 15);
  const off = Math.hypot(at[0]! - 1, at[1]! - 2, at[2]! - 2);
  return off <= 1e-9 ? [] : [`node ${arm.id} (node 1, the child of the matrix node turn) stands at (${at.join(', ')}) m, not (1, 2, 2) m`];
}

describe(`${AC[7]} a node's column-major matrix places its child`, () => {
  it(`${AC[7]} a 90° turn about +Y with translation (1, 2, 3) m puts the child at (1, 0, 0) m at (1, 2, 2) m within 1e-9`, () => {
    none(armFailures(), 'the child of the column-major matrix stands at (1, 2, 2) m');
  }, TIMEOUT);

  it(`${AC[7]} a planted importer that reads the matrix row-major fails, naming the node`, () => {
    failsNaming(armFailures('matrix_row_major'), ['turn/arm'], 'the turned node under matrix_row_major');
  }, TIMEOUT);
});
