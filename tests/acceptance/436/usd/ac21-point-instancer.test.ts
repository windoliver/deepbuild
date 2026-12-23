import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TIMEOUT, none, useBuild, useFolders } from '../../1938/helpers.ts';
import { nodesOf } from '../../434/motion/helpers.ts';
import { AC, CRATES, STAGE, children, cratesDocument, exportDocument, failsNaming, isObject, meshesUnder, nodeNamed, receiptOf, reimport, writtenBytes, type Planted } from './helpers.ts';

const show = useBuild();
const folder = useFolders();

function exportCrates(planted?: Planted) {
  const store = folder();
  const layer = join(store, STAGE.crates);
  return { e: exportDocument(show(), store, cratesDocument(), { outputs: { layer: { profile: 'usd', file: layer, format: 'usda' } } }, planted), layer };
}

describe(`${AC[21]} an instancer exports as one PointInstancer`, () => {
  it(`${AC[21]} the instancer of 1,000 crates re-imports from its .usda as one PointInstancer named crates whose 1,000 indices all draw one mesh, and the stage holds fewer than 1,000 meshes`, () => {
    const { e, layer } = exportCrates();
    receiptOf(e, 'the crates');
    const { glb, report } = reimport(writtenBytes(layer), STAGE.crates);
    const rowsOf = (n: number): number[] => children(glb, n).filter((c) => { const x = nodesOf(glb)[c]!['extras']; return isObject(x) && typeof x['instance'] === 'number'; });
    const instancers = nodeNamed(glb, 'crates').filter((n) => rowsOf(n).length > 0);
    expect(instancers.length, 'the re-import holds one PointInstancer named crates, the instancer\'s ID').toBe(1);
    const rows = rowsOf(instancers[0]!);
    const failures: string[] = [];
    const indices = new Set(rows.map((c) => (nodesOf(glb)[c]!['extras'] as { instance: number }).instance));
    if (rows.length !== CRATES || indices.size !== CRATES) failures.push(`crates re-imports as a PointInstancer of ${rows.length} rows over ${indices.size} indices, not ${CRATES}`);
    const drawn = new Set(rows.flatMap((c) => meshesUnder(glb, c)));
    if (drawn.size !== 1) failures.push(`the ${rows.length} rows draw ${drawn.size} meshes, not one prototype's`);
    if (!(Number(report['meshes']) < CRATES)) failures.push(`the stage re-imports as ${String(report['meshes'])} meshes`);
    none(failures, `${AC[21]}: the crates`);
  }, TIMEOUT);

  it(`${AC[21]} a planted writer that flattens the instancer into meshes fails, naming the instancer`, () => {
    failsNaming(exportCrates('usd_flattens_instancer').e, 'the crates under usd_flattens_instancer', [/(?<![\w.-])crates(?![\w-])/]);
  }, TIMEOUT);
});
