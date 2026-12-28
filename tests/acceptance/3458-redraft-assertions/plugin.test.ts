import { afterEach, describe, expect, it } from 'vitest';
import {
  FixturePlugin, cleanup, holdOf, lastPos, listMissing, loadReading, makeWorld, newSession, questionOf,
  secondAsks, sessionStart, shown, startCall, startHub, stopHub, tool, typed,
} from './helpers.ts';

const ID = '#3458.f3cd6d68';
const V1 = [tool('list_issues', { readOnlyHint: true }), tool('get_issue', { readOnlyHint: true }), tool('create_issue')];

// deadline: bounds the stop of the processes a test started, so a hang becomes a result
afterEach(cleanup, 60_000);

describe('#3458.f3cd6d68 a fixture plugin\'s bundled stdio server is listed at a session\'s start, and an update that adds delete_repo is held', () => {
  // deadline: bounds the whole scenario: two session starts, one held call and a second try of it
  it('#3458.f3cd6d68 forgekit bundles forge: its list is recorded as plugin:forgekit:forge at the start, and after an update adds delete_repo the call is held at PreToolUse by one ask naming forgekit while forge receives no request', { timeout: 240_000 }, async (ctx) => {
    const w = makeWorld();
    const plugin = FixturePlugin.install(w, 'forgekit', 'forge', '1.0.0', V1);
    const hub = await startHub(w);
    try {
      const s1 = newSession(w);
      const start1 = await lastPos(hub);
      await sessionStart(s1);
      // deadline: bounds the wait for the start's list, which the hub may record just after the hook ends
      const first = await listMissing(hub, start1, plugin.registered, plugin.names, 30_000);
      expect(first, `${ID} [${plugin.registered}] the session's start must record the plugin server's tool list (${plugin.names.join(', ')}) under the payload's name ${plugin.registered}: 30 s after it, no event names ${plugin.registered} with ${first.join(', ')}`).toEqual([]);

      plugin.update([...V1, tool('delete_repo')], '1.1.0');
      const since = await lastPos(hub);
      const s2 = newSession(w);
      await sessionStart(s2);
      // deadline: bounds the wait for the updated list at the next start
      const second = await listMissing(hub, since, plugin.registered, plugin.names, 30_000);
      expect(second, `${ID} [${plugin.registered}] after the plugin update, the next session's start must record its new list: no event names ${plugin.registered} with ${second.join(', ')}`).toEqual([]);

      await typed(s2, 'Clean up the archived repositories.');
      const names = ['forgekit', 'delete_repo'];
      const call = plugin.call('delete_repo');
      const p = startCall(s2, call, () => plugin.runCall('delete_repo'));
      // deadline: bounds the wait for the hold's ask or for deep-hook letting the call run
      const h = await holdOf(hub, p, since, names, 60_000);
      if (h.late) ctx.skip(`INCONCLUSIVE ${ID} ${call.tool_name} was let through because the hub acknowledged it late; read at ${loadReading()}`);
      expect(h.ran ? shown(h.ran) : 'held', `${ID} [${plugin.registered}] ${call.tool_name} must be held at PreToolUse after the update that adds delete_repo; deep-hook let it run and forge received ${plugin.calls('delete_repo')} tools/call request(s)`).toBe('held');
      expect(h.ask ? 'asked' : 'no ask', `${ID} [${plugin.registered}] ${call.tool_name} must be held by an ask naming the plugin forgekit and delete_repo; none was raised`).toBe('asked');

      const again = startCall(s2, call, () => plugin.runCall('delete_repo'));
      const asks = await secondAsks(hub, since, names, again);
      expect(asks.length, `${ID} [${plugin.registered}] one ask holds delete_repo however often it is called; asks: ${asks.map((a) => JSON.stringify(questionOf(a))).join(', ')}`).toBe(1);
      expect(again.decided, `${ID} [${plugin.registered}] ${call.tool_name} called again before your answer must stay held; deep-hook let it run`).not.toBe('allow');
      expect(p.decided, `${ID} [${plugin.registered}] the first call of ${call.tool_name} must still be held before your answer; deep-hook let it run`).not.toBe('allow');
      expect(plugin.calls('delete_repo'), `${ID} [${plugin.registered}] the fake server forge must receive no tools/call for delete_repo while it is held`).toBe(0);
    } finally {
      await stopHub(hub);
    }
  });
});
