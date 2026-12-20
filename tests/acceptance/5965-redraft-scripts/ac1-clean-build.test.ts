import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { pinnedEngine, runPackageAlone } from '../5965/engine.ts';
import { TIMEOUT, build, buildsFolder, checkoutOf, openHostWithTheEngine, packagesIn, projectInputs, receiptOf } from '../5965/helpers.ts';
import { PRESET, PRINTED, PROJECT, hashesOf, sha256, smallProject } from '../5965/projects.ts';

it('#5965.fd4b8913 a project with no import cache builds: its receipt lists import, export and scripts, each exit 0, and every file, its package runs alone, and the checkout is untouched', async () => {
  const opened = await openHostWithTheEngine();
  const checkout = checkoutOf(smallProject());
  const before = hashesOf(checkout);
  const inputs = projectInputs(checkout);

  const built = await build(opened, checkout);

  expect(built.verdict, built.told).toBe('PASS');
  expect(hashesOf(checkout), 'every file of the checkout is as it was, and none is added').toEqual(before);
  const receipt = receiptOf(built);
  expect(receipt.engine.sha256).toBe(pinnedEngine().sha256);
  expect(receipt.engine.version).toMatch(/^4\.5[.-]stable/);
  expect([receipt.project, receipt.preset]).toEqual([PROJECT, PRESET]);
  expect(receipt.inputs).toEqual(inputs);
  expect(receipt.steps).toEqual([
    { step: 'import', ended: 'exit 0' },
    { step: 'export', ended: 'exit 0' },
    { step: 'scripts', ended: 'exit 0' },
  ]);
  expect(receipt.package, 'the receipt names a package').not.toBeNull();
  const name = `${receipt.package!.sha256}.pck`;
  expect(packagesIn(opened.home)).toEqual([name]);
  const bytes = readFileSync(join(buildsFolder(opened.home), name));
  expect([sha256(bytes), bytes.length]).toEqual([receipt.package!.sha256, receipt.package!.bytes]);
  const ran = runPackageAlone(join(buildsFolder(opened.home), name));
  expect(ran.stdout.split('\n'), ran.output).toContain(PRINTED);
}, TIMEOUT);
