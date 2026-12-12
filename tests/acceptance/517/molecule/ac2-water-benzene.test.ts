import { describe, expect, it } from 'vitest';
import { BENZENE_RING, WATER_ATOMS, benzeneSdf, waterXyz } from './fixtures.ts';
import { AC, MOLECULE_TOOL, TIMEOUT, atomsDiffer, bonds, failedCheck, importMolecule, mustBeDone, namesPair, world } from './helpers.ts';

const ID = AC[2];
const RING_ROWS = BENZENE_RING.map(([a, b, order]) => ({ a: Math.min(a, b) - 1, b: Math.max(a, b) - 1, order, from: 'file' }));

describe(`${ID} water bonds by covalent radii and benzene bonds from its bond block`, () => {
  it(`${ID} the XYZ water imports as 3 atoms and the 2 O-H bonds marked from radii, with no H-H bond at 1.514 Å`, async () => {
    const w = await world([MOLECULE_TOOL]);
    const o = await importMolecule(w, waterXyz());
    mustBeDone(o, 'the water import');
    expect(atomsDiffer(w, o, WATER_ATOMS, false), 'the atoms table is the file\'s O, H, H where the file puts them').toEqual([]);
    expect(bonds(w, o), 'the bonds table is O-H twice from radii').toEqual([{ a: 0, b: 1, order: 1, from: 'radii' }, { a: 0, b: 2, order: 1, from: 'radii' }]);
  }, TIMEOUT);

  it(`${ID} the Kekulé benzene SDF imports its ring's six bonds first, orders 2, 1, 2, 1, 2, 1, marked from file`, async () => {
    const w = await world([MOLECULE_TOOL]);
    const o = await importMolecule(w, benzeneSdf());
    mustBeDone(o, 'the benzene import');
    expect(bonds(w, o).slice(0, 6), 'the bond block\'s ring bonds in file order').toEqual(RING_ROWS);
  }, TIMEOUT);

  it(`${ID} planted one-cutoff-1.6: the water's hydrogens bond and the import fails import.molecule, naming the pair 1 and 2`, async () => {
    const w = await world([MOLECULE_TOOL], 'one-cutoff-1.6');
    const reason = failedCheck(await importMolecule(w, waterXyz()), 'import.molecule');
    expect(namesPair(reason, 1, 2), `the reason names the hydrogens' rows 1 and 2: ${reason}`).toBe(true);
  }, TIMEOUT);

  it(`${ID} planted radii-for-bond-block: benzene gets six single radii bonds and the import fails import.molecule, naming the first double bond 0-1`, async () => {
    const w = await world([MOLECULE_TOOL], 'radii-for-bond-block');
    const reason = failedCheck(await importMolecule(w, benzeneSdf()), 'import.molecule');
    expect(namesPair(reason, 0, 1), `the reason names the first double bond's rows 0 and 1: ${reason}`).toBe(true);
  }, TIMEOUT);
});
