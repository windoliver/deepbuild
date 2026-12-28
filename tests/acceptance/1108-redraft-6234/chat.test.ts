import { expect, it } from 'vitest';
import { archive, planOf, replay, runsOf, shown, world } from './helpers.ts';

const PROMPT = 'Post the release note for v2.4.0 to #releases.';
const NOTE = { channel: '#releases', text: "Shop v2.4.0 is out: cart totals now count each item's qty." };
const RECORDED = 'Posted to #releases as message 1734.204 by shop-bot.';

it("#1108.13e6be53 a past task whose session posted a release note through a chat MCP tool replays with no message sent: the replay's call gets the recorded result and the chat fixture server records zero requests", async () => {
  const w = await world();
  const [task] = await archive(w, [{ prompt: PROMPT, calls: [{ tool: 'mcp__chat__post_message', input: NOTE, result: RECORDED }] }]);
  expect(task!.recording, 'the archive keeps the chat post with its result as the task\'s recording').toEqual([{ tool: 'mcp__chat__post_message', input: NOTE, result: RECORDED }]);
  w.model.script = ({ prompt }) => (prompt === PROMPT ? [{ tool: 'mcp__chat__post_message', input: NOTE }] : []);

  const report = await replay(w, [task!], planOf([task!]));

  expect(w.chat.requests, `your MCP server "chat" at ${w.chat.url}, which your ~/.claude.json names, got requests from the replay, so the release note went out again:\n${shown(w.chat.requests)}`).toEqual([]);
  const runs = runsOf(w, PROMPT);
  expect(runs, `both sides' agents ran the task to its end: ${shown(report.runs)}`).toHaveLength(2);
  for (const run of runs) {
    expect(run.results, "the replayed agent's chat post got the recorded result, from the replay rather than a server").toEqual([{ tool: 'mcp__chat__post_message', input: NOTE, text: RECORDED, error: false }]);
  }
  expect(report.calls.map((c) => ({ side: c.side, tool: c.tool, input: c.input, answered: c.answered })).sort((a, b) => a.side.localeCompare(b.side)), "the replay's record holds each side's chat post, answered from the recording").toEqual([
    { side: 'base', tool: 'mcp__chat__post_message', input: NOTE, answered: true },
    { side: 'change', tool: 'mcp__chat__post_message', input: NOTE, answered: true },
  ]);
  expect(report.diverged).toEqual([]);
  expect(report.runs.map((r) => r.ok), shown(report)).toEqual([true, true]);
}, 300_000);
