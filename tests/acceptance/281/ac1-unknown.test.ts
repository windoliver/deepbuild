import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, failsNaming, none, putEvidence, show, startDoor, useBuilds, useCertificate, useChildren, useClosers, useTemp } from '../549/helpers.ts';
import { DOC, paddle, programs } from './fixtures.ts';
import {
  AC, SEAT_MS, client, firstLink, freshMatch, holdsNoMatchFailures, joinButton, joinsThrough, linkTo, onlyHelloAndJoin, refusal, relaySuite, seated, sit, startRelay, suiteFailures,
  useClients, useRelayBins, useRelays,
} from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
const bin = useRelayBins();
const certs = useCertificate();
const temp = useTemp();
const closing = useClosers();
useChildren();
useRelays();
useClients();

describe(`${AC[1]} a Join to a match the relay doesn't hold is refused unknown, on the prompt and at the relay`, () => {
  it(`${AC[1]} through the shipped relay, a Join with open false to a match ID the relay never opened and one to a match that has ended are each refused unknown, the Join prompt names the relay host and unknown, and the relay opens no match for them`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs());
    const door = await startDoor(relay.host, certs());
    closing(() => door.close());
    const ca = certs().ca;
    const document = paddle(DOC.paddle, { relay: door.url, timeout: 120 });
    const evidence = temp();
    for (const p of programs()) putEvidence(evidence, p.bytes);
    const seat = { bin: builds.show(), evidence, document, relayCa: ca };
    const button = await joinButton(seat, door.host, 'AC1');
    const link = await firstLink({ ...seat, button }, join(temp(), 'link'), 'AC1');
    const never = freshMatch();
    const ended = freshMatch();
    const opener = await client(relay.host, ca);
    await seated(opener, ended, 2, true, 'AC1 the match that ends');
    expect(await opener.leave(), `the copy that opened match ${ended} left it, so it has ended`).toBe(true);
    const before = door.connections.length;
    const f: string[] = [];
    for (const [name, match] of [['the relay never opened', never], ['has ended', ended]] as const) {
      const what = `AC1 a Join to a match that ${name} (${match})`;
      const sat = await sit({ ...seat, button, link: linkTo(link, match), steps: 60 }, what, SEAT_MS);
      const r = refusal(sat, door.host, what);
      f.push(...r.failures);
      if (r.refused !== 'unknown') f.push(`${what}: the Join prompt's refused is ${show(r.refused, 200)}, not unknown: "${r.text}"`);
      f.push(...(await holdsNoMatchFailures(relay.host, ca, match, `${what}: the relay after it`)));
    }
    f.push(...onlyHelloAndJoin(door, before, 'AC1'));
    const joins = joinsThrough(door, before);
    if (joins.length !== 2) f.push(`AC1: ${joins.length} joins crossed to the relay, not one for each refused Join: ${show(joins, 400)}`);
    for (const j of joins) {
      if (j.open !== false) f.push(`AC1: connection ${j.conn}'s join to match ${j.match} names open ${show(j.open)}, not false: only the copy that drew the match ID opens it`);
      if (![never, ended].includes(j.match)) f.push(`AC1: connection ${j.conn} joined match ${j.match}, not the link's`);
      if (j.answers.length !== 1 || j.answers[0]!['refused'] !== 'unknown') f.push(`AC1: the relay answered connection ${j.conn}'s join to match ${j.match} with ${show(j.answers, 300)}, not one refused unknown: it shows no match opened for it`);
    }
    none(f, 'Joins to a match the relay never opened and to one that has ended');
  }, TIMEOUT);

  it(`${AC[1]} a planted relay that opens a match for a join with open false leaves the joiner waiting alone and fails, naming the match ID`, async () => {
    const ca = certs().ca;
    const relay = await startRelay(bin('deep-relay'), certs(), { planted: 'opens_for_closed_join' });
    const match = freshMatch();
    const f = await holdsNoMatchFailures(relay.host, ca, match, 'AC1 the planted relay');
    failsNaming(f, [new RegExp(match), /waited there alone/], 'the relay that opens a match for a join with open false');
    expect(relay.received.filter((r) => r['received'] === 'join').length, 'the planted relay\'s own log shows the two joins it received').toBeGreaterThanOrEqual(2);
    const suite = await relaySuite(bin('deep-relay-suite'), relay, ca, 'AC1 the relay suite on the planted relay');
    expect([suite.status, suite.exit === 0], `the relay suite fails the planted relay: ${show(suite.checks, 800)}`).toEqual(['FAIL', false]);
    const answered = suite.connections.filter((c) => 'player' in c.join).map((c) => c.match);
    const failures = suiteFailures(suite);
    expect(failures.some((x) => /unknown/.test(x) && answered.some((id) => x.includes(id))), `a failure of the relay suite names the match ID the planted relay opened for a join that opens nothing:\n  ${failures.slice(0, 8).join('\n  ')}`).toBe(true);
  }, TIMEOUT);
});
