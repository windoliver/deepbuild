import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, failsNaming, isObject, none, putEvidence, show, startDoor, useBuilds, useCertificate, useChildren, useClosers, useTemp } from '../549/helpers.ts';
import { DOC, paddle, programs } from './fixtures.ts';
import {
  AC, SEAT_MS, client, firstLink, freshMatch, fullThenStartedFailures, joinButton, joinsThrough, linkTo, onlyHelloAndJoin, refusal, relayFrame, relaySuite, seated, sit, startRelay,
  suiteFailures, useClients, useRelayBins, useRelays,
} from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
const bin = useRelayBins();
const certs = useCertificate();
const temp = useTemp();
const closing = useClosers();
useChildren();
useRelays();
useClients();

describe(`${AC[2]} a Join to a full match is refused full before its first frame and started after, and a copy that differs is refused mismatch`, () => {
  it(`${AC[2]} a third copy's Join to a two-player match is refused full while both seats are taken and no frame has passed, and started once the relay has forwarded a frame, each on the prompt with the relay host, each socket log holding nothing but the hello and the join`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs());
    const door = await startDoor(relay.host, certs());
    closing(() => door.close());
    const ca = certs().ca;
    const document = paddle(DOC.paddle, { relay: door.url, timeout: 120 });
    const evidence = temp();
    for (const p of programs()) putEvidence(evidence, p.bytes);
    const seat = { bin: builds.show(), evidence, document, relayCa: ca };
    const button = await joinButton(seat, door.host, 'AC2');
    const link = await firstLink({ ...seat, button }, join(temp(), 'link'), 'AC2');
    const match = freshMatch();
    const [one, two] = [await client(relay.host, ca), await client(relay.host, ca)];
    const first = await seated(one, match, 2, true, 'AC2 the first seat');
    await seated(two, match, 2, false, 'AC2 the second seat');
    expect(await one.control('start', 30_000), `the relay starts match ${match} once both seats are taken`).not.toBeNull();
    const before = door.connections.length;
    const f: string[] = [];
    const third = { ...seat, button, link: linkTo(link, match), steps: 60 };
    const early = refusal(await sit(third, 'AC2 a third copy before any frame', SEAT_MS), door.host, 'AC2 a third copy before any frame');
    f.push(...early.failures);
    if (early.refused !== 'full') f.push(`AC2: with both seats taken and no frame passed, the Join prompt's refused is ${show(early.refused, 200)}, not full: "${early.text}"`);
    one.send(relayFrame(match, first, 0, []));
    expect(await two.frame(30_000), `the relay forwards a frame of match ${match} to its other copy`).toBe(true);
    const late = refusal(await sit(third, 'AC2 a third copy after the first frame', SEAT_MS), door.host, 'AC2 a third copy after the first frame');
    f.push(...late.failures);
    if (late.refused !== 'started') f.push(`AC2: once the relay has forwarded a frame of the match, the Join prompt's refused is ${show(late.refused, 200)}, not started: "${late.text}"`);
    f.push(...onlyHelloAndJoin(door, before, 'AC2'));
    const answers = joinsThrough(door, before).map((j) => (j.match === match && j.open === false ? j.answers.map((a) => a['refused']) : [`a join to ${j.match} with open ${show(j.open)}`]));
    if (JSON.stringify(answers) !== JSON.stringify([['full'], ['started']])) f.push(`AC2: the relay answered the two Joins to match ${match} with ${show(answers, 300)}, not refused full then refused started`);
    none(f, 'a third copy\'s Join to a two-player match');
  }, TIMEOUT);

  it(`${AC[2]} a copy whose document hash differs is refused mismatch, naming the document, its socket log holding nothing but the hello and the join`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs());
    const door = await startDoor(relay.host, certs());
    closing(() => door.close());
    const ca = certs().ca;
    const evidence = temp();
    for (const p of programs()) putEvidence(evidence, p.bytes);
    const seat = { bin: builds.show(), evidence, document: paddle(DOC.paddle, { relay: door.url, timeout: 120 }), relayCa: ca };
    const button = await joinButton(seat, door.host, 'AC2');
    const link = await firstLink({ ...seat, button }, join(temp(), 'link'), 'AC2');
    const before = door.connections.length;
    const other = paddle(DOC.paddle, { relay: door.url, timeout: 120 }, 'Another paddle match');
    const what = 'AC2 a copy whose document differs';
    const r = refusal(await sit({ ...seat, document: other, button, link, steps: 60 }, what, SEAT_MS), door.host, what, { hostInText: false });
    const f = [...r.failures];
    const mismatch = isObject(r.refused) && isObject(r.refused['mismatch']) ? r.refused['mismatch'] : null;
    if (mismatch?.['what'] !== 'document') f.push(`${what}: the Join prompt's refused is ${show(r.refused, 300)}, not mismatch naming the document`);
    if (!/document/i.test(r.text)) f.push(`${what}: the Join prompt doesn't name the document: "${r.text}"`);
    f.push(...onlyHelloAndJoin(door, before, what));
    none(f, 'a copy whose document hash differs');
  }, TIMEOUT);

  it(`${AC[2]} a planted relay that answers full after the first frame fails, naming the match, where the shipped relay passes`, async () => {
    const ca = certs().ca;
    const shipped = await startRelay(bin('deep-relay'), certs());
    none((await fullThenStartedFailures(shipped.host, ca, 'AC2 the shipped relay')).failures, 'the shipped relay answers full before the first frame and started after');
    const relay = await startRelay(bin('deep-relay'), certs(), { planted: 'full_after_first_frame' });
    const judged = await fullThenStartedFailures(relay.host, ca, 'AC2 the planted relay');
    failsNaming(judged.failures, [new RegExp(judged.match), /not refused started/], 'the relay that answers full after the first frame');
    const suite = await relaySuite(bin('deep-relay-suite'), relay, ca, 'AC2 the relay suite on the planted relay');
    expect([suite.status, suite.exit === 0], `the relay suite fails the planted relay: ${show(suite.checks, 800)}`).toEqual(['FAIL', false]);
    const matches = suite.connections.map((c) => c.match);
    const failures = suiteFailures(suite);
    expect(failures.some((x) => /started/.test(x) && matches.some((id) => x.includes(id))), `a failure of the relay suite names the match whose late join the planted relay answered full:\n  ${failures.slice(0, 8).join('\n  ')}`).toBe(true);
  }, TIMEOUT);
});
