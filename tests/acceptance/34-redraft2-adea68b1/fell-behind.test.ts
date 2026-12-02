import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, control } from '../16/helpers.ts';
import {
  appendPromptsThroughBackfill, BEHIND_LIMIT, bytesBeforeFirstCut, hubWithTestLoad, judgeAgainstLog, logPositions, openConsumerAfter,
  readAgainUntil, stopReading,
} from './consumer.ts';

afterEach(cleanup, 60_000);

const FLOOD = 20_000;
const UNDER_LIMIT = 8_000;
const BYTES_LIMIT = 8 << 20;

describe('#34.adea68b1 a consumer more than 10,000 frames behind is cut off with fell_behind, never dropped silently, and resumes from its last log_pos', () => {
  it('#34.adea68b1 a consumer that stops reading while 20,000 events are appended is cut off with fell_behind, and subscribing again after its last log_pos it gets every event it missed, in order, none twice', async () => {
    const hub = await hubWithTestLoad();
    const cli = await control(hub, 'cli');
    const after = (await logPositions(cli)).at(-1) ?? 0;
    const consumer = await openConsumerAfter(hub, after);
    stopReading(consumer);
    const appended = await appendPromptsThroughBackfill(cli, FLOOD);
    if (appended !== FLOOD) throw Error(`BLOCKED: the backfill appended ${appended} events, not ${FLOOD}`);
    const missed = (await logPositions(cli)).filter((pos) => pos > after);
    if (missed.length < FLOOD) throw Error(`BLOCKED: the log holds ${missed.length} events after log_pos ${after}, fewer than the ${FLOOD} appended`);
    const end = missed.at(-1)!;
    await readAgainUntil(consumer, end, after);
    const got = consumer.frames.filter((pos) => pos <= end);
    const judged = judgeAgainstLog(got, missed);
    const how = `${got.length} frames of the ${missed.length} events after log_pos ${after}, ${consumer.cuts.length} fell_behind cut-offs (after ${consumer.cuts.map((c) => c.afterFrames).join(', ') || 'none'} frames)`;
    expect(judged.firstLost, `the consumer never got log_pos ${String(judged.firstLost)}, the first log_pos lost${consumer.cuts.length ? '' : ', and no fell_behind cut-off came: its frames were dropped silently'}; ${how}`).toBeUndefined();
    expect(consumer.cuts.length, `the consumer was never cut off with fell_behind; ${how}`).toBeGreaterThan(0);
    expect(judged.firstTwice, `log_pos ${String(judged.firstTwice)} reached the consumer twice; ${how}`).toBeUndefined();
    expect(judged.firstOutOfOrder, `log_pos ${String(judged.firstOutOfOrder)} reached the consumer out of order; ${how}`).toBeUndefined();
    expect(got.length, `the consumer got exactly the events it missed; ${how}`).toBe(missed.length);
    consumer.conn.close();
    cli.close();
  }, 900_000);

  it('#34.adea68b1 a consumer that stops reading while 8,000 events are appended, never more than 10,000 frames behind, is not cut off and gets every event in order, none twice', async () => {
    const hub = await hubWithTestLoad();
    const cli = await control(hub, 'cli');
    const after = (await logPositions(cli)).at(-1) ?? 0;
    const consumer = await openConsumerAfter(hub, after);
    stopReading(consumer);
    const appended = await appendPromptsThroughBackfill(cli, UNDER_LIMIT);
    if (appended !== UNDER_LIMIT) throw Error(`BLOCKED: the backfill appended ${appended} events, not ${UNDER_LIMIT}`);
    const missed = (await logPositions(cli)).filter((pos) => pos > after);
    if (missed.length > BEHIND_LIMIT) throw Error(`BLOCKED: the log holds ${missed.length} events after log_pos ${after}, more than ${BEHIND_LIMIT}, so the consumer may rightly be cut off`);
    const end = missed.at(-1)!;
    await readAgainUntil(consumer, end, after);
    if (consumer.cuts.length && bytesBeforeFirstCut(consumer) >= BYTES_LIMIT) throw Error(`BLOCKED: the frames held for the consumer came to ${bytesBeforeFirstCut(consumer)} bytes, past the design's 8 MiB, so the cut-off is the bytes' and not the frames'`);
    const got = consumer.frames.filter((pos) => pos <= end);
    const judged = judgeAgainstLog(got, missed);
    const how = `${got.length} frames of the ${missed.length} events after log_pos ${after}`;
    expect(consumer.cuts.length, `the consumer was cut off with fell_behind after ${String(consumer.cuts[0]?.afterFrames)} frames though never more than ${BEHIND_LIMIT} behind: ${JSON.stringify(consumer.cuts[0]?.error)}`).toBe(0);
    expect(judged.firstLost, `the consumer never got log_pos ${String(judged.firstLost)}, the first log_pos lost; ${how}`).toBeUndefined();
    expect(judged.firstTwice, `log_pos ${String(judged.firstTwice)} reached the consumer twice; ${how}`).toBeUndefined();
    expect(judged.firstOutOfOrder, `log_pos ${String(judged.firstOutOfOrder)} reached the consumer out of order; ${how}`).toBeUndefined();
    expect(got.length, `the consumer got exactly the events appended; ${how}`).toBe(missed.length);
    consumer.conn.close();
    cli.close();
  }, 900_000);
});
