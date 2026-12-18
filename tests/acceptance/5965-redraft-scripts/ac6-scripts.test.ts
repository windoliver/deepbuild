import { expect, it } from 'vitest';
import { TIMEOUT, build, checkoutOf, expectAMessage, openHostWithTheEngine, openedOnce, packagesIn, receiptOf } from '../5965/helpers.ts';
import { STRAY, STRAY_LINE, projectWithAStrayScriptThatDoesNotParse, projectWithAnAutoloadAGlobalClassAndAPlugin } from './projects.ts';

const host = openedOnce(openHostWithTheEngine);

it('#5965.e80465a7 a committed script that nothing loads and that doesn\'t parse fails the build at its file and line, though import and export exit 0, and delivers no package', async () => {
  const opened = await host();
  const before = packagesIn(opened.home);

  const built = await build(opened, checkoutOf(projectWithAStrayScriptThatDoesNotParse()));

  expect(built.verdict, built.told).toBe('FAIL');
  expectAMessage(built, `names ${STRAY}, line ${STRAY_LINE}`, new RegExp(`${STRAY.replace('.', '\\.')}\\D{1,12}${STRAY_LINE}\\b`));
  const receipt = receiptOf(built);
  expect(receipt.steps.map((step) => step.step)).toEqual(['import', 'export', 'scripts']);
  expect(receipt.steps.slice(0, 2)).toEqual([{ step: 'import', ended: 'exit 0' }, { step: 'export', ended: 'exit 0' }]);
  expect(receipt.package).toBeNull();
  expect(packagesIn(opened.home)).toEqual(before);
}, TIMEOUT);

it('#5965.e80465a7 a project whose scripts all parse, one naming an autoload and a global class, with an editor plug-in enabled, passes with all three steps', async () => {
  const opened = await host();

  const built = await build(opened, checkoutOf(projectWithAnAutoloadAGlobalClassAndAPlugin()));

  expect(built.verdict, built.told).toBe('PASS');
  expect(receiptOf(built).steps.map((step) => step.step)).toEqual(['import', 'export', 'scripts']);
}, TIMEOUT);
