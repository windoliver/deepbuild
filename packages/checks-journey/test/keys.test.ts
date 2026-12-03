import { expect, it } from 'vitest';
import { requirementCover, type JourneyRun, type KeysReading, type KeysStep } from '../src/index.ts';
import { keysSteps } from '../src/keys.ts';

const fact = (name: string, stops: number, reached = true) => ({ locator: { role: 'button', name }, line: 3, action: 'click' as const, stops, bound: 5, reached, key: reached ? ('Enter' as const) : null });
const assertionFailure = { test: 'checkout › confirmed', file: 'checkout.yaml', line: 12, stack: null, assertion: true, message: "expect(getByRole('status', { name: 'Order' })).toBeVisible() failed" };
const lines = new Map([['open', 1], ['add', 4], ['pay', 8], ['confirmed', 12]]);

it('reads each step by its keys facts and lists the steps with the most stops first', () => {
  const steps = keysSteps([
    { id: 'open', outcome: 'passed', keys: [], failure: null },
    { id: 'add', outcome: 'passed', keys: [fact('Add tea', 2)], failure: null },
    { id: 'pay', outcome: 'passed', keys: [fact('Pay', 30)], failure: null },
  ], lines);
  expect(steps.map((s) => [s.id, s.state, s.stops])).toEqual([['pay', 'reached', 30], ['add', 'reached', 2], ['open', 'reached', 0]]);
});

it('reads a step whose control took no focus as not reached with its locator, and a step whose expect failed after the key as reached and nothing happened', () => {
  const [missed] = keysSteps([{ id: 'pay', outcome: 'failed', keys: [fact('Pay', 6, false)], failure: { ...assertionFailure, assertion: false } }], lines);
  expect(missed).toMatchObject({ state: 'not reached', stops: 6, locator: { role: 'button', name: 'Pay' }, line: 8 });
  const [ignored] = keysSteps([{ id: 'confirmed', outcome: 'failed', keys: [fact('Pay', 1)], failure: assertionFailure }], lines);
  expect(ignored).toMatchObject({ state: 'reached and nothing happened', failure: assertionFailure });
});

const passed = { run: 'run:1', outcome: 'passed', failures: [], endState: [{ id: 'order-placed', oracle: 'code', outcome: 'passed', selector: null, box: null, screenshot: null }], steps: [], recorded: false, mask: null, cause: null } as unknown as JourneyRun;
const reading = (steps: KeysStep[], outcome: KeysReading['outcome'] = 'failed'): KeysReading => ({ journey: 'checkout.yaml', run: 'run:1', outcome, failures: [], steps, video: null, trace: null, record: null });
const KEYBOARD = { req: 'the checkout works from the keyboard', depth: 'journey' as const, oracle: 'code' as const, names: { keyboard: true as const } };
const PAYING = { req: 'paying places an order', depth: 'journey' as const, oracle: 'code' as const };

it('fails a requirement naming the keyboard on a not reached step, on an assertion naming the step, and leaves one naming no keyboard at PASS', () => {
  const keys = reading([{ id: 'pay', line: 8, state: 'not reached', stops: 6, locator: { role: 'button', name: 'Pay' }, failure: null }]);
  const cover = requirementCover(passed, KEYBOARD, { keys });
  expect(cover.wouldBe).toBe('FAIL');
  expect(cover.failure).toMatchObject({ assertion: true, line: 8, message: expect.stringMatching(/step pay was not reached.*Pay.*6 presses/) });
  expect(requirementCover(passed, PAYING, { keys }).wouldBe).toBe('PASS');
});

it('fails a requirement naming the keyboard on the step\'s own expect when the key did nothing', () => {
  const cover = requirementCover(passed, KEYBOARD, { keys: reading([{ id: 'confirmed', line: 12, state: 'reached and nothing happened', stops: 1, locator: null, failure: assertionFailure }]) });
  expect(cover.failure).toMatchObject({ assertion: true, line: 12, message: expect.stringMatching(/toBeVisible\(\) failed/) });
});

it('reads a requirement naming the keyboard as INCONCLUSIVE, never PASS, with no keys reading', () => {
  expect(requirementCover(passed, KEYBOARD).wouldBe).toBe('INCONCLUSIVE');
});
