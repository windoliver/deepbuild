import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, it } from 'vitest';
import {
  answer, builtOrBlocked, Claude, cleanup, control, doctorStopHold, REPO, setStopTimeout, setUp, startHub, within, type Hub, type World, makeWorld,
} from '../acceptance/18-redraft-stophold/helpers.ts';

const STOP_WORDS = 'I asked you which colour the banner should be; I will change it once you answer.';
const GRACE_PAST_MS = 10_000;
const covered = (): string => (JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions.at(-1)!;

let w: World;
const t0 = Date.now();
const redact = (text: string): string => [w.home, w.tmp, homedir()].reduce((s, p) => s.split(p).join('~'), text);
const print = (label: string, value: unknown): void => {
  console.log(`MEASURE ${JSON.stringify({ label, ms: Date.now() - t0, at: new Date().toISOString(), value: JSON.parse(redact(JSON.stringify(value))) })}`);
};
const settings = (): unknown => JSON.parse(readFileSync(w.settings, 'utf8'));
const both = async (hub: Hub, label: string): Promise<void> => {
  print(`${label}: settings`, settings());
  print(`${label}: health`, await control(hub, 'health'));
};

describe('measurement only, not an acceptance test: the stop-hold readings around a 65 s edit, replaying the redraft\'s steps', () => {
  afterAll(cleanup, 120_000);

  it('prints the settings and health before and after the 65 s edit, inside and past the hub\'s call grace', async () => {
    builtOrBlocked();
    w = makeWorld();
    await setUp(w);
    print('after setup: settings', settings());
    setStopTimeout(w, 60);
    const hub = await startHub(w);
    await both(hub, '1 at hub start, 60 s');
    print('2 doctor at 60 s', await doctorStopHold(w));

    const claude = new Claude(w);
    print('3 SessionStart', await claude.hook('SessionStart', { source: 'startup', model: 'claude-sonnet-5-6' }));
    print('3 UserPromptSubmit', await claude.hook('UserPromptSubmit', { prompt: 'Make the banner a colour I like; ask me which before you change it.' }));
    print('3 initialize', await claude.mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: covered() } } }));
    await claude.mcp({ jsonrpc: '2.0', method: 'notifications/initialized' });
    const args = {
      kind: 'choice', question: 'Which colour should the banner be?',
      options: [{ id: 'teal', label: 'Teal' }, { id: 'amber', label: 'Amber' }],
      recommended: null, steps: null, where: null, why: null, check: null, thread: null, subject: null,
    };
    const toolUse = `toolu_${claude.session.replaceAll('-', '').slice(0, 20)}`;
    print('3 PreToolUse deep_ask', await claude.hook('PreToolUse', { tool_name: 'mcp__deepbuild__deep_ask', tool_input: args, tool_use_id: toolUse }));
    const asked = await claude.mcp({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'deep_ask', arguments: args } });
    print('3 deep_ask reply', asked);
    print('3 PostToolUse deep_ask', await claude.hook('PostToolUse', { tool_name: 'mcp__deepbuild__deep_ask', tool_input: args, tool_use_id: toolUse, tool_response: asked['result'] ?? null }));
    const ask = /ask:[0-9A-Za-z]+/.exec(JSON.stringify(asked))?.[0];
    const stop = claude.fire('Stop', { stop_hook_active: false, last_assistant_message: STOP_WORDS });
    await stop.started;
    print('3 Stop within 30 s', await within(stop.ran, 30_000));
    if (ask) await answer(hub, ask, 'teal');
    print('3 Stop runs', await stop.ran);
    await claude.exit();
    await both(hub, '3 after the session, before the edit');

    setStopTimeout(w, 65);
    await both(hub, '4 just after the 65 s edit');
    print('4 doctor just after the 65 s edit', await doctorStopHold(w));
    await new Promise((done) => setTimeout(done, GRACE_PAST_MS));
    await both(hub, '4 10 s after the edit, no call since');

    setStopTimeout(w, 65);
    await both(hub, '5 a second 65 s edit, made past the grace');
    await new Promise((done) => setTimeout(done, GRACE_PAST_MS));
    await both(hub, '5 10 s after the second edit');
    print('5 doctor after the second edit', await doctorStopHold(w));
  }, 900_000);
});
