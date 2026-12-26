import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { tempFolder } from '../5965/engine.ts';
import { TIMEOUT, checkoutOf, expectAMessage, openedOnce, packagesIn, useTempHome } from '../5965/helpers.ts';
import { PROJECT, projectWithAPlugin, smallProject, writeFiles } from '../5965/projects.ts';
import { linuxPin, onLinuxX64, placeZip, runLinuxEngine } from './engines.ts';
import { PACKAGE, buildHeard, expectNoLineDroppedUnlisted, openHostFrom, type Tapped } from './host.ts';

const host = openedOnce(async () => {
  onLinuxX64();
  const home = useTempHome();
  placeZip(home, linuxPin());
  return openHostFrom(home, PACKAGE);
});

it('#6021.2da084f0 on Linux every error line the engine prints in the sandbox during a clean build is listed as the engine\'s own, with the lane\'s reading that shows it, or fails the build', async () => {
  const opened = (await host()) as Tapped;

  const built = await buildHeard(opened, checkoutOf(smallProject()));

  expect(built.verdict, built.told).toBe('PASS');
  expectNoLineDroppedUnlisted(built);
}, TIMEOUT);

it('#6021.2da084f0 on Linux an error line the sandbox causes, a plug-in\'s save outside the run folder, fails the build naming it, and nothing is written there', async () => {
  const opened = (await host()) as Tapped;
  const outside = join(tempFolder('outside'), 'planted.tres');
  const files = projectWithAPlugin(['var kept := Resource.new()', `ResourceSaver.save(kept, "${outside}")`]);

  const bare = writeFiles(join(tempFolder('bare'), PROJECT), files);
  const tries: string[] = [];
  let ran = runLinuxEngine(['--path', bare, '--import'], bare);
  while (ran.signal && tries.push(`signal ${ran.signal}`) < 3) ran = runLinuxEngine(['--path', bare, '--import'], bare);
  if (!existsSync(outside) || ran.errors.some((line) => line.includes(outside))) {
    throw Error(`BLOCKED: outside the sandbox the pinned engine's import didn't save ${outside} cleanly (${tries.join(', ')}; exit ${String(ran.status)}): ${ran.errors.slice(0, 5).join(' | ')}`);
  }
  rmSync(outside);
  const delivered = packagesIn(opened.home);

  const built = await buildHeard(opened, checkoutOf(files));

  expect(existsSync(outside), `the engine wrote ${outside}, outside the run folder: ${built.told}`).toBe(false);
  if (!built.printed.some((line) => line.includes(outside))) throw Error(`BLOCKED: in the sandbox the refused save printed no error line naming ${outside}, so no line the sandbox causes was read: ${built.told}`);
  expect(built.verdict, built.told).toBe('FAIL');
  expectAMessage(built, `names the refused save of ${outside}`, outside);
  expectNoLineDroppedUnlisted(built);
  expect(packagesIn(opened.home)).toEqual(delivered);
}, TIMEOUT);
