import { afterAll, describe, expect, it } from 'vitest';
import { AC } from './criteria.ts';
import { archivePass, letters, openLedger, openWorld, removeTemps, talk, turns, writeTranscript, type Ledger, type World } from './helpers.ts';

afterAll(removeTemps);

const ONE = '3476a007-0000-4000-a000-000000000001';
const TWO = '3476a007-0000-4000-a000-000000000002';

async function refreshThatHasNothingNew(w: World, ledger: Ledger, why: string): Promise<void> {
  const before = { version: ledger.version(), index: ledger.indexState() };
  w.reads.clear();
  await w.record.indexTranscripts();
  await turns(3);
  const read = w.reads.list.filter((r) => r.bytes > 0);
  const after = { version: ledger.version(), index: ledger.indexState() };
  const problems: string[] = [];
  if (read.length) problems.push(`it read ${w.reads.bytes()} bytes from the store (${read.slice(0, 5).map((r) => `${r.how} ${r.sha.slice(0, 12)}: ${r.bytes}`).join('; ')})`);
  if (after.version !== before.version) problems.push(`it wrote to the ledger (its data version went from ${before.version} to ${after.version})`);
  if (after.index !== before.index) problems.push(`the index's rows changed from ${before.index} to ${after.index}`);
  if (problems.length) throw Error(`${why}: ${problems.join(', and ')}`);
}

describe(`${AC(7)} a second refresh with no new copy reads nothing from the store and writes nothing`, () => {
  it(`${AC(7)} right after a refresh, and again after a pass that copied nothing`, async () => {
    const w = await openWorld();
    const ledger = openLedger(w.ledger);
    try {
      writeTranscript(w, ONE, talk('tok', 1, 200, 1000));
      writeTranscript(w, TWO, talk('oth', 1, 50, 1000, (k) => `o${k}`));
      await archivePass(w);
      const version = ledger.version();
      w.reads.clear();
      await w.record.indexTranscripts();
      await turns(3);
      if (w.reads.bytes() === 0 || ledger.version() === version) throw Error(`BLOCKED: the first refresh indexed two sessions and the instruments saw ${w.reads.bytes()} bytes read and ${ledger.version() === version ? 'no' : 'a'} write, so they can't show a refresh that does neither`);
      expect(ledger.count(letters(ONE)) + ledger.count(letters(TWO)), 'the first refresh indexed both sessions').toBe(250);
      await refreshThatHasNothingNew(w, ledger, `${AC(7)} the second refresh`);
      await archivePass(w);
      await turns(3);
      await refreshThatHasNothingNew(w, ledger, `${AC(7)} the refresh after a pass that copied nothing`);
    } finally {
      ledger.close();
      await w.close();
    }
  }, 300_000);
});
