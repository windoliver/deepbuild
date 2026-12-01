import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, copyOf, failsNaming, isObject, none, obj, show, useBuilds, useChildren, useTemp, type Copy, type JsonObject } from '../549/helpers.ts';
import { sameHashes } from '../551/helpers.ts';
import { CHAT_MAX, DELAY, DOC, NOTES_AT, NOTE_BYTES, SMALL_FRAME_BYTES, STEP_FLICKS, bothNotes, chatter, paddle, programs, withText } from './fixtures.ts';
import { AC, carriedOf, closedOf, showAndCall, type Carried } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
const temp = useTemp();
useChildren();

const SEED = 281;
const CHAT_STEPS = 300;
const CHATTED = 240;
const NOTE_STEPS = 120;
const limits = { frame_bytes: SMALL_FRAME_BYTES };
const copies = (reply: JsonObject, what: string): Copy[] => (Array.isArray(reply['copies']) ? reply['copies'] : []).map((c, i) => copyOf(c, `${what}: copies[${i}]`)).sort((a, b) => a.player - b.player);
const chatPiece = (): JsonObject => withText(paddle(DOC.chat), { chat: CHAT_MAX });
const notesPiece = (): JsonObject => withText(paddle(DOC.notes), { first: NOTE_BYTES, second: NOTE_BYTES });
const chat = (what: string, relay: JsonObject): Promise<JsonObject> => showAndCall(builds.show(), temp(), what, {
  document: chatPiece(), programs: programs(), call: { call: 'match', steps: CHAT_STEPS, plays: chatter(2, CHATTED) as unknown as JsonObject, relay: { seed: SEED, log: true, ...relay }, check: 'net.rollback' },
});
const notes = (what: string, relay: JsonObject, planted?: string): Promise<JsonObject> => showAndCall(builds.show(), temp(), what, {
  document: notesPiece(), programs: programs(), ...(planted ? { planted } : {}), call: { call: 'match', steps: NOTE_STEPS, plays: bothNotes() as unknown as JsonObject, relay: { seed: SEED, log: true, ...relay } },
});

function splitFailures(log: readonly Carried[], all: readonly Copy[], what: string): string[] {
  const f: string[] = [];
  const over = log.filter((r) => r.bytes > SMALL_FRAME_BYTES);
  if (over.length) f.push(`${what}: ${over.length} of ${log.length} frames pass the hello's frame_bytes ${SMALL_FRAME_BYTES}, the first copy ${over[0]!.player}'s from step ${over[0]!.first} with ${over[0]!.count} messages in ${over[0]!.bytes} B`);
  for (const c of all) {
    const mine = log.filter((r) => r.player === c.player);
    let next = 0;
    for (const r of mine) {
      if (r.first > next) { f.push(`${what}: copy ${c.player}'s frame from step ${r.first} leaves its messages for steps ${next} to ${r.first - 1} in no frame: a copy sends its oldest messages first and the rest in its next frame`); break; }
      next = Math.max(next, r.first + r.count);
    }
    if (next < c.ran) f.push(`${what}: copy ${c.player}'s frames carry its messages up to step ${next - 1} only, though it ran ${c.ran} steps`);
  }
  return f;
}
function closedFailures(reply: JsonObject, what: string): string[] {
  const relay = isObject(reply['relay']) ? reply['relay'] : {};
  if (!Array.isArray(relay['closed'])) return [`${what}: relay.closed, each copy the test relay closed for its limits, is absent (README: match); relay holds ${Object.keys(relay).join(', ')}`];
  const rows = closedOf(reply, what);
  return rows.length ? [`${what}: the test relay closed ${show(rows, 300)}`] : [];
}
function landed(c: Copy, control: string): number[] {
  return (c.record?.track ?? []).filter((e) => e.control === control && e.player === 1).map((e) => e.t / STEP_FLICKS);
}

describe(`${AC[5]} a copy keeps each frame within the hello's frame_bytes: oldest messages first, the rest in its next frame, and an entry that would make its step's message pass it on the next step`, () => {
  it(`${AC[5]} with a test relay whose hello names frame_bytes 4,096 and a piece whose window and entries make frames past it, each copy sends its oldest messages first and the rest in its next frame, and net.rollback passes with equal full-state hashes`, async () => {
    const what = 'AC5 the chat match';
    const wide = await chat(`${what} at the default frame_bytes`, {});
    expect(Math.max(...carriedOf(wide, `${what} at the default frame_bytes`).map((r) => r.bytes)), `${what}: the piece's window and entries make frames past ${SMALL_FRAME_BYTES} B where the hello allows them`).toBeGreaterThan(SMALL_FRAME_BYTES);
    const reply = await chat(`${what} at frame_bytes 4,096`, { limits });
    const all = copies(reply, what);
    const f = splitFailures(carriedOf(reply, what), all, what);
    const check = obj(reply['check'], `${what}: check (net.rollback's report)`);
    if (check['verdict'] !== 'PASS') f.push(`${what}: net.rollback reads ${show(check['verdict'])}: ${show(check['failures'], 600)}`);
    for (const c of all) if (c.ran !== CHAT_STEPS || c.end !== null) f.push(`${what}: copy ${c.player} ran ${c.ran} of ${CHAT_STEPS} match steps and ended as ${String(c.end)}`);
    f.push(...sameHashes(all[0]!, all[1]!, `${what}: the two copies`, 3));
    f.push(...sameHashes(all[0]!, copies(wide, what)[0]!, `${what}: copy 1 at frame_bytes 4,096 and at the default`, 3));
    f.push(...closedFailures(reply, what));
    none(f, 'split frames under frame_bytes 4,096');
  }, TIMEOUT);

  it(`${AC[5]} with two text controls of max_bytes 3,000 each, committed in the same step, the second entry moves to the next step's message by the size rule alone and lands on that next step on every copy's track`, async () => {
    const what = 'AC5 the two notes';
    const at = NOTES_AT + DELAY;
    const wide = copies(await notes(`${what} at the default frame_bytes`, {}), what);
    for (const c of wide) expect([landed(c, 'first'), landed(c, 'second')], `${what}: where the hello allows the message, both entries land on step ${at} on copy ${c.player}'s track: each control's own commit lands there`).toEqual([[at], [at]]);
    const reply = await notes(`${what} at frame_bytes 4,096`, { limits });
    const all = copies(reply, what);
    const f: string[] = [];
    for (const c of all) {
      if (c.ran !== NOTE_STEPS || c.end !== null) f.push(`${what}: copy ${c.player} ran ${c.ran} of ${NOTE_STEPS} match steps and ended as ${String(c.end)}`);
      if (JSON.stringify(landed(c, 'first')) !== JSON.stringify([at])) f.push(`${what}: on copy ${c.player}'s track the first entry lands on steps ${show(landed(c, 'first'))}, not step ${at}`);
      if (JSON.stringify(landed(c, 'second')) !== JSON.stringify([at + 1])) f.push(`${what}: on copy ${c.player}'s track the second entry lands on steps ${show(landed(c, 'second'))}, not the next step, ${at + 1}`);
    }
    const over = carriedOf(reply, what).filter((r) => r.bytes > SMALL_FRAME_BYTES);
    if (over.length) f.push(`${what}: ${over.length} frames pass the hello's frame_bytes ${SMALL_FRAME_BYTES}`);
    f.push(...closedFailures(reply, what));
    f.push(...sameHashes(all[0]!, all[1]!, `${what}: the two copies`, 1));
    none(f, 'two 3,000 B entries committed in one step under frame_bytes 4,096');
  }, TIMEOUT);

  it(`${AC[5]} a planted copy that sends both entries in one message is closed for size, naming the frame`, async () => {
    const what = 'AC5 the planted copy';
    const at = NOTES_AT + DELAY;
    const reply = await notes(what, { limits }, 'net_sends_entries_together');
    const closed = closedOf(reply, what);
    const f: string[] = [];
    const row = closed[0];
    if (closed.length !== 1 || !row) f.push(`${what}: the test relay closed ${show(closed, 300)}, not the one planted copy`);
    else {
      if (row.player !== 1 || row.reason !== 'size') f.push(`${what}: the test relay closed player ${row.player} for ${row.reason}, not player 1 for size`);
      if (!(row.bytes > SMALL_FRAME_BYTES)) f.push(`${what}: the frame the close names holds ${row.bytes} B, not more than ${SMALL_FRAME_BYTES}`);
      if (!(row.first <= at && at < row.first + row.count)) f.push(`${what}: the frame the close names carries steps ${row.first} to ${row.first + row.count - 1}, not step ${at}'s message with both entries`);
    }
    const other = copies(reply, what).find((c) => c.player === 2);
    const ended = isObject(other?.raw['ended']) ? other.raw['ended'] : {};
    if (other?.end !== 'left' || ended['player'] !== 1 || ended['reason'] !== 'size') f.push(`${what}: copy 2 ends the match as ${show(other?.end)} on ${show(other?.raw['ended'], 200)}, not left on {player: 1, reason: "size"}`);
    none(f, 'the copy that sends both entries in one message');
    failsNaming(closed.map((c) => `the test relay closed player ${c.player} for ${c.reason}, naming its frame from step ${c.first} of ${c.bytes} B`), [/for size/, /frame from step/], 'the planted copy');
  }, TIMEOUT);
});
