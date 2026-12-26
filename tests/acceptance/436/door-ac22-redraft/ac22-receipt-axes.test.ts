import { describe, it } from 'vitest';
import { none, useBuild, useFolders } from '../../1938/helpers.ts';
import { receiptOf } from '../../434/export/helpers.ts';
import { AC22, OUTPUTS, TIMEOUT, brief, exportDoor, isObject, issuesOf, rowFailures } from './helpers.ts';

const show = useBuild();
const folder = useFolders();

const TWINS = [
  { planted: 'usdc_receipt_without_up', file: 'door.usdc', code: 'receipt.no_up', field: 'up axis' },
  { planted: 'stl_receipt_without_unit', file: 'door.stl', code: 'receipt.no_unit', field: 'unit' },
] as const;

describe(`${AC22} each output's receipt names its up axis and unit, or "not stated" with the assumed values`, () => {
  it(`${AC22} the door's glTF, USDA, USDC, USDZ, 3MF, STL, OBJ and PLY outputs each name the up axis and unit their file declares, or "not stated" beside assumed values that read the door 2.0 m tall`, () => {
    const dir = folder();
    const receipt = receiptOf(exportDoor(show(), dir), 'the door');
    const rows = isObject(receipt['outputs']) ? receipt['outputs'] : {};
    const failures = OUTPUTS.flatMap((o) => rowFailures(dir, o, rows[o.name]));
    none(failures, `${AC22}: the door's receipt`);
  }, TIMEOUT);

  for (const twin of TWINS) {
    it(`${AC22} a planted export whose ${twin.file} receipt names no ${twin.field} fails, naming ${twin.file}`, () => {
      const reply = exportDoor(show(), folder(), twin.planted);
      const failures: string[] = [];
      if (reply['outcome'] !== 'failed') failures.push(`${twin.planted} is ${brief(reply['outcome'])}, not failed: ${brief(reply, 2000)}`);
      if (!issuesOf(reply).some((i) => i.code === twin.code && JSON.stringify(i.raw).includes(twin.file))) failures.push(`${twin.planted} raises no ${twin.code} issue naming ${twin.file}: ${brief(reply['issues'] ?? null)}`);
      none(failures, `${AC22}: the planted ${twin.planted}`);
    }, TIMEOUT);
  }
});
