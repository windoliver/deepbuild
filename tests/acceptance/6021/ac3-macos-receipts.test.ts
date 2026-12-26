import { expect, it } from 'vitest';
import { placeEngine, tempFolder } from '../5965/engine.ts';
import { TIMEOUT, checkoutOf, useTempHome } from '../5965/helpers.ts';
import { smallProject } from '../5965/projects.ts';
import { onMacOs } from './engines.ts';
import { BEFORE_THE_CHANGE, PACKAGE, basePackage, buildHeard, openHostFrom, type Heard } from './host.ts';

const receiptText = (built: Heard, who: string): string => {
  expect(built.readout.length, `${who}: the readout is one line, the receipt: ${built.told}`).toBe(1);
  return built.readout[0]!;
};
const withoutPackage = (receipt: string): string => receipt.replace(/"package":\{[^{}]*\}/, '"package":…');

it('#6021.acf7821e on macOS the receipt of #5965\'s clean build is byte for byte the one the check gave before the change', async () => {
  onMacOs();
  const before = useTempHome();
  placeEngine(before);
  const then = await openHostFrom(before, basePackage());
  const after = tempFolder('home');
  placeEngine(after);
  const now = await openHostFrom(after, PACKAGE);
  const checkout = checkoutOf(smallProject());

  const first = await buildHeard(then, checkout);
  const second = await buildHeard(then, checkout);
  const here = await buildHeard(now, checkout);

  for (const built of [first, second]) {
    if (built.verdict !== 'PASS') throw Error(`BLOCKED: before the change, at ${BEFORE_THE_CHANGE}, the clean build didn't pass on this machine: ${built.told}`);
  }
  expect(here.verdict, here.told).toBe('PASS');
  const [a, b, c] = [receiptText(first, 'before'), receiptText(second, 'before, again'), receiptText(here, 'after')];
  expect(withoutPackage(c), 'the receipt, but for its package, is byte for byte the one before the change').toBe(withoutPackage(a));
  if (a !== b) throw Error(`BLOCKED: before the change two clean builds of one checkout gave receipts that differ, so the package's bytes can't be compared byte for byte: ${a} and ${b}`);
  expect(c, 'the receipt is byte for byte the one before the change').toBe(a);
}, TIMEOUT);
