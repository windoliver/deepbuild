import { AssertionError } from 'node:assert';
import { beforeAll, describe, it } from 'vitest';
import { putPng } from '../393/helpers.ts';
import { TRANSCRIPTS } from '../3262/scenarios.ts';
import { AC3, endsWithNothingRecorded } from './judge.mjs';
import { compareWithRecord, showBinary } from './side.mjs';

const TIMEOUT = 18 * 60_000;

describe('AC3 #3262.693f8038 every reply equals the reply of a fresh hub that agrees with the record, on the scenarios the suites play', () => {
  beforeAll(() => { showBinary(); }, TIMEOUT);

  it('AC3 #3262.693f8038 on the scenarios #806\'s, #393\'s, #384\'s, #1415\'s and #2694\'s suites play, and after a session ends, every reply of the canvas side equals a fresh hub\'s that agrees with the record', async () => {
    const differences: string[] = [];
    let calls = 0, ends = 0;
    for (const t of TRANSCRIPTS) {
      const run = await compareWithRecord(t.name, async (side) => {
        for (const png of t.assets) for (const store of [side.evidence, side.fresh]) await putPng(store, png);
        await t.feed(side);
      });
      calls += run.calls;
      ends += run.restarts.length;
      const empty = endsWithNothingRecorded(run.restarts);
      if (empty.length) throw Error(`BLOCKED: on ${t.name}, the record held no revision the ended session ${empty[0]!.ended.join(', ')} wrote, so its end tests nothing`);
      console.log(`AC3 ${AC3} ${t.name}: ${run.calls} calls, ${run.kept} kept, ${run.restarts.length} session ends, ${run.scenarios} fresh hubs, outcomes ${JSON.stringify(run.outcomes)}${run.difference ? `: ${run.difference.text}` : ''}`);
      if (run.difference) differences.push(`on ${t.name}, ${run.difference.text}`);
    }
    if (calls < TRANSCRIPTS.length) throw Error(`BLOCKED: ${calls} calls were played over ${TRANSCRIPTS.length} scenarios`);
    if (!ends) throw Error('BLOCKED: no scenario ended a session, so the reference after a session end was never asked');
    if (differences.length) throw new AssertionError({ message: `AC3 ${AC3}: ${differences.join('\n')}`, actual: differences.length, expected: 0, operator: '==' });
  }, TIMEOUT);
});
