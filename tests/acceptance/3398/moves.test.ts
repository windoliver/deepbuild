import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, pageLine, pageText, said, seed, startReply, twoPeople } from './helpers.ts';

afterAll(cleanup);

const WARM = 'the staging stack takes 20 minutes to warm';

describe('#3398.a41a318b a claim of one person\'s becomes the project\'s by a learned change citing a check result, never by a count', () => {
  it('#3398.a41a318b "the staging stack takes 20 minutes to warm" stays off the project\'s page while two people\'s unshared sessions hold it, and one learned change citing a check result puts it on the page and in both start slices', async () => {
    const w = await twoPeople();
    const sessions: string[] = [];
    await seed(w, async (s) => {
      sessions.push(await s.session('maya', [{ id: 'm1', from: 'you', text: `heads up: ${WARM}, so start it before standup` }]));
      sessions.push(await s.session('bob', [{ id: 'm1', from: 'you', text: `as far as I can tell ${WARM} every morning` }]));
      await s.learn({ id: 'staging-warm', text: WARM, sources: sessions.map((id) => ({ at: said(id, 'm1'), quote: WARM })) });
    });
    expect(pageText(w).includes(WARM), `the claim "${WARM}" moved to the project's page ${w.page} once two people's unshared sessions (${sessions.join(', ')}) held it:\n${pageText(w)}`).toBe(false);

    let check = '';
    await seed(w, async (s) => {
      check = await s.checkResult(`check staging.warm: ${WARM} (measured 19m 40s)\n1 passed`, 'staging.warm');
      await s.learn({ id: 'staging-warm', text: WARM, sources: [{ at: check, quote: WARM }], supersedes: true });
    });
    const line = pageLine(w, WARM);
    expect(line, `the claim "${WARM}", after one learned change citing the check result ${check}, is missing from the project's page ${w.page}:\n${pageText(w)}`).toBeDefined();
    expect(line, `the project's page holds "${WARM}" without citing the check result ${check}`).toContain(check);
    const maya = await startReply(w, 'maya');
    expect(maya.includes(WARM), `the claim "${WARM}" is missing from the first person's start slice after it became the project's:\n${maya.slice(0, 3000)}`).toBe(true);
    const bob = await startReply(w, 'bob');
    expect(bob.includes(WARM), `the claim "${WARM}" is missing from the second person's start slice after it became the project's:\n${bob.slice(0, 3000)}`).toBe(true);
  // deadline: a hub started three times and two SessionStarts fit well inside four minutes; past that the test fails instead of hanging
  }, 240_000);
});
