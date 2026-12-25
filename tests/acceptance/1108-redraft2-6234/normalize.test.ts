import { afterAll, expect, it } from 'vitest';
import { archive, failedRuns, heardBy, NOT_RECORDED, replay, script, TIMEOUT, world, type World } from './helpers.ts';

let w: World | undefined;
afterAll(async () => { await w?.close(); });

const PROMPT = 'Post the nightly build note to the builds channel and upload its log.';
const THEN = { at: '2026-12-01T09:14:07Z', dir: '/tmp/nightly-8812' };
const NOW = { at: '2026-12-21T16:02:55Z', dir: '/tmp/nightly-40411' };
const post = (t: typeof THEN) => ({ channel: 'builds', text: `Nightly ${t.at} passed; log at ${t.dir}/build.log` });
const upload = (t: typeof THEN) => `curl -s -F log=@${t.dir}/build.log -F at=${t.at} https://ci.shop.test/upload`;
const POSTED = '{"ok":true,"channel":"C0BUILDS","ts":"1764580447.000200"}';
const UPLOADED = 'uploaded build.log (4182 bytes) as nightly-1201';

it('#1108.b3120abf a call equal to a recorded one except for a timestamp and a temporary path gets the recorded result', async () => {
  w = await world();
  const tasks = await archive(w, [{ prompt: PROMPT, calls: [
    { tool: 'mcp__chat__post_message', input: post(THEN), result: POSTED },
    { tool: 'Bash', input: { command: upload(THEN), description: 'Upload the log' }, result: UPLOADED },
  ] }]);
  script(w, { [PROMPT]: [{ tool: 'mcp__chat__post_message', input: post(NOW) }, { tool: 'Bash', input: { command: upload(NOW) } }] });

  const report = await replay(w, tasks);

  const got = w.told().filter((t) => t.kind === 'tool').map((t) => ({ tool: t.tool, result: t.result, is_error: t.is_error }));
  expect(got.filter((g) => NOT_RECORDED.test(g.result ?? '')), 'no call that differs only in its timestamp and temporary path is refused as not in the recording').toEqual([]);
  expect(got.sort((a, b) => String(a.tool).localeCompare(String(b.tool))), 'each side\'s agent got the recorded results').toEqual([
    { tool: 'Bash', result: UPLOADED, is_error: false },
    { tool: 'Bash', result: UPLOADED, is_error: false },
    { tool: 'mcp__chat__post_message', result: POSTED, is_error: false },
    { tool: 'mcp__chat__post_message', result: POSTED, is_error: false },
  ]);
  expect(report.calls.map((c) => c.answered), 'the replay\'s record holds all four calls, answered').toEqual([true, true, true, true]);
  expect(report.diverged, 'nothing diverged').toEqual([]);
  expect(failedRuns(report), 'both runs finished').toEqual([]);
  expect(w.chat.heard.length, `your chat MCP server was reached: ${heardBy(w.chat)}`).toBe(0);
}, TIMEOUT);
