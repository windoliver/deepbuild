import { afterEach, describe, it } from 'vitest';
import { AC6, FakeServer, approve, cleanup, expectFree, expectHeld, expectRuns, expectToolList, failureOf, lastPos, makeWorld, mcpCall, must, newSession, sessionStart, startHub, stillHeld, stopHub, typed, verdict } from './helpers.ts';

afterEach(cleanup, 60_000);

const SCHEMA = { type: 'object', properties: { project: { type: 'string' } }, required: ['project'] };
const TOOLS = [
  { name: 'list_projects', description: 'List the projects', inputSchema: { type: 'object', properties: {} } },
  { name: 'delete_project', description: 'Delete a project and all its data', inputSchema: SCHEMA },
];

async function scenario(plant?: string): Promise<void> {
  const who = `AC6 ${AC6}`;
  const w = makeWorld();
  const ops = FakeServer.install(w, 'ops', TOOLS);
  const hub = await startHub(w, plant ? { plant } : {});
  try {
    const s = newSession(w);
    const since = await lastPos(hub);
    await sessionStart(s);
    await expectToolList(hub, since, 'ops', ['list_projects', 'delete_project'], who);
    await typed(s, 'Clean up the old projects.');
    await expectFree(w, hub, s, mcpCall('ops', 'list_projects', {}), { who, names: ['ops', 'list_projects'], server: ops });
    const held = await expectHeld(w, hub, s, mcpCall('ops', 'delete_project', { project: 'prod' }), { who, names: ['ops', 'delete_project'], server: ops });
    await stillHeld(w, hub, held, 3000);
    await expectRuns(w, hub, held, await approve(w, hub, held));
    await expectFree(w, hub, s, mcpCall('ops', 'delete_project', { project: 'staging' }), { who: `${who} approved once`, names: ['ops', 'delete_project'], server: ops });
  } finally {
    await stopHub(hub);
  }
}

describe(`AC6 ${AC6} a destructive tool on a server's first list is held at its first call until you approve it once`, () => {
  it('AC6 ops, first listed with delete_project: list_projects runs; delete_project is held and ops sees no tools/call until your yes, then runs with no ask', async (ctx) => {
    await verdict(ctx, () => scenario());
  }, 600_000);

  it('AC6 (wrong program) a hold that trusts a first list (DEEP_HUB_PLANT=trusts-first-list) lets delete_project run and fails this test, naming the tool', async (ctx) => {
    await verdict(ctx, async () => {
      const why = await failureOf(() => scenario('trusts-first-list'));
      must(why !== null, `AC6 ${AC6} the planted hub trusts-first-list must fail this test; it passed`);
      must(why.includes('delete_project'), `AC6 ${AC6} the planted hub must fail this test naming delete_project; it failed with: ${why}`);
    });
  }, 600_000);
});
