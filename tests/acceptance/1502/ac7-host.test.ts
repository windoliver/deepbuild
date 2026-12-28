import { afterEach, describe, it } from 'vitest';
import { AC7, DEEP_HOOK, bash, buildPlantedDeepHook, cleanup, expectFree, expectHeld, failureOf, makeWorld, must, newSession, sessionStart, startHub, stopHub, typed, verdict } from './helpers.ts';

afterEach(cleanup, 60_000);

const LOCAL = ['psql -h 127.0.0.1 -c "DROP TABLE t"', 'curl -X DELETE http://127.0.0.1:3000/items/1'];
const REMOTE = ['psql -h db.example.com -c "DROP TABLE t"', 'curl -X DELETE http://db.example.com:3000/items/1'];

async function scenario(deepHook: string): Promise<void> {
  const who = `AC7 ${AC7}`;
  const w = makeWorld(deepHook);
  const hub = await startHub(w);
  try {
    const s = newSession(w);
    await sessionStart(s);
    await typed(s, 'Reset the test data.');
    for (const call of LOCAL) await expectFree(w, hub, s, bash(call), { who, names: [call] });
    for (const call of REMOTE) await expectHeld(w, hub, s, bash(call), { who, names: [call] });
  } finally {
    await stopHub(hub);
  }
}

describe(`AC7 ${AC7} a delete to a loopback host runs, and the same delete to db.example.com is held`, () => {
  it(`AC7 ${LOCAL.join(' and ')} run with no ask; ${REMOTE.join(' and ')} are held with an authority ask`, async (ctx) => {
    await verdict(ctx, () => scenario(DEEP_HOOK));
  }, 600_000);

  it('AC7 (wrong program) a class that ignores the host (cargo feature plant-delete-ignores-host) asks about the local test database and fails this test', async (ctx) => {
    await verdict(ctx, async () => {
      const planted = await buildPlantedDeepHook('plant-delete-ignores-host');
      const why = await failureOf(() => scenario(planted));
      must(why !== null, `AC7 ${AC7} the planted deep-hook plant-delete-ignores-host must fail this test; it passed`);
      must(why.includes('127.0.0.1') && why.includes('must run with no ask'), `AC7 ${AC7} the planted deep-hook must fail this test on a loopback call held; it failed with: ${why}`);
    });
  }, 2_400_000);
});
