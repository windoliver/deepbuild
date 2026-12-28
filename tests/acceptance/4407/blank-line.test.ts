import { expect, test } from 'vitest';
import { AC, REPLY_MS, TEST_MS, cleanExit, deepMcpOnAStubHub, replyLine, toolCall } from './helpers.ts';

test(`${AC.blank} a blank line (\\n) the hub sends before a reply is skipped: deep mcp delivers that reply, then exits 0 with nothing on stderr`, async () => {
  const { hub, mcp } = await deepMcpOnAStubHub();
  mcp.write(toolCall(2, { n: 2 }));
  const [call] = await hub.callsBy(1, mcp);
  await hub.send(call!.connection, `\n${replyLine(call!, { after: 'a blank line' })}`);
  const answer = await mcp.answerTo(2, REPLY_MS);

  expect(answer?.result, `the reply sent after the blank line reaches the client within ${REPLY_MS / 1000} s; ${mcp.shown()}`).toMatchObject({ isError: false, structuredContent: { after: 'a blank line' } });
  expect(await mcp.endOfInput(hub), 'no unhandled rejection: once its input ends and the hub drops its connections, deep mcp exits with status 0 and an empty stderr').toEqual(cleanExit);
}, TEST_MS);

test(`${AC.blank} a blank line (\\r\\n) the hub sends between two replies is skipped: deep mcp delivers both replies, then exits 0 with nothing on stderr`, async () => {
  const { hub, mcp } = await deepMcpOnAStubHub();
  mcp.write(toolCall(2, { n: 2 }) + toolCall(3, { n: 3 }));
  const [first, second] = await hub.callsBy(2, mcp);
  await hub.send(first!.connection, `${replyLine(first!, { echo: first!.arguments })}\r\n${replyLine(second!, { echo: second!.arguments })}`);
  const answers = await mcp.answersTo([2, 3], REPLY_MS);

  expect(answers?.map((answer) => answer.result?.structuredContent), `both replies, with a blank line between them, reach the client within ${REPLY_MS / 1000} s; ${mcp.shown()}`).toEqual([{ echo: { n: 2 } }, { echo: { n: 3 } }]);
  expect(await mcp.endOfInput(hub), 'no unhandled rejection: once its input ends and the hub drops its connections, deep mcp exits with status 0 and an empty stderr').toEqual(cleanExit);
}, TEST_MS);
