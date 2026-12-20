import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { TIMEOUT, buildsFolder, checkoutOf, expectAMessage, openedOnce, packagesIn, projectInputs, receiptOf, useTempHome } from '../5965/helpers.ts';
import { PRESET, PRINTED, PROJECT, hashesOf, sha256, smallProject } from '../5965/projects.ts';
import { linuxPin, macPin, onLinuxX64, placeZip, runPackageAloneOnLinux, zipName } from './engines.ts';
import { PACKAGE, buildHeard, openHostFrom, plantedPin, type Heard, type Tapped } from './host.ts';

const host = openedOnce(async () => {
  onLinuxX64();
  const home = useTempHome();
  placeZip(home, linuxPin());
  return openHostFrom(home, PACKAGE);
});

it('#6021.3e1c0fb0 on Linux x86_64 the clean build passes with the receipt macOS gives, but for the Linux zip\'s SHA-256, and its package is the bytes the engine\'s export wrote', async () => {
  const opened = (await host()) as Tapped;
  const checkout = checkoutOf(smallProject());
  const before = hashesOf(checkout);
  const inputs = projectInputs(checkout);

  const built = await buildHeard(opened, checkout);

  expect(built.verdict, built.told).toBe('PASS');
  expect(hashesOf(checkout), 'every file of the checkout is as it was, and none is added').toEqual(before);
  const receipt = receiptOf(built);
  expect(Object.keys(receipt)).toEqual(['engine', 'project', 'preset', 'inputs', 'steps', 'package']);
  expect(receipt.engine).toEqual({ version: '4.5-stable', sha256: linuxPin().sha256 });
  expect([receipt.project, receipt.preset]).toEqual([PROJECT, PRESET]);
  expect(receipt.inputs).toEqual(inputs);
  expect(receipt.steps).toEqual([{ step: 'import', ended: 'exit 0' }, { step: 'export', ended: 'exit 0' }, { step: 'scripts', ended: 'exit 0' }]);
  expect(built.exported.length, 'the engine\'s export wrote one package').toBe(1);
  expect(receipt.package, 'the receipt names the package the engine\'s export wrote').toEqual({ sha256: sha256(built.exported[0]!), bytes: built.exported[0]!.length });
  const name = `${receipt.package!.sha256}.pck`;
  expect(packagesIn(opened.home)).toEqual([name]);
  expect(sha256(readFileSync(join(buildsFolder(opened.home), name)))).toBe(receipt.package!.sha256);
  const ran = runPackageAloneOnLinux(join(buildsFolder(opened.home), name));
  expect(ran.stdout.split('\n'), ran.output).toContain(PRINTED);
}, TIMEOUT);

function expectBlockedNamingBoth(opened: Tapped, built: Heard): void {
  expect(built.verdict, built.told).toBe('BLOCKED');
  expectAMessage(built, `names the platform, Linux x86_64, and the zip the pin names, ${zipName(macPin())}`, /linux/i, /x86[_-]?64|\bx64\b/i, zipName(macPin()));
  expect([built.imports, built.exports], 'the engine\'s import and export starts').toEqual([0, 0]);
  expect(packagesIn(opened.home)).toEqual([]);
}

it('#6021.3e1c0fb0 on Linux x86_64 a planted pin that names the macOS zip, with only the Linux zip fetched, is BLOCKED naming Linux x86_64 and the macOS zip, and no step runs', async () => {
  onLinuxX64();
  const home = useTempHome();
  placeZip(home, linuxPin());
  const opened = await openHostFrom(home, plantedPin(linuxPin(), macPin()));
  expectBlockedNamingBoth(opened, await buildHeard(opened, checkoutOf(smallProject())));
}, TIMEOUT);

it('#6021.3e1c0fb0 on Linux x86_64 a planted pin that names the macOS zip, with that zip fetched too, is BLOCKED naming Linux x86_64 and the macOS zip, and no step runs', async () => {
  onLinuxX64();
  const home = useTempHome();
  placeZip(home, linuxPin());
  placeZip(home, macPin());
  const opened = await openHostFrom(home, plantedPin(linuxPin(), macPin()));
  expectBlockedNamingBoth(opened, await buildHeard(opened, checkoutOf(smallProject())));
}, TIMEOUT);
