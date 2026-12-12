import { describe, expect, it } from 'vitest';
import { ALANINE_ATOMS, ALANINE_CA_ROW, ALANINE_RADII_BONDS, alaninePdb, carbonGridXyz, carbonLineXyz, type V3 } from './fixtures.ts';
import {
  AC, MOLECULE_TOOL, SCALE, TIMEOUT, atomsDiffer, bonds, elementsOf, failedCheck, importMolecule, itemNamed, jsonOutput, kept, mustBeDone, namesRow, near,
  obj, refusedKeepingNothing, rotate, scaled, show, table, world, type JsonObject,
} from './helpers.ts';

const ID = AC[3];

function ballsOff(fragment: JsonObject): string[] {
  const balls = elementsOf(itemNamed(fragment, 'atoms'), 'atoms');
  const out = balls.length === ALANINE_ATOMS.length ? [] : [`${balls.length} balls for ${ALANINE_ATOMS.length} atoms`];
  ALANINE_ATOMS.forEach((a, row) => {
    const ball = balls.find((b) => b.id === row);
    const want = scaled(a.pos, SCALE);
    if (!ball || !near(ball.pos, want)) out.push(`the ball of row ${row} (${a.name.trim()}) stands at ${show(ball?.pos ?? null)}, not ${want.join(', ')}`);
  });
  return out;
}
function sticksOff(fragment: JsonObject, rows: { a: number; b: number }[]): string[] {
  const item = itemNamed(fragment, 'bonds');
  const sticks = elementsOf(item, 'bonds');
  const of = obj(item['params'], 'bonds.params')['of'];
  const out = sticks.length === rows.length ? [] : [`${sticks.length} sticks for ${rows.length} bond rows`];
  rows.forEach(({ a, b }, row) => {
    const stick = sticks.find((s) => s.id === row);
    if (!stick) { out.push(`no stick for bond row ${row}`); return; }
    const protoId = Array.isArray(of) ? String(of[stick.proto]) : '';
    const outline = obj(itemNamed(fragment, protoId)['params'], `${protoId}.params`)['outline'];
    const ys = Array.isArray(outline) ? outline.map((p) => (Array.isArray(p) ? Number(p[1]) : NaN)) : [];
    const end = (y: number): V3 => {
      const r = rotate(stick.rot, [0, y * stick.scale[1], 0]);
      return [stick.pos[0] + r[0], stick.pos[1] + r[1], stick.pos[2] + r[2]];
    };
    const ends = [end(Math.min(...ys)), end(Math.max(...ys))];
    const [pa, pb] = [scaled(ALANINE_ATOMS[a]!.pos, SCALE), scaled(ALANINE_ATOMS[b]!.pos, SCALE)];
    const meets = (near(ends[0]!, pa) && near(ends[1]!, pb)) || (near(ends[0]!, pb) && near(ends[1]!, pa));
    if (!meets) out.push(`the stick of bond row ${row} (${a}-${b}) runs ${show(ends)}, not between ${pa.join(', ')} and ${pb.join(', ')}`);
  });
  return out;
}

describe(`${ID} alanine's element field, its fragment and the import's limits`, () => {
  it(`${ID} the PDB alanine imports CA as carbon from columns 77 to 78, lists MODEL 2 in the report, and its fragment puts each ball at its atom × 0.1 m and each stick between its atoms' centers within 1e-9 m`, async () => {
    const w = await world([MOLECULE_TOOL]);
    const o = await importMolecule(w, alaninePdb());
    mustBeDone(o, 'the alanine import');
    expect(atomsDiffer(w, o, ALANINE_ATOMS, true), 'the atoms table is the first model\'s, CA carbon').toEqual([]);
    expect(table(w, o, 'atoms').rows[ALANINE_CA_ROW], 'the CA row').toMatchObject({ element: 'C', name: 'CA', residue: 'ALA', chain: 'A' });
    const report = jsonOutput(w, o, 'report');
    expect(report['models'], 'the report lists the second MODEL and its atoms').toEqual([{ model: 2, atoms: ALANINE_ATOMS.length }]);
    const rows = bonds(w, o);
    expect(rows, 'the bonds by radii').toEqual(ALANINE_RADII_BONDS.map(([a, b]) => ({ a, b, order: 1, from: 'radii' })));
    const fragment = jsonOutput(w, o, 'fragment');
    expect(ballsOff(fragment), 'every ball where its atom stands × scale').toEqual([]);
    expect(sticksOff(fragment, rows), 'every stick from one atom center to the other').toEqual([]);
  }, TIMEOUT);

  it(`${ID} an XYZ file of 100,001 atoms is refused naming 100001 atoms, and the 33 × 33 × 33 carbon grid 1.5 Å apart is refused naming 104544 bonds, keeping nothing`, async () => {
    const w = await world([MOLECULE_TOOL]);
    const before = kept(w);
    const atoms = refusedKeepingNothing(w, await importMolecule(w, carbonLineXyz(100_001)), before, 'the 100,001-atom file');
    expect(atoms, 'the refusal names the atom count').toContain('100001');
    const grid = refusedKeepingNothing(w, await importMolecule(w, carbonGridXyz()), before, 'the carbon grid');
    expect(grid, 'the refusal names the bond count').toContain('104544');
  }, TIMEOUT);

  it(`${ID} planted element-from-name: CA becomes calcium and the import fails import.molecule, naming the atom CA at row 1`, async () => {
    const w = await world([MOLECULE_TOOL], 'element-from-name');
    const reason = failedCheck(await importMolecule(w, alaninePdb()), 'import.molecule');
    expect(/\bCA\b/.test(reason) && namesRow(reason, ALANINE_CA_ROW), `the reason names the atom CA and its row ${ALANINE_CA_ROW}: ${reason}`).toBe(true);
  }, TIMEOUT);
});
