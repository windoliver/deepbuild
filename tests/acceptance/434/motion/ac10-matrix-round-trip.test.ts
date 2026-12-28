import { describe, expect, it } from 'vitest';
import { TIMEOUT, useBuild, useFolders } from '../../1938/helpers.ts';
import { none, useDir, useGpu } from '../../423/helpers.ts';
import { matrixTurnGlb } from '../../435/import/fixtures.ts';
import { admittedMesh, idsOf, probeOne } from '../../435/import/helpers.ts';
import { AC, CC0, exportScene, exportedBytes, keepAsset, plantedFailsNaming, type Planted, type Scene } from './helpers.ts';

const show = useBuild();
const gpu = useGpu();
const folder = useFolders();
const dir = useDir();
const ITEM = 'matrixed';

function matrixScene(store: string): Scene {
  const sha = keepAsset(store, matrixTurnGlb());
  return {
    name: 'matrix-fixture',
    items: { [ITEM]: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } } },
    assets: { [ITEM]: { sha256: sha, kind: 'mesh', license: CC0 } },
  };
}
function exportMatrixFixture(planted?: Planted) {
  const store = folder();
  return exportScene(show(), store, matrixScene(store), {}, planted);
}

describe(`${AC[10]} #435's matrix fixture keeps its child through import, export and re-import`, () => {
  it(`${AC[10]} the child of the column-major 90° turn about +Y with translation (1, 2, 3) m re-imports at (1, 2, 2) m`, () => {
    const bytes = exportedBytes(exportMatrixFixture(), 'the matrix fixture');
    const rows = idsOf(admittedMesh(probeOne(gpu(), dir(), bytes, 'the re-exported matrix fixture'), 'the re-exported matrix fixture'), 'the re-exported matrix fixture');
    const meshed = rows.filter((r) => r.mesh !== null);
    expect(meshed.length, `the re-import holds one mesh node, the fixture's child: ${JSON.stringify(rows).slice(0, 1500)}`).toBe(1);
    const at = meshed[0]!.world.slice(12, 15);
    const off = Math.hypot(at[0]! - 1, at[1]! - 2, at[2]! - 2);
    none(off <= 1e-6 ? [] : [`${meshed[0]!.id} (the fixture's child) re-imports at (${at.join(', ')}) m, ${off} m from (1, 2, 2) m`], 'the child keeps its place through the round trip');
  }, TIMEOUT);

  it(`${AC[10]} a planted exporter that writes the turn's quaternion as wxyz fails asset.roundtrip, naming the turned node`, () => {
    plantedFailsNaming(exportMatrixFixture('quaternion_wxyz'), 'the matrix fixture under quaternion_wxyz', 'roundtrip.transform', ['turn']);
  }, TIMEOUT);
});
