import { expect, test } from 'vitest';
import { AC, FAST_FAIL_MS, REPLY_MS, TEST_MS, cleanExit, deepMcpOnAStubHub, failedCall, replyLine, toolCall } from './helpers.ts';

test(`${AC.malformed} a malformed line ({truncated) from the hub fails both calls in flight within 500 ms, the next call reconnects to the hub and succeeds, and deep mcp exits 0 with nothing on stderr`, async () => {
  const { hub, mcp } = await deepMcpOnAStubHub();
  mcp.write(toolCall(2, { n: 2 }) + toolCall(3, { n: 3 }));
  const [first] = await hub.callsBy(2, mcp);
  await hub.send(first!.connection, '{truncated\n');
  const failed = await mcp.answersTo([2, 3], FAST_FAIL_MS);

  expect(failed?.map(failedCall), `both calls in flight are answered as failed within ${FAST_FAIL_MS} ms of the malformed line, while the hub holds its connection open; ${mcp.shown()}`).toEqual([true, true]);

  mcp.write(toolCall(4, { n: 4 }));
  const again = await hub.callOn(first!.connection + 1, mcp);
  expect(again, `the next call reaches the hub on a new connection; the hub saw ${JSON.stringify(hub.calls)}; ${mcp.shown()}`).toMatchObject({ arguments: { n: 4 } });
  await hub.send(again!.connection, replyLine(again!, { reply: 'after reconnecting' }));
  const answer = await mcp.answerTo(4, REPLY_MS);

  expect(answer?.result, `the call after the malformed line succeeds; ${mcp.shown()}`).toMatchObject({ isError: false, structuredContent: { reply: 'after reconnecting' } });
  expect(await mcp.endOfInput(hub), 'no unhandled rejection: once its input ends and the hub drops its connections, deep mcp exits with status 0 and an empty stderr').toEqual(cleanExit);
}, TEST_MS);
