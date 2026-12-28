import { expect, it } from 'vitest';
import { TIMEOUT, build, checkoutOf, expectAMessage, openHostWithTheEngine, packagesIn, receiptOf } from './helpers.ts';
import { BROKEN_LINE, projectWithABrokenScript } from './projects.ts';

it('#5965.ee4d05c3 a main scene\'s script that doesn\'t parse fails the build at its file and line, though every step the engine ran exits 0', async () => {
  const opened = await openHostWithTheEngine();

  const built = await build(opened, checkoutOf(projectWithABrokenScript()));

  expect(built.verdict, built.told).toBe('FAIL');
  expectAMessage(built, `names main.gd, line ${BROKEN_LINE}`, new RegExp(`main\\.gd\\D{1,12}${BROKEN_LINE}\\b`));
  const receipt = receiptOf(built);
  expect(receipt.steps.map((step) => step.ended)).toEqual(receipt.steps.map(() => 'exit 0'));
  expect(receipt.steps[0]?.step).toBe('import');
  expect(receipt.package).toBeNull();
  expect(packagesIn(opened.home)).toEqual([]);
}, TIMEOUT);
