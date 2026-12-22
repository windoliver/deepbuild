import { describe, expect, it } from 'vitest';
import { none, useBuild, useFolders } from '../../1938/helpers.ts';
import { TIMEOUT } from '../../434/export/helpers.ts';
import { AC22, OUTPUTS, exportBlock, statedFailures, type OutputName } from './helpers.ts';

const show = useBuild();
const folder = useFolders();

describe(`${AC22} each output's receipt names its up axis and unit`, () => {
  it(`${AC22} the glTF, USD, USDZ and 3MF receipts name the axis and unit their files declare, and the STL, OBJ and PLY ones say "not stated" with the assumed values that stand the block at its own height`, () => {
    const out = folder();
    const names = Object.keys(OUTPUTS) as OutputName[];
    const reply = exportBlock(show(), out, names);
    expect(reply['outcome'], `the block is exported: ${JSON.stringify(reply).slice(0, 3000)}`).toBe('exported');
    none(statedFailures(reply, out, names), `${AC22}: the block's receipts`);
  }, TIMEOUT);

  it.each([
    { planted: 'receipt_omits_up_axis', says: /\bup(\b|_|axis)/i },
    { planted: 'receipt_omits_unit', says: /\bunit/i },
  ])(`${AC22} the planted $planted fails, naming each file whose receipt lacks it`, ({ planted, says }) => {
    const out = folder();
    const names: OutputName[] = ['plain', 'slicer_mesh'];
    const failures = statedFailures(exportBlock(show(), out, names, planted), out, names);
    const named = names.map((name) => OUTPUTS[name].file).filter((file) => failures.some((f) => f.includes(file) && says.test(f)));
    expect(named, `${planted}: the failures are ${JSON.stringify(failures)}`).toEqual(['block.glb', 'block.stl']);
  }, TIMEOUT);
});
