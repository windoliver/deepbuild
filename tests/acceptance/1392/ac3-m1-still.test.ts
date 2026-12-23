import { cpus } from 'node:os';
import { describe, expect, it } from 'vitest';
import { idleMark, idleSince } from '../../../scripts/benchmark.mjs';
import { AC, TIMEOUT, UHD, finalOf, macWithRays, renderFinal, useDir, type JsonObject } from './helpers.ts';
import { judgeM1Still, settle, type Judged } from './judges.ts';

const dir = useDir();

function readStill(): Judged {
  const chip = cpus()[0]?.model ?? 'unnamed chip';
  if (chip !== 'Apple M1') return judgeM1Still({ chip, longestMs: null, limitMs: null, idleCores: null });
  const { limitMs } = macWithRays(); const mark = idleMark();
  const { reply } = renderFinal(dir(), { size: UHD, path: { samples: 16 } });
  return judgeM1Still({ chip, longestMs: finalOf(reply, 'the 4K still')['longest_submission_ms'], limitMs, idleCores: idleSince(mark) });
}

describe(`${AC[3]} no submission of a 4K still on the M1 nears what the system allows`, () => {
  it(`${AC[3]} a 4K still on the M1 holds longest_submission_ms under the limit, as its receipt reports it`, () => {
    settle(readStill());
  }, TIMEOUT);

  it(`${AC[3]} planted receipts fail: one over the limit and one with no longest_submission_ms; another chip's is BLOCKED`, () => {
    const quietM1 = { chip: 'Apple M1', limitMs: 500, idleCores: 6000 };
    const receipt = (final: JsonObject): Judged => judgeM1Still({ ...quietM1, longestMs: final['longest_submission_ms'] });
    expect(receipt({ longest_submission_ms: 400 }).status, 'a receipt under the limit passes').toBe('PASS');
    expect(receipt({ longest_submission_ms: 600 })).toMatchObject({ status: 'FAIL', said: expect.stringContaining('600 against a limit of 500') });
    expect(receipt({})).toMatchObject({ status: 'FAIL', said: expect.stringContaining('no longest_submission_ms') });
    expect(judgeM1Still({ ...quietM1, chip: 'Apple M5 Max', longestMs: 400 }).status, "an M5 Max's receipt is no M1's").toBe('BLOCKED');
  });
});
