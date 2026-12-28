import { expect, it } from 'vitest';
import { TIMEOUT, build, checkoutOf, expectAMessage, openHostWithTheEngine, openedOnce, packagesIn, receiptOf } from './helpers.ts';
import { CRASHES, NEVER_RETURNS, projectWithAPlugin } from './projects.ts';

const HANG_DEADLINE = 180_000;
const host = openedOnce(openHostWithTheEngine);

it('#5965.e1398248 a plug-in that never returns during import reads INCONCLUSIVE at the deadline, with import run once and nothing after it', async () => {
  const opened = await host();
  const built = await build(opened, checkoutOf(projectWithAPlugin(NEVER_RETURNS)), HANG_DEADLINE);

  expect(built.verdict, built.told).toBe('INCONCLUSIVE');
  expectAMessage(built, 'names the import step and the deadline', /\bimport\b/, /\bdeadline\b/);
  const receipt = receiptOf(built);
  expect(receipt.steps).toEqual([{ step: 'import', ended: 'deadline' }]);
  expect(receipt.package).toBeNull();
  expect([built.imports, built.exports], 'the engine\'s import and export starts').toEqual([1, 0]);
  expect(packagesIn(opened.home)).toEqual([]);
}, TIMEOUT);

it('#5965.e1398248 a plug-in that crashes the engine during import reads INCONCLUSIVE with the signal, with import run once and nothing after it', async () => {
  const opened = await host();
  const built = await build(opened, checkoutOf(projectWithAPlugin(CRASHES)));

  expect(built.verdict, built.told).toBe('INCONCLUSIVE');
  const receipt = receiptOf(built);
  expect(receipt.steps).toEqual([{ step: 'import', ended: expect.stringMatching(/^signal SIG[A-Z]+$/) }]);
  expectAMessage(built, 'names the import step and the signal', /\bimport\b/, receipt.steps[0]!.ended.slice('signal '.length));
  expect(receipt.package).toBeNull();
  expect([built.imports, built.exports], 'the engine\'s import and export starts').toEqual([1, 0]);
  expect(packagesIn(opened.home)).toEqual([]);
}, TIMEOUT);
