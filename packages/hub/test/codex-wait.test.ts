import { writeFileSync } from 'node:fs';
import { afterEach, expect, it } from 'vitest';
import { Agent, cleanup, CODEX_COVERED, codexPayload, codexThread, makeWorld, setup, startHub } from '../../../tests/acceptance/2855/helpers.ts';

afterEach(cleanup, 60_000);

it('a question Codex still waits on says to go on and how the answer comes, never to wait again at once', async () => {
  const w = makeWorld();
  await startHub(w);
  await setup(w);
  writeFileSync(w.configToml, '[mcp_servers.deep]\ntool_timeout_sec = 5\n');
  const t = codexThread(w);
  const agent = Agent.start(w, t.cwd);
  await agent.hook('codex', codexPayload(t, 'SessionStart'), t.cwd);
  await agent.mcp({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'codex-mcp-client', version: CODEX_COVERED } } });
  await agent.mcp({ method: 'notifications/initialized', params: {} });
  t.turn = crypto.randomUUID();
  await agent.hook('codex', codexPayload(t, 'UserPromptSubmit', { prompt: 'Pick a header colour.' }), t.cwd);
  const asking = { kind: 'choice', question: 'Which header colour?', options: [{ id: 'blue', label: 'Blue header' }, { id: 'green', label: 'Green header' }] };
  await agent.hook('codex', codexPayload(t, 'PreToolUse', { tool_name: 'mcp__deep__deep_ask', tool_input: asking, tool_use_id: 'call_asks' }), t.cwd);
  const { reply } = await agent.mcp({ id: 2, method: 'tools/call', params: { name: 'deep_ask', arguments: asking } });
  const note = (JSON.parse(String(reply?.result?.content?.[0]?.text ?? 'null')) as { note?: string } | null)?.note;
  expect(note, JSON.stringify(reply)).toMatch(/still waiting/i);
  expect(note).toMatch(/go on with what doesn't need it.*end your turn.*with the person's next message/is);
  expect(note).not.toMatch(/deep_wait/);
}, 240_000);
