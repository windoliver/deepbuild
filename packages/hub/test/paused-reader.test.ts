import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { asApp, asCli, cleanup, Confirmer, confirmEnv, framesOf, logEnd, makeHome, result, startHub, tempDir, waitFor, type Line } from '../../../tests/acceptance/34/helpers.ts';

afterEach(cleanup, 60_000);

function prompts(n: number): string {
  const file = join(tempDir(), 'prompts.jsonl');
  const lines = Array.from({ length: n }, (_, i) => JSON.stringify({ type: 'user', uuid: `u-${i}`, timestamp: new Date(Date.UTC(2026, 9, 21) + i).toISOString(), message: { role: 'user', content: `prompt ${i}` } }));
  writeFileSync(file, `${lines.join('\n')}\n`);
  return file;
}

it('an app that subscribes and stops reading while 12,000 events are appended leaves the hub answering every other connection, and when it reads again it gets every event in order or is cut off with fell_behind, never dropped silently', async () => {
  const hub = await startHub({ home: makeHome(), vfs: {}, env: confirmEnv(new Confirmer()) });
  const cli = await asCli(hub);
  const reader = await asApp(hub);
  const from = reader.received.length;
  const sub = (await reader.call('stream.subscribe', { after: 0 }, 20_000)).id as string;
  reader.sock.pause();
  const loaded = result(await cli.call('test.load', { backfill: { transcript: prompts(12_000), session: 'c0ffee00-1111-2222-3333-444455556666', agent: 'claude-code' } }, 30_000));
  expect(loaded.backfilled, 'the backfill appended its 12,000 events while a subscribed app read nothing').toBe(12_000);
  const page = result(await cli.call('events.read', { after: 0, limit: 10 }, 10_000));
  expect((page.events as Line[]).length, 'events.read on another connection is answered').toBe(10);
  reader.sock.resume();
  const end = await logEnd(cli);
  await waitFor(() => { const got = framesOf(reader, sub, from); return got.cut !== undefined || got.frames.at(-1) === end; }, 30_000, `the reader's frames up to ${end} or its fell_behind cut-off`);
  const { frames, cut } = framesOf(reader, sub, from);
  const lost = frames.findIndex((p, i) => p !== i + 1);
  expect(lost, `frame ${lost} skipped a log_pos: ${frames[lost - 1]} then ${frames[lost]}`).toBe(-1);
  if (!cut) expect(frames.length, 'with no fell_behind, every event reached the reader').toBe(end);
}, 120_000);
