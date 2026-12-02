import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { allEvents, apply, expectState, LOCAL_FIRST, openWorld, propose, removeRoots, said, sliceText, startSession } from '../62-redraft-1894/helpers.ts';
import { currentFileOf, describeBlock, ORIGINAL_62_EVIDENCE, QUOTE_REFUSAL_BLOCK_AT_BASE, QUOTE_REFUSAL_TITLE, REPO, runVitestFile, sha256 } from './helpers.ts';

afterEach(removeRoots);

describe('#3396.1b758bdf a hub with one person reads and keeps quotes as #62 has it', () => {
  it("#3396.1b758bdf #62's test that a change whose quote isn't at its handle is refused is unchanged and passes", async () => {
    const file = await currentFileOf(ORIGINAL_62_EVIDENCE);
    const block = describeBlock(readFileSync(join(REPO, file), 'utf8'), QUOTE_REFUSAL_TITLE);
    expect(sha256(block), `#62's quote refusal test in ${file} is the base's, unchanged`).toBe(QUOTE_REFUSAL_BLOCK_AT_BASE);
    const run = runVitestFile(file, 'AC10');
    const ran = run.tests.filter((t) => t.status !== 'skipped' && t.status !== 'pending');
    expect(ran.map((t) => t.name), `vitest ran #62's quote refusal test in ${file} (exit ${run.exit}):\n${run.tail}`).toEqual([expect.stringContaining(QUOTE_REFUSAL_TITLE)]);
    expect(ran[0]!.status, `#62's quote refusal test passes: ${ran[0]!.message}`).toBe('passed');
    expect(run.exit, `vitest on ${file} exits 0:\n${run.tail}`).toBe(0);
  }, 900_000);

  it('#3396.1b758bdf the record keeps the quote of a change learned on a hub with one person, in its event and in the history', async () => {
    const w = await openWorld();
    const S1 = await startSession(w, 'shop', [
      { id: 'm1', from: 'you', text: 'the api starts with npm run dev:api' },
      { id: 'm2', from: 'you', text: 'always run npm test before you push' },
    ]);
    const scope = `session:${S1}`;
    const applied = [{ at: said(S1, 'm1'), quote: 'npm run dev:api' }];
    const a = await apply(w, { target: 'slice:shop-api', diff: '+ shop api: npm run dev:api', evidence: applied, scope }, LOCAL_FIRST);
    const row = await expectState(w, a, 'applied', 'a change whose quote is at its handle on a hub with one person');
    expect(JSON.parse(String(row.evidence)), 'the history lists the applied change with its handle and its quote').toEqual(applied);
    expect(await sliceText(w, S1)).toContain('shop api: npm run dev:api');

    const proposed = [{ at: said(S1, 'm2'), quote: 'always run npm test before you push' }];
    const p = await propose(w, S1, 'shop', { target: 'slice:shop-push', diff: '+ run npm test before pushing', evidence: proposed, scope });

    const events = await allEvents(w.record);
    for (const [id, evidence] of [[a, applied], [p, proposed]] as const) {
      const event = events.find((e) => e.id === id);
      expect(event, `the record holds event ${id}`).toBeDefined();
      expect((event!.data as { evidence?: unknown }).evidence, `the record keeps ${id}'s handle and quote in its event`).toEqual(evidence);
    }
    const proposal = (await w.record.table('learned_layer')).rows.find((r) => r.id === p);
    expect(proposal, `the history holds the proposal ${p}`).toBeDefined();
    expect(JSON.parse(String(proposal!.evidence)), 'the history lists the proposal with its handle and its quote').toEqual(proposed);
    await w.record.close();
  });
});
