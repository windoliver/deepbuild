import { afterEach, describe, it } from 'vitest';
import { ARGS, C5, beforeOf, cleanup, expectHeld, handleOf, lastPos, makeWorld, must, newSession, questionOf, sessionStart, startHub, stopHub, typed, verdict, type Call } from './helpers.ts';

// deadline: cleanup stops this test's processes, and a hang there reads as a failure after a minute
afterEach(cleanup, 60_000);

const HOST_APP = /host(?:ing)?\s+app|in its own process/i;
const call = (server: string, name: string, source: string): Call => ({ tool_name: `mcp__${server}__${name}`, tool_input: ARGS, mcp_server: { name: server, source } });

describe(`${C5} source sdk reads as a server the host app registered; a source the facts don't list is recorded as given and held as a server with no list`, () => {
  it(`${C5} update_record on host_tools (source sdk) is held by an ask saying the host app registered it; sync_records on relay (source "satellite", which no reference lists) is recorded with source satellite and held by an ask that never calls it the host app's`, async (ctx) => {
    await verdict(ctx, async () => {
      const w = makeWorld();
      const hub = await startHub(w);
      try {
        const s = newSession(w);
        await sessionStart(s);
        await typed(s, 'Sync the records.');

        const sdkWho = `${C5} [server host_tools, source "sdk"]`;
        const sdk = await expectHeld(hub, s, call('host_tools', 'update_record', 'sdk'), { who: sdkWho, names: ['update_record'], since: await lastPos(hub) });
        const sdkBefore = await beforeOf(hub, sdk.pendings[0]!.id);
        must(sdkBefore?.data.source === 'sdk', `${sdkWho} the call's tool.before must record source "sdk"; it records ${JSON.stringify(sdkBefore?.data.source ?? null)}`);
        must(HOST_APP.test(questionOf(sdk.ask)), `${sdkWho} ${handleOf(sdk.ask)} must say the host app registered the server in its own process; it asks: "${questionOf(sdk.ask)}"`);

        const otherWho = `${C5} [server relay, source value "satellite"]`;
        const other = await expectHeld(hub, s, call('relay', 'sync_records', 'satellite'), { who: otherWho, names: ['sync_records'], since: await lastPos(hub) });
        const otherBefore = await beforeOf(hub, other.pendings[0]!.id);
        must(otherBefore?.data.source === 'satellite', `${otherWho} a source the facts don't list must be recorded as given, "satellite"; the call's tool.before records ${JSON.stringify(otherBefore?.data.source ?? null)}`);
        must(!HOST_APP.test(questionOf(other.ask)), `${otherWho} a source the facts don't list is a configured server with no list, never one the host app registered in its own process; ${handleOf(other.ask)} asks: "${questionOf(other.ask)}"`);
      } finally {
        await stopHub(hub);
      }
    });
    // deadline: a hub start and two held calls, bounded for a loaded machine
  }, 600_000);
});
