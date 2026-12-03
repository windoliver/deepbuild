import { expect, test } from 'vitest';
import { AC, FAST_FAIL_MS, REPLY_MS, TEST_MS, cleanExit, deepMcpOnAStubHub, failedCall, replyLine, toolCall } from './helpers.ts';

test(`${AC.planted} one deep mcp process does what a planted mcp.ts with JSON.parse(text) unguarded cannot: it delivers a reply sent after a blank line, fails the call in flight at a malformed line within 500 ms, and answers the next call over a new connection`, async () => {
  const { hub, mcp } = await deepMcpOnAStubHub();
  mcp.write(toolCall(2, { n: 2 }));
  const [first] = await hub.callsBy(1, mcp);
  await hub.send(first!.connection, `\n${replyLine(first!, { reply: 'after a blank line' })}`);
  const delivered = await mcp.answerTo(2, REPLY_MS);
  expect(delivered?.result, `the reply sent after the blank line reaches the client within ${REPLY_MS / 1000} s; ${mcp.shown()}`).toMatchObject({ isError: false, structuredContent: { reply: 'after a blank line' } });

  mcp.write(toolCall(3, { n: 3 }));
  await hub.callsBy(2, mcp);
  await hub.send(first!.connection, '{truncated\n');
  const failed = await mcp.answerTo(3, FAST_FAIL_MS);
  expect(failedCall(failed), `the call in flight is answered as failed within ${FAST_FAIL_MS} ms of the malformed line; ${mcp.shown()}`).toBe(true);

  mcp.write(toolCall(4, { n: 4 }));
  const again = await hub.callOn(first!.connection + 1, mcp);
  expect(again, `the next call reaches the hub on a new connection; the hub saw ${JSON.stringify(hub.calls)}; ${mcp.shown()}`).toMatchObject({ arguments: { n: 4 } });
  await hub.send(again!.connection, replyLine(again!, { reply: 'after reconnecting' }));
  const answer = await mcp.answerTo(4, REPLY_MS);
  expect(answer?.result, `the call after the malformed line succeeds; ${mcp.shown()}`).toMatchObject({ isError: false, structuredContent: { reply: 'after reconnecting' } });
  expect(await mcp.endOfInput(hub), 'no unhandled rejection: once its input ends and the hub drops its connections, deep mcp exits with status 0 and an empty stderr').toEqual(cleanExit);
}, TEST_MS);
