import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { raisedBy, reqId, stored, useBin, useDir, verdictRows, type JsonObject } from '../527/mirror/helpers.ts';
import { numbersIn } from '../936-redraft-b/helpers.ts';
import { WHEELS, carGlb } from './car.ts';
import { AC, TIMEOUT } from './job.ts';
import { FLICKS, FRAME_RATE, STARTS, drivingShot, itemOf, type Rolling } from './roll.ts';

const CHECK = 'wheel.roll';
const FRAME = 1 / FRAME_RATE;
const show = useBin('deep-show');
const dir = useDir();

function judged(rolling: Record<string, Rolling>): { result: string; raised: JsonObject[]; row: string } {
  const evidence = join(dir(), 'evidence');
  mkdirSync(evidence);
  const document = drivingShot(stored(evidence, carGlb()), rolling);
  const row = verdictRows(show(), evidence, document, [{ id: reqId(1), check: { kind: CHECK, wheels: WHEELS.map(itemOf) } }]).get(reqId(1))!;
  return { result: row.result, raised: raisedBy(row, CHECK), row: JSON.stringify(row.raw).slice(0, 3000) };
}

it(`${AC[4]} wheels that stand, then turn at their hubs' speed over their drawn radius pass wheel.roll, one of them 1% fast and one that stops turning after it leaves the ground`, () => {
  const { result, raised, row } = judged({
    wheel_fl: { share: [[STARTS, 1]] },
    wheel_fr: { share: [[STARTS, 1.01]] },
    wheel_rl: { share: [[STARTS, 1]] },
    wheel_rr: { share: [[STARTS, 1], [1.6, 0]], leavesGroundAt: 1.5 },
  });
  expect({ result, raised }, row).toEqual({ result: 'PASS', raised: [] });
}, TIMEOUT);

it(`${AC[4]} the front wheels at half rate from 1 s and a rear wheel 4% slow fail wheel.roll once each, naming the wheel and a time it skids, and the wheel that rolls isn't named`, () => {
  const { result, raised, row } = judged({
    wheel_fl: { share: [[STARTS, 1], [1, 0.5]] },
    wheel_fr: { share: [[STARTS, 1], [1, 0.5]] },
    wheel_rl: { share: [[STARTS, 0.96]] },
    wheel_rr: { share: [[STARTS, 1]] },
  });
  expect(result, row).toBe('FAIL');
  const skidsFrom: Record<string, number> = { 'wheel-fl': 1, 'wheel-fr': 1, 'wheel-rl': STARTS };
  const said = raised.map((issue) => {
    const { wheel, t } = issue['actual'] as { wheel: string; t: number };
    const seconds = t / FLICKS;
    return {
      wheel, severity: issue['severity'], itemNamed: (issue['ids'] as string[]).includes(wheel),
      whileItSkids: seconds >= skidsFrom[wheel]! - FRAME && seconds <= 2,
      saidInWords: String(issue['what']).includes(wheel) && numbersIn(String(issue['what'])).some((n) => Math.abs(n - seconds) <= FRAME),
    };
  });
  expect(said.sort((a, b) => a.wheel.localeCompare(b.wheel)), row).toEqual(Object.keys(skidsFrom).map((wheel) => ({ wheel, severity: 'error', itemNamed: true, whileItSkids: true, saidInWords: true })));
}, TIMEOUT);
