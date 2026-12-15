import { describe, expect, it } from 'vitest';
import { AC, arr, failsNaming, none, obj, run, shown, skipOffMetal, str, useDir, useGpu, type Planted } from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const PASSES = 14;
const LOST_DURING = 9;
const pass = (k: number): string => `test.pass.${k}`;

function lossOnTestAdapter(planted?: Planted): string[] {
  const what = `the test adapter losing the device during pass ${LOST_DURING} of ${PASSES}${planted ? ` (--planted ${planted})` : ''}`;
  const [reply] = run(bin(), dir(), [{ call: 'test_adapter', passes: PASSES, lose_during: LOST_DURING }], planted);
  console.log(`${AC[14]}: ${what}: ${shown(reply)}`);
  expect(reply!['code'], `${what}: the call is answered, not refused: ${shown(reply)}`).toBeUndefined();
  const names = arr(reply!['passes'], `${what}: passes`).map((p, i) => str(p, `${what}: passes[${i}]`));
  expect(names, `${what}: the frame's passes are test.pass.1 … test.pass.${PASSES}`).toEqual(Array.from({ length: PASSES }, (_, i) => pass(i + 1)));
  const issues = arr(reply!['issues'], `${what}: issues`).map((v, i) => obj(v, `${what}: issues[${i}]`));
  expect(issues.length, `${what}: the render raises one issue`).toBe(1);
  const issue = issues[0]!;
  expect(issue['code'], `${what}: the issue is a lost device`).toBe('device_lost');
  expect(typeof issue['frame'], `${what}: the issue names its frame`).toBe('number');
  expect(typeof issue['what'], `${what}: the issue says what happened`).toBe('string');
  return [
    ...(issue['last_complete'] === pass(LOST_DURING - 1) ? [] : [`last_complete names ${shown(issue['last_complete'])}, not ${pass(LOST_DURING - 1)}, the last pass the device completed`]),
    ...(issue['in_flight'] === pass(LOST_DURING) ? [] : [`in_flight names ${shown(issue['in_flight'])}, not ${pass(LOST_DURING)}, the first pass the device hadn't completed`]),
  ];
}

describe(`${AC[14]} a lost device names the last pass complete and the one in flight`, () => {
  it(`${AC[14]} on a test adapter that loses the device during the ninth of fourteen passes, the issue names the eighth as the last complete and the ninth as in flight`, (ctx) => {
    skipOffMetal(ctx.skip);
    none(lossOnTestAdapter(), 'the lost device\'s issue');
  }, 600_000);

  it(`${AC[14]} planted reports_last_encoded: a reporter that names the last pass encoded names the fourteenth and fails`, (ctx) => {
    skipOffMetal(ctx.skip);
    failsNaming(lossOnTestAdapter('reports_last_encoded'), [pass(PASSES)], 'the lost device\'s issue under --planted reports_last_encoded');
  }, 600_000);
});
