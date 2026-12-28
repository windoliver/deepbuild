import { expect, it } from 'vitest';
import { requirementCover, type JourneyRun, type LayoutProfile, type LayoutReading } from '../src/index.ts';

const passed = { run: 'run:1', outcome: 'passed', failures: [], endState: [{ id: 'order-placed', oracle: 'code', outcome: 'passed', selector: null, box: null, screenshot: null }], steps: [], recorded: false, mask: null, cause: null } as unknown as JourneyRun;
const profile = (name: LayoutProfile['name'], width: number, over: Partial<LayoutProfile>): LayoutProfile => ({ name, width, height: width === 390 ? 844 : 720, theme: 'light', environment: {}, key: name, outcome: 'passed', failures: [], steps: [{ id: 'pay', line: 9, state: 'read', findings: [], screenshot: null, marked: null }], ...over });
const failedAtNarrow: LayoutReading = {
  journey: '.deepbuild/journeys/checkout.yaml', run: 'run:1', record: null,
  profiles: [profile('fixed', 1280, {}), profile('narrow', 390, { outcome: 'failed', failures: [{ test: 'checkout › confirmed', file: 'checkout.yaml', line: 12, stack: null, assertion: true, message: "expect(getByRole('status', { name: 'Order' })).toBeVisible() failed" }] })],
};
const PHONE = { req: 'the checkout works at phone width', depth: 'journey' as const, oracle: 'code' as const, names: { width: 390 } };

it('fails a requirement naming phone width on the narrow replay\'s own failure when no layout finding was read', () => {
  const cover = requirementCover(passed, PHONE, { reading: failedAtNarrow });
  expect(cover.wouldBe).toBe('FAIL');
  expect(cover.failure).toMatchObject({ assertion: true, line: 12, message: expect.stringMatching(/^at 390×844 light: expect\(getByRole\('status'/) });
});

it('leaves a requirement naming no width at PASS beside the same failed narrow replay', () => {
  expect(requirementCover(passed, { req: 'paying places an order', depth: 'journey', oracle: 'code' }, { reading: failedAtNarrow }).wouldBe).toBe('PASS');
});

it('reads a requirement naming phone width as INCONCLUSIVE, never PASS, when the narrow replay never ran its steps', () => {
  const unreached: LayoutReading = { ...failedAtNarrow, profiles: [profile('narrow', 390, { outcome: 'missing', steps: [{ id: 'pay', line: 9, state: 'not reached', findings: [], screenshot: null, marked: null }] })] };
  expect(requirementCover(passed, PHONE, { reading: unreached }).wouldBe).toBe('INCONCLUSIVE');
});
