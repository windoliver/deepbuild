import { afterAll, describe, expect, it } from 'vitest';
import { bobSearch, claimsListOf, cleanup, handleOf, said, seed, twoPeople } from './helpers.ts';

afterAll(cleanup);

const HABIT = 'runs the unit tests before each commit';
const PORT = '`api` needs `PORT=4100`';

describe('#3398.cf4aa563 the second person\'s search and list of claims hold nothing of the first person\'s claim', () => {
  it('#3398.cf4aa563 from bob\'s session deep_search for the words of maya\'s claim returns nothing of it, and bob\'s list of claims doesn\'t hold it', async () => {
    const w = await twoPeople();
    await seed(w, async (s) => {
      const m = await s.session('maya', [
        { id: 'p1', from: 'you', text: 'commit the fix for the login redirect' },
        { id: 'r1', from: 'bash', command: 'git commit -m "fix login redirect"', text: `husky > pre-commit: maya ${HABIT}\n12 passed` },
      ]);
      await s.learn({ id: 'unit-tests-first', text: HABIT, sources: [{ at: said(m, 'r1'), quote: HABIT }] });
      const commit = await s.repoFile('docs/dev.md', `# Running locally\n\n${PORT}\n`);
      await s.learn({ id: 'api-port', text: PORT, sources: [{ repo: w.repos.shop, path: 'docs/dev.md', commit, quote: PORT }] });
    });
    const handle = handleOf(w, 'unit-tests-first');
    const found = await bobSearch(w, 'unit tests before each commit');
    const hers = found.hits.filter((h) => JSON.stringify(h).includes(HABIT) || JSON.stringify(h).includes(handle));
    expect(hers, `bob's deep_search for the words of maya's claim "${HABIT}" (${handle}) returned it`).toEqual([]);
    const control = await bobSearch(w, 'api PORT 4100');
    expect(control.raw.includes('PORT=4100'), `bob's deep_search finds the project's claim "${PORT}", so his search reads the wiki at all: ${control.raw.slice(0, 1500)}`).toBe(true);
    const list = await claimsListOf(w, w.bobToken);
    expect(list.error, `bob can list his own claims (memory.list on his own connection): ${JSON.stringify(list.error)}`).toBeUndefined();
    const text = JSON.stringify(list.result ?? null);
    expect(text.includes(HABIT) || text.includes(handle), `bob's list of claims holds maya's claim "${HABIT}" (${handle}): ${text.slice(0, 1500)}`).toBe(false);
  // deadline: a hub started twice and two deep_search sessions fit well inside four minutes; past that the test fails instead of hanging
  }, 240_000);
});
