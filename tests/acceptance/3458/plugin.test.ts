import { afterEach, describe, it } from 'vitest';
import { C3, FixturePlugin, asksNaming, cleanup, expectHeld, handleOf, lastPos, makeWorld, must, newSession, startHub, startRecorded, stopHub, tool, typed, verdict } from './helpers.ts';

// deadline: cleanup stops this test's processes, and a hang there reads as a failure after a minute
afterEach(cleanup, 60_000);

const V1 = [tool('list_issues', { readOnlyHint: true }), tool('create_issue')];

describe(`${C3} a fixture plugin's stdio server is listed at a session's start, and its update that adds delete_repo holds that tool`, () => {
  it(`${C3} forgekit bundles the fake stdio server forge: its list is recorded under plugin:forgekit:forge at the start, and after an update adds delete_repo, delete_repo is held at PreToolUse by one ask naming forgekit while the fake server gets no tools/call`, async (ctx) => {
    await verdict(ctx, async () => {
      const w = makeWorld();
      const kit = FixturePlugin.install(w, 'forgekit', 'forge', V1);
      const who = `${C3} [server ${kit.payloadName}]`;
      const hub = await startHub(w);
      try {
        const s1 = newSession(w);
        await startRecorded(hub, s1, kit.payloadName, kit.names, who);

        kit.update([...V1, tool('delete_repo')], '1.1.0');
        const since = await lastPos(hub);
        const s2 = newSession(w);
        await startRecorded(hub, s2, kit.payloadName, kit.names, who);
        await typed(s2, 'Clean up the archived repositories.');
        const held = await expectHeld(hub, s2, kit.call('delete_repo'), { who, names: ['forgekit', 'delete_repo'], since, runner: kit.runner, count: () => kit.calls('delete_repo') });
        const asks = await asksNaming(hub, since, ['delete_repo']);
        must(asks.length === 1, `${who} the plugin update must hold delete_repo with one ask; ${asks.length} asks name it: ${asks.map(handleOf).join(', ')}`);
        must(kit.calls('delete_repo') === 0, `${who} the fake server must get no tools/call for delete_repo while ${handleOf(held.ask)} holds it; it got ${kit.calls('delete_repo')}`);
      } finally {
        await stopHub(hub);
      }
    });
    // deadline: a hub start, two session starts and a held call, bounded for a loaded machine
  }, 600_000);
});
