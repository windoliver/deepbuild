import { afterEach, describe, expect, it } from 'vitest';
import { allEvents, apply, expectRefused, expectState, openWorld, removeRoots, said, sliceText, startSession } from '../62-redraft-1894/helpers.ts';
import { changeSinceMergeBase, filesHolding, QUOTE_TEST, runQuoteTest, suiteRunningQuoteTest } from './helpers.ts';

afterEach(removeRoots);

describe('a hub with one person reads and keeps quotes as #62 has it', () => {
  it("#3396.1b758bdf #62's test that a change whose quote isn't at its handle is refused passes unchanged", async () => {
    const file = await suiteRunningQuoteTest();
    expect(changeSinceMergeBase(file), `${file} is unchanged from the merge base`).toBe('');
    const quoteTest = runQuoteTest(file).filter((a) => a.fullName.startsWith(QUOTE_TEST));
    expect(quoteTest.length, `${file} runs #62's quote test`).toBe(1);
    expect(quoteTest[0].status, `#62's quote test in ${file}: ${(quoteTest[0].failureMessages ?? []).join('\n').slice(0, 2000)}`).toBe('passed');
  }, 660_000);

  it('#3396.1b758bdf with one person an applied change keeps its quote in the layer, its event and the record file, and a quote not at its handle is refused naming it', async () => {
    const w = await openWorld();
    const quote = 'the shop api listens on port 4180';
    const S1 = await startSession(w, 'shop', [
      { id: 'm1', from: 'you', text: `remember: ${quote} in dev` },
      { id: 'm2', from: 'agent', text: 'ok, noted' },
    ]);
    const scope = `session:${S1}`;
    const evidence = [{ at: said(S1, 'm1'), quote }];
    const kept = await apply(w, { target: 'slice:shop-port', diff: '+ shop api port 4180', evidence, scope });
    const row = await expectState(w, kept, 'applied', 'a change whose quote is at its handle with one person');
    expect(JSON.parse(String(row.evidence)), 'the layer keeps the handle and the quote').toEqual(evidence);
    const event = (await allEvents(w.record)).find((e) => e.id === kept);
    expect((event?.data as { evidence?: unknown } | undefined)?.evidence, "the change's event keeps the handle and the quote").toEqual(evidence);
    expect(await sliceText(w, S1)).toContain('shop api port 4180');

    const missing = await apply(w, { target: 'slice:shop-port-b', diff: '+ shop api port 4190', evidence: [{ at: said(S1, 'm2'), quote }], scope });
    await expectRefused(w, missing, said(S1, 'm2'), 'a quote that is not at its handle');
    expect(await sliceText(w, S1)).not.toContain('shop api port 4190');
    await w.record.close();
    const holding = filesHolding(w.root, quote);
    expect(holding.some((f) => f.startsWith('record')), `the record's folder keeps the quote's text: ${holding.join(', ')}`).toBe(true);
  });
});
