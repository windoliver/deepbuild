import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FULL, TIMEOUT, isObject, livePair, none, playedOf, putEvidence, show, startDoor, useBuilds, useCertificate, useChildren, useClosers, useTemp, type JsonObject,
} from '../549/helpers.ts';
import { sameHashes } from '../551/helpers.ts';
import { DOC, ESSAY_MAX, RATE, SMALL_FRAME_BYTES, paddle, programs, rally, withText } from './fixtures.ts';
import { AC, SEAT_MS, client, joinButton, memberOf, refusal, sit, startRelay, useClients, useRelayBins, useRelays, type RelayAsk } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
const bin = useRelayBins();
const certs = useCertificate();
const temp = useTemp();
const closing = useClosers();
useChildren();
useRelays();
useClients();

const SLOW_FRAMES_PER_S = 30;
const CARRIED_STEPS = 240;
const numbersIn = (text: string): number[] => (text.replace(/,(?=\d{3})/g, '').match(/\d+/g) ?? []).map(Number);

async function refusedAtJoin(ask: RelayAsk, hello: (limits: JsonObject | null) => string | null, document: (relay: string) => JsonObject, named: (text: string) => string[], what: string): Promise<void> {
  const relay = await startRelay(bin('deep-relay'), certs(), ask);
  const ca = certs().ca;
  const probe = await client(relay.host, ca);
  const limits = isObject(probe.hello['limits']) ? probe.hello['limits'] : null;
  const wrong = hello(limits);
  expect(wrong, `${what}: the relay's hello names ${show(probe.hello['limits'] ?? null, 200)}`).toBeNull();
  probe.destroy();
  const door = await startDoor(relay.host, certs());
  closing(() => door.close());
  const evidence = temp();
  for (const p of programs()) putEvidence(evidence, p.bytes);
  const seat = { bin: builds.show(), evidence, document: document(door.url), relayCa: ca };
  const button = await joinButton(seat, door.host, what);
  const before = door.connections.length;
  const r = refusal(await sit({ ...seat, button, steps: 60 }, what, SEAT_MS), door.host, what);
  const f = [...r.failures];
  if (r.refused === 'none' || r.refused === null) f.push(`${what}: the Join prompt's refused is ${show(r.refused)}`);
  f.push(...named(r.text.split(door.host).join('the relay')).map((x) => `${what}: the Join prompt ${x}: "${r.text}"`));
  const frames = door.connections.filter((c) => c.id > before).flatMap((c) => c.sent).filter((m) => memberOf(m) === 'frame').length;
  if (frames) f.push(`${what}: the copy sent the relay ${frames} frames, where it is refused before any entry is sent`);
  none(f, what);
}

describe(`${AC[6]} a relay whose limits can't carry the piece is refused at Join, naming the relay host, the limit and what the piece needs`, () => {
  it(`${AC[6]} a relay whose hello names no limits is refused at Join before any entry is sent`, async () => {
    await refusedAtJoin(
      { planted: 'hello_no_limits' },
      (limits) => (limits && ('frames_per_s' in limits || 'frame_bytes' in limits) ? 'limits, where the planted relay\'s hello names none' : null),
      (relay) => paddle(DOC.paddle, { relay, timeout: 120 }),
      (text) => [...(/limit/i.test(text) ? [] : ['doesn\'t name the limits the hello lacks']), ...(numbersIn(text).includes(RATE) ? [] : [`doesn't name what the piece needs, ${RATE} frames a second`])],
      'AC6 a relay whose hello names no limits',
    );
  }, TIMEOUT);

  it(`${AC[6]} a relay whose frames_per_s is under the piece's 60 Hz step rate is refused at Join before any entry is sent`, async () => {
    await refusedAtJoin(
      { framesPerS: SLOW_FRAMES_PER_S },
      (limits) => (limits?.['frames_per_s'] === SLOW_FRAMES_PER_S ? null : `not frames_per_s ${SLOW_FRAMES_PER_S} (deep-relay --frames-per-s ${SLOW_FRAMES_PER_S})`),
      (relay) => paddle(DOC.paddle, { relay, timeout: 120 }),
      (text) => [
        ...(/frames? a second|frames_per_s/i.test(text) && numbersIn(text).includes(SLOW_FRAMES_PER_S) ? [] : [`doesn't name the limit, ${SLOW_FRAMES_PER_S} frames a second`]),
        ...(numbersIn(text).includes(RATE) ? [] : [`doesn't name what the piece needs, ${RATE} frames a second`]),
      ],
      'AC6 a relay whose frames_per_s is 30',
    );
  }, TIMEOUT);

  it(`${AC[6]} for a piece with a text control of max_bytes 16,384, a relay whose frame_bytes is 4,096 is refused at Join before any entry is sent`, async () => {
    await refusedAtJoin(
      { frameBytes: SMALL_FRAME_BYTES },
      (limits) => (limits?.['frame_bytes'] === SMALL_FRAME_BYTES ? null : `not frame_bytes ${SMALL_FRAME_BYTES} (deep-relay --frame-bytes ${SMALL_FRAME_BYTES})`),
      (relay) => withText(paddle(DOC.essay, { relay, timeout: 120 }), { essay: ESSAY_MAX }),
      (text) => [
        ...(/bytes|frame_bytes|\bB\b/.test(text) && numbersIn(text).includes(SMALL_FRAME_BYTES) ? [] : [`doesn't name the limit, a frame of ${SMALL_FRAME_BYTES} B`]),
        ...(numbersIn(text).some((n) => n >= ESSAY_MAX) ? [] : [`doesn't name what the piece needs, a frame of at least its text control's ${ESSAY_MAX} B`]),
      ],
      'AC6 a relay whose frame_bytes is 4,096, for a piece with a 16,384 B text control',
    );
  }, TIMEOUT);

  it(`${AC[6]} the same 4,096 B relay carries a piece with no text control`, async () => {
    const what = 'AC6 the 4,096 B relay and the paddle piece';
    const relay = await startRelay(bin('deep-relay'), certs(), { frameBytes: SMALL_FRAME_BYTES });
    const ca = certs().ca;
    const probe = await client(relay.host, ca);
    expect((probe.hello['limits'] as JsonObject | undefined)?.['frame_bytes'], `${what}: the relay's hello names frame_bytes ${SMALL_FRAME_BYTES} (deep-relay --frame-bytes ${SMALL_FRAME_BYTES})`).toBe(SMALL_FRAME_BYTES);
    probe.destroy();
    const door = await startDoor(relay.host, certs(), { signals: false });
    closing(() => door.close());
    const document = paddle(DOC.paddle, { relay: door.url, timeout: 120 });
    const stores: [string, string] = [temp(), temp()];
    for (const s of stores) for (const p of programs()) putEvidence(s, p.bytes);
    const pair = await livePair({ bins: [builds.show(), builds.show()], stores, linkFile: join(temp(), 'link'), document, steps: CARRIED_STEPS, plays: rally(2, CARRIED_STEPS), relayCa: ca }, what);
    const one = playedOf(pair.one.reply, `${what}: the first copy`);
    const two = playedOf(pair.two.reply, `${what}: the second copy`);
    const f: string[] = [];
    for (const c of [one, two]) if (c.ran < CARRIED_STEPS - 30) f.push(`${what}: copy ${c.player} ran ${c.ran} of ${CARRIED_STEPS} match steps before the match ended as ${String(c.end)}`);
    f.push(...sameHashes(one, two, `${what}: the two copies`, 2));
    const frames = door.connections.flatMap((c) => c.sent).filter((m) => memberOf(m) === 'frame');
    if (frames.length < CARRIED_STEPS) f.push(`${what}: only ${frames.length} frames crossed the relay`);
    const over = frames.filter((m) => m.bytes.length > SMALL_FRAME_BYTES).length;
    if (over) f.push(`${what}: ${over} frames passed the hello's frame_bytes ${SMALL_FRAME_BYTES}`);
    const closed = door.connections.flatMap((c) => c.received).filter((m) => m.member === 'closed').map((m) => m.json!['closed'] as JsonObject).filter((c) => c['reason'] !== 'left');
    if (closed.length) f.push(`${what}: the relay closed a copy for ${show(closed, 200)}`);
    none(f, what);
  }, TIMEOUT);
});
