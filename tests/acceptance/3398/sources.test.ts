import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, pageLine, pageText, said, seed, startReply, twoPeople } from './helpers.ts';

afterAll(cleanup);

const PORT = '`api` needs `PORT=4100`';
const MIGRATIONS = 'the migrations run before the api starts';
const RESET = 'the staging database resets every Sunday night';

describe('#3398.7fc47456 a claim quoted from a file of the project\'s repo at a commit is the project\'s', () => {
  it('#3398.7fc47456 "`api` needs `PORT=4100`" from a repo file is on the project\'s page and in both people\'s start slices', async () => {
    const w = await twoPeople();
    await seed(w, async (s) => {
      const commit = await s.repoFile('docs/dev.md', `# Running locally\n\n${PORT}\n`);
      await s.session('maya', [
        { id: 'p1', from: 'you', text: 'how do I start the api locally?' },
        { id: 'r1', from: 'bash', command: 'cat docs/dev.md', text: `# Running locally\n\n${PORT}` },
      ]);
      await s.learn({ id: 'api-port', text: PORT, sources: [{ repo: w.repos.shop, path: 'docs/dev.md', commit, quote: PORT }] });
    });
    const bob = await startReply(w, 'bob');
    expect(bob.includes(PORT), `the claim "${PORT}", quoted from docs/dev.md at a commit of the project's repo, is missing from the second person's start slice (bob's SessionStart reply):\n${bob.slice(0, 3000)}`).toBe(true);
    expect(pageLine(w, PORT), `the claim "${PORT}" is missing from the project's page ${w.page}:\n${pageText(w)}`).toBeDefined();
    const maya = await startReply(w, 'maya');
    expect(maya.includes(PORT), `the claim "${PORT}" is missing from the first person's start slice (maya's SessionStart reply):\n${maya.slice(0, 3000)}`).toBe(true);
  // deadline: a hub started twice and two SessionStarts fit well inside four minutes; past that the test fails instead of hanging
  }, 240_000);
});

describe('#3398.451493a5 a check result in the project\'s record makes a claim the project\'s; an agent\'s message in an unshared session does not', () => {
  it('#3398.451493a5 the claim citing only an agent\'s message in bob\'s unshared session is off the project\'s page and out of maya\'s slice; citing a check result it is on the page', async () => {
    const w = await twoPeople();
    let agentSaid = '';
    await seed(w, async (s) => {
      const b = await s.session('bob', [
        { id: 'p1', from: 'you', text: 'why does the api fail on a fresh database?' },
        { id: 'a1', from: 'agent', text: `I looked at the startup order: ${MIGRATIONS}.` },
      ]);
      agentSaid = said(b, 'a1');
      await s.learn({ id: 'migrations-first', text: MIGRATIONS, sources: [{ at: agentSaid, quote: MIGRATIONS }] });
    });
    expect(pageText(w).includes(MIGRATIONS), `the project's page ${w.page} took the claim "${MIGRATIONS}", whose only source is ${agentSaid}, an agent's message in bob's unshared session:\n${pageText(w)}`).toBe(false);
    const maya = await startReply(w, 'maya');
    expect(maya.includes(MIGRATIONS), `the claim "${MIGRATIONS}" (source ${agentSaid}, bob's unshared session) reached the first person's start slice:\n${maya.slice(0, 3000)}`).toBe(false);

    let check = '';
    await seed(w, async (s) => {
      check = await s.checkResult(`check db.migrations: ${MIGRATIONS}\n3 passed`, 'db.migrations');
      await s.learn({ id: 'migrations-first', text: MIGRATIONS, sources: [{ at: check, quote: MIGRATIONS }], supersedes: true });
    });
    const line = pageLine(w, MIGRATIONS);
    expect(line, `the claim "${MIGRATIONS}", citing the check result ${check} in the project's record, is missing from the project's page ${w.page}:\n${pageText(w)}`).toBeDefined();
    expect(line, `the project's page holds "${MIGRATIONS}" without citing the check result ${check}`).toContain(check);
  // deadline: a hub started three times and a SessionStart fit well inside four minutes; past that the test fails instead of hanging
  }, 240_000);
});

describe('#3398.e31b112b a claim citing a session whose transcript the record links as shared is the project\'s', () => {
  it('#3398.e31b112b the claim citing bob\'s shared session is on the project\'s page', async () => {
    const w = await twoPeople();
    let source = '';
    await seed(w, async (s) => {
      const b = await s.session('bob', [{ id: 'm1', from: 'you', text: `fyi ${RESET}, so seed it again on Monday` }], { shared: true });
      source = said(b, 'm1');
      await s.learn({ id: 'staging-reset', text: RESET, sources: [{ at: source, quote: RESET }] });
    });
    expect(pageLine(w, RESET), `the claim "${RESET}", citing ${source} in a session whose transcript the record links as shared with the project, is missing from the project's page ${w.page}:\n${pageText(w)}`).toBeDefined();
  // deadline: a hub started twice fits well inside four minutes; past that the test fails instead of hanging
  }, 240_000);
});
