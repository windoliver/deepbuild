import { describe, expect, it } from 'vitest';
import { castlePiece, CASTLE_SIZE, readTwoViews } from './castle.ts';
import { DOC, type JsonObject } from './fixtures.ts';
import { Script, ac, errorsOf, inconclusive, prebuild, presented, runShow, show, useTemp } from './helpers.ts';

prebuild('deep-show', 'deep-gpu');
const temp = useTemp();

function checked(document: JsonObject, what: string): JsonObject {
  const s = new Script(DOC(7));
  s.present(document);
  return runShow(temp(), s, { size: CASTLE_SIZE, programs: [] }, what)[0]!;
}
const overBudget = (reply: JsonObject): { gpu_ms: number; what: string } | null => {
  const issue = errorsOf(reply).find((i) => i['code'] === 'over_budget');
  return issue ? { gpu_ms: Number((issue['actual'] as JsonObject)['gpu_ms']), what: String(issue['what']) } : null;
};

describe(`${ac(7)} what two split views of the castle cost`, () => {
  it(`${ac(7)} a castle whose class fits one view and not two is presented shared and refused split at check, naming the GPU cost`, () => {
    const one = overBudget(checked(castlePiece(DOC(7), 'shared', 0.001), 'the castle shared, under a cap nothing fits'))?.gpu_ms ?? NaN;
    expect(one, 'the check estimates one view\'s GPU time').toBeGreaterThan(0.001);
    const cap = one * 1.02;
    presented(checked(castlePiece(DOC(7), 'shared', cap), 'the castle shared, under a cap one view fits'), 'the castle in one view under a cap of 1.02 times its estimate');
    const reply = checked(castlePiece(DOC(7), 'split', cap), 'the castle split, under that cap');
    expect(reply['outcome'], 'the castle in two views under that cap').toBe('refused');
    const over = overBudget(reply);
    expect(over, `the refusal is over_budget: ${show(errorsOf(reply), 2500)}`).not.toBeNull();
    expect(over!.gpu_ms, 'it gives the two views\' estimate, past the cap').toBeGreaterThan(cap);
    expect(over!.what, 'it names the GPU time as the cost').toMatch(/GPU [\d.]+ ms/);
  });

  it(`${ac(7)} two split views of the castle at 1080p hold the showpiece class's 10 ms of frame GPU time, read five times on the reference Mac`, async () => {
    presented(checked(castlePiece(DOC(7), 'split'), 'the castle split'), 'the castle in two views, in the showpiece class');
    const reading = await readTwoViews(temp());
    console.log(`${ac(7)}: ${show(reading)}`);
    expect(reading.status, `the five readings ${show(reading.runs)} ms against ${reading.limit} ms: ${reading.reason}`).not.toBe('FAIL');
    if (reading.status !== 'PASS') inconclusive(reading.reason);
  });
});
