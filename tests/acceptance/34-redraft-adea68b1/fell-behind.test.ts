import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { allEvents, cleanup, control, makeHome, result, startHub, tempDir, waitFor, type Conn, type Hub, type Line } from '../16/helpers.ts';

afterEach(cleanup, 60_000);

const FRAMES_BEHIND_AT_MOST = 10_000;
const APPENDED_WHILE_STOPPED = 20_000;
const APPENDED_WITHIN_LIMIT = 9_900;
const SESSION = 'adea68b1-3434-4434-8434-343434343434';

function startTestHub(): Promise<Hub> {
  return startHub({ home: makeHome(), vfs: {}, env: { DEEP_HUB_TEST_CONFIRM: join(tempDir(), 'never-confirmed') } }, 60_000);
}

function transcriptOfPrompts(n: number): string {
  const file = join(tempDir(), 'prompts.jsonl');
  const lines = Array.from({ length: n }, (_, i) => JSON.stringify({ type: 'user', uuid: `p-${i}`, timestamp: new Date(Date.UTC(2026, 9, 21) + i).toISOString(), message: { role: 'user', content: `p${i}` } }));
  writeFileSync(file, `${lines.join('\n')}\n`);
  return file;
}

async function appendPrompts(cli: Conn, n: number): Promise<void> {
  const loaded = result(await cli.call('test.load', { backfill: { transcript: transcriptOfPrompts(n), session: SESSION, agent: 'claude-code' } }, 600_000));
  expect(loaded.backfilled, `BLOCKED: setup: test.load appended ${n} events`).toBe(n);
}

async function logPositionsAfter(cli: Conn, after: number): Promise<number[]> {
  return (await allEvents(cli)).map((e) => e.log_pos).filter((p) => p > after);
}

async function logEndOf(cli: Conn): Promise<number> {
  return (await allEvents(cli)).at(-1)?.log_pos ?? 0;
}

interface Subscription { sub: string; from: number }
interface Carried { positions: number[]; cut: Line | undefined }

async function subscribeAfter(conn: Conn, after: number): Promise<Subscription> {
  const from = conn.received.length;
  const reply = await conn.call('stream.subscribe', { after }, 30_000);
  expect(reply.result?.subscribed, `BLOCKED: setup: the hub refused a subscribe after ${after}: ${JSON.stringify(reply)}`).toBe(true);
  return { sub: reply.id as string, from };
}

function carriedBy(conn: Conn, s: Subscription): Carried {
  const out: Carried = { positions: [], cut: undefined };
  for (const r of conn.received.slice(s.from)) {
    const line = r.json;
    if (!line || line.id !== s.sub || 'result' in line) continue;
    if (line.event) out.positions.push(line.event.log_pos as number);
    else if (line.error && !out.cut) out.cut = line;
  }
  return out;
}

async function carriedUntilCutOrEnd(conn: Conn, s: Subscription, end: number, timeoutMs: number): Promise<Carried> {
  try {
    return await waitFor(() => { const c = carriedBy(conn, s); return c.cut !== undefined || c.positions.includes(end) ? c : undefined; }, timeoutMs, `a fell_behind cut-off or the frame at log_pos ${end}`);
  } catch {
    return carriedBy(conn, s);
  }
}

function firstOutOfPlace(expected: readonly number[], got: readonly number[]): string | null {
  const seen = new Set<number>();
  for (let i = 0; i < got.length; i++) {
    const p = got[i]!;
    if (seen.has(p)) return `log_pos ${p} arrived twice`;
    seen.add(p);
    if (p === expected[i]) continue;
    if (expected[i] !== undefined && !got.includes(expected[i]!)) return `the hub dropped its frames silently: log_pos ${expected[i]} was lost, the frame after log_pos ${i ? got[i - 1] : 'the subscribe'} was log_pos ${p}`;
    return `the frames came out of order: log_pos ${p} where log_pos ${String(expected[i])} belonged`;
  }
  return null;
}

function judgeStoppedConsumer(expected: readonly number[], carried: Carried): string | null {
  const misplaced = firstOutOfPlace(expected, carried.positions);
  if (misplaced) return `before any cut-off, ${misplaced}`;
  if (!carried.cut) {
    if (carried.positions.length >= expected.length) return `a consumer that stopped reading while ${expected.length} events were appended was never cut off with fell_behind: it was held all ${expected.length} frames behind`;
    return `the hub dropped its frames silently: log_pos ${expected[carried.positions.length]} was lost, with no fell_behind after the ${carried.positions.length} frames the consumer got`;
  }
  if (carried.cut.error?.code !== 'fell_behind') return `the consumer was cut off with ${JSON.stringify(carried.cut.error?.code)}, not fell_behind`;
  return null;
}

function judgeResumed(held: number, expected: readonly number[], got: readonly number[]): string | null {
  const again = got.find((p) => p <= held);
  if (again !== undefined) return `log_pos ${again}, which the consumer already held, arrived again after it reconnected after log_pos ${held}`;
  const misplaced = firstOutOfPlace(expected, got);
  if (misplaced) return `after reconnecting after log_pos ${held}, ${misplaced}`;
  if (got.length < expected.length) return `the hub dropped its frames silently: log_pos ${expected[got.length]} was lost, reconnecting after log_pos ${held} never delivered it`;
  return null;
}

async function resumeUntil(hub: Hub, held: number, end: number): Promise<{ positions: number[]; reconnects: number; refused: string | null }> {
  const positions: number[] = [];
  let at = held;
  for (let reconnects = 1; reconnects <= 20; reconnects++) {
    const conn = await control(hub, 'app');
    const s = await subscribeAfter(conn, at);
    const carried = await carriedUntilCutOrEnd(conn, s, end, 120_000);
    conn.close();
    positions.push(...carried.positions);
    if (carried.cut && carried.cut.error?.code !== 'fell_behind') return { positions, reconnects, refused: `reconnecting after log_pos ${at}, the consumer was cut off with ${JSON.stringify(carried.cut.error?.code)}` };
    if (!carried.cut || carried.positions.includes(end) || !carried.positions.length) return { positions, reconnects, refused: null };
    at = carried.positions.at(-1)!;
  }
  return { positions, reconnects: 20, refused: `the consumer was cut off on each of 20 reconnects before it reached log_pos ${end}` };
}

it('#34.adea68b1 a test consumer that stops reading while 20,000 events are appended is cut off with fell_behind, and on reconnecting after its last log_pos gets every event it missed, in order, none twice; a hub that drops its frames silently fails, naming the first log_pos lost', async () => {
  const hub = await startTestHub();
  const cli = await control(hub, 'cli');
  const start = await logEndOf(cli);
  const consumer = await control(hub, 'app');
  const s = await subscribeAfter(consumer, start);
  consumer.sock.pause();
  await appendPrompts(cli, APPENDED_WHILE_STOPPED);
  const end = await logEndOf(cli);
  const expected = await logPositionsAfter(cli, start);
  expect(expected.length, 'BLOCKED: setup: the log holds the 20,000 appended events after the consumer subscribed').toBeGreaterThanOrEqual(APPENDED_WHILE_STOPPED);
  consumer.sock.resume();
  const stopped = await carriedUntilCutOrEnd(consumer, s, end, 60_000);
  consumer.close();
  expect(judgeStoppedConsumer(expected, stopped)).toBeNull();
  const held = stopped.positions.at(-1) ?? start;
  const resumed = await resumeUntil(hub, held, end);
  expect(resumed.refused).toBeNull();
  const missed = expected.filter((p) => p > held);
  expect(judgeResumed(held, missed, resumed.positions.filter((p) => p <= end))).toBeNull();
}, 900_000);

it('#34.adea68b1 a test consumer that stops reading while 9,900 events are appended, never more than 10,000 frames behind, is not cut off with fell_behind and gets every one of them in order, none twice', async () => {
  const hub = await startTestHub();
  const cli = await control(hub, 'cli');
  const start = await logEndOf(cli);
  const consumer = await control(hub, 'app');
  const s = await subscribeAfter(consumer, start);
  consumer.sock.pause();
  await appendPrompts(cli, APPENDED_WITHIN_LIMIT);
  const end = await logEndOf(cli);
  const expected = await logPositionsAfter(cli, start);
  expect(expected.length, `BLOCKED: setup: no more than ${FRAMES_BEHIND_AT_MOST} events were appended after the consumer subscribed`).toBeLessThanOrEqual(FRAMES_BEHIND_AT_MOST);
  consumer.sock.resume();
  const carried = await carriedUntilCutOrEnd(consumer, s, end, 120_000);
  const misplaced = firstOutOfPlace(expected, carried.positions);
  const failure = carried.cut
    ? `a consumer ${expected.length} frames behind, not more than ${FRAMES_BEHIND_AT_MOST}, was cut off with ${JSON.stringify(carried.cut.error?.code)} after ${carried.positions.length} frames`
    : misplaced ?? (carried.positions.length < expected.length ? `the hub dropped its frames silently: log_pos ${expected[carried.positions.length]} was lost, with no fell_behind` : null);
  expect(failure).toBeNull();
}, 900_000);
