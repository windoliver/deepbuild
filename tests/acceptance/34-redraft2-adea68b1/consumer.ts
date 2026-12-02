import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { allEvents, control, makeHome, result, sleep, startHub, tempDir, type Conn, type Hub, type Line } from '../16/helpers.ts';

export const BEHIND_LIMIT = 10_000;
export const FELL_BEHIND = 'fell_behind';

export async function hubWithTestLoad(): Promise<Hub> {
  return startHub({ home: makeHome(), vfs: {} }, 60_000);
}

export function promptTranscript(prompts: number): string {
  const file = join(tempDir(), 'prompts.jsonl');
  const start = Date.UTC(2026, 9, 21);
  const lines = Array.from({ length: prompts }, (_, i) => JSON.stringify({
    type: 'user', uuid: `p-${i}`, timestamp: new Date(start + i).toISOString(), message: { role: 'user', content: `prompt number ${i}` },
  }));
  writeFileSync(file, `${lines.join('\n')}\n`);
  return file;
}

export async function appendPromptsThroughBackfill(cli: Conn, prompts: number): Promise<number> {
  const loaded = result(await cli.call('test.load', { backfill: { transcript: promptTranscript(prompts), session: randomUUID(), agent: 'claude-code' } }, 600_000));
  return Number(loaded.backfilled);
}

export async function logPositions(cli: Conn): Promise<number[]> {
  return (await allEvents(cli)).map((event) => event.log_pos);
}

export interface Consumer { conn: Conn; scanned: number; sub: string; frames: number[]; bytes: number[]; cuts: { afterFrames: number; error: Line }[] }

async function subscribeAfter(consumer: Consumer, after: number): Promise<void> {
  const id = `consumer-${randomUUID()}`;
  const from = consumer.conn.received.length;
  consumer.sub = id;
  consumer.conn.send({ v: 1, id, method: 'stream.subscribe', params: { after } });
  const reply = await consumer.conn.seek((line) => line.id === id && ('result' in line || 'error' in line), from, 120_000);
  if (!reply?.json) throw Error(`BLOCKED: no reply to stream.subscribe after ${after} within 120 s`);
  if (reply.json.error) throw Error(`BLOCKED: stream.subscribe after ${after} was refused: ${JSON.stringify(reply.json.error)}`);
}

export async function openConsumerAfter(hub: Hub, after: number): Promise<Consumer> {
  const conn = await control(hub, 'app');
  const consumer: Consumer = { conn, scanned: conn.received.length, sub: '', frames: [], bytes: [], cuts: [] };
  await subscribeAfter(consumer, after);
  return consumer;
}

export function stopReading(consumer: Consumer): void {
  consumer.conn.sock.pause();
}

function takeLines(consumer: Consumer): boolean {
  let cut = false;
  while (consumer.scanned < consumer.conn.received.length) {
    const got = consumer.conn.received[consumer.scanned++]!;
    const line = got.json;
    if (!line || line.id !== consumer.sub) continue;
    if (line.event) {
      consumer.frames.push(line.event.log_pos as number);
      consumer.bytes.push(Buffer.byteLength(got.raw) + 1);
    } else if (line.error?.code === FELL_BEHIND) {
      consumer.cuts.push({ afterFrames: consumer.frames.length, error: line.error });
      cut = true;
    }
  }
  return cut;
}

export async function readAgainUntil(consumer: Consumer, end: number, resumeFrom: number): Promise<void> {
  consumer.conn.sock.resume();
  const quietLimit = 20_000;
  const overall = Date.now() + 480_000;
  let lastProgress = Date.now();
  let seen = consumer.frames.length;
  for (;;) {
    if (takeLines(consumer)) {
      if (consumer.cuts.length > 50) return;
      await subscribeAfter(consumer, consumer.frames.at(-1) ?? resumeFrom);
      lastProgress = Date.now();
      continue;
    }
    if (consumer.frames.length !== seen) { seen = consumer.frames.length; lastProgress = Date.now(); }
    if (consumer.frames.includes(end)) return;
    if (consumer.conn.ended || Date.now() - lastProgress > quietLimit || Date.now() > overall) return;
    await sleep(50);
  }
}

export interface Judged { firstLost: number | undefined; firstTwice: number | undefined; firstOutOfOrder: number | undefined }

export function judgeAgainstLog(frames: number[], expected: number[]): Judged {
  const got = new Set(frames);
  const firstLost = expected.find((pos) => !got.has(pos));
  const counted = new Set<number>();
  const firstTwice = frames.find((pos) => { if (counted.has(pos)) return true; counted.add(pos); return false; });
  const firstOutOfOrder = frames.find((pos, i) => i > 0 && pos <= frames[i - 1]!);
  return { firstLost, firstTwice, firstOutOfOrder };
}

export function bytesBeforeFirstCut(consumer: Consumer): number {
  const upTo = consumer.cuts[0]?.afterFrames ?? consumer.frames.length;
  return consumer.bytes.slice(0, upTo).reduce((sum, b) => sum + b, 0);
}
