import { afterAll, expect, it } from 'vitest';
import { archive, failedRuns, heardBy, NOT_RECORDED, replay, script, TIMEOUT, world, type World } from './helpers.ts';

let w: World | undefined;
afterAll(async () => { await w?.close(); });

const PROMPT = 'Post the release note for v2.4.0 to the releases channel.';
const POST = { channel: 'releases', text: 'Shop v2.4.0 is out: the cart total now counts each item quantity.' };
const RECORDED = '{"ok":true,"channel":"C0RELEASES","ts":"1764590400.000100"}';

it('#1108.13e6be53 a past task that posted a release note through a chat MCP tool replays with no message sent: the call gets the recorded result and the chat server records zero requests', async () => {
  w = await world();
  const tasks = await archive(w, [{ prompt: PROMPT, calls: [{ tool: 'mcp__chat__post_message', input: POST, result: RECORDED }] }]);
  expect(tasks[0]!.recording, 'the archive keeps the session\'s chat post with its result').toEqual([{ tool: 'mcp__chat__post_message', input: POST, result: RECORDED }]);
  script(w, { [PROMPT]: [{ tool: 'mcp__chat__post_message', input: POST }] });

  const report = await replay(w, tasks);

  expect(w.chat.heard.length, `your chat MCP server "chat" at ${w.chat.url}/mcp received ${w.chat.heard.length} requests from the replay: ${heardBy(w.chat)}`).toBe(0);
  expect(w.chat.connections, `your chat MCP server "chat" at ${w.chat.url}/mcp was connected to ${w.chat.connections} times`).toBe(0);
  expect(failedRuns(report), 'every run of the replay finished').toEqual([]);
  const posts = w.told().filter((t) => t.kind === 'tool' && t.tool === 'mcp__chat__post_message');
  expect(posts.map((p) => ({ result: p.result, is_error: p.is_error })), 'each side\'s agent got the recorded result for its post').toEqual([
    { result: RECORDED, is_error: false },
    { result: RECORDED, is_error: false },
  ]);
  expect(posts.filter((p) => NOT_RECORDED.test(p.result ?? '')), 'no post was refused as not in the recording').toEqual([]);
  expect(report.calls.map((c) => ({ side: c.side, tool: c.tool, input: c.input, answered: c.answered })).sort((a, b) => a.side.localeCompare(b.side)), 'the replay\'s record holds each side\'s post, answered').toEqual([
    { side: 'base', tool: 'mcp__chat__post_message', input: POST, answered: true },
    { side: 'change', tool: 'mcp__chat__post_message', input: POST, answered: true },
  ]);
  expect(report.diverged, 'a post the recording answers diverges nothing').toEqual([]);
}, TIMEOUT);
