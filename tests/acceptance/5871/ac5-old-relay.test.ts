import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { d1Digest, type Schema } from '../../../packages/contracts/src/index.ts';
import {
  FULL, REPO, Script, TIMEOUT, centreOf, hashFailures, livePair, playedOf, presented, promptOf, putEvidence, runShow, scenario, show, startDoor, useBuilds, useCertificate, useCleanup, useClosers, useTemp,
} from '../549/helpers.ts';
import { lobbyCall, useChildren } from '../278/helpers.ts';
import { relaySuite, startRelay, suiteFailures, useRelayBins, useRelays } from '../281/helpers.ts';
import { DIGEST, DOC, HASH_EVERY, OLD_STEPS, PLANTED, findPiece, roomPlays } from './fixtures.ts';
import { AC, SUBPROTOCOL, connect, findOf, foundOn, offeredFailures, promptAt, relayHelloFailures, useConns } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
const relayBin = useRelayBins();
const certs = useCertificate();
useCleanup();
useChildren();
useRelays();
useConns();
const closing = useClosers();
const temp = useTemp();

const CONTRACTS = join(REPO, 'packages', 'contracts');
const digests = (): Record<string, string> => JSON.parse(readFileSync(join(CONTRACTS, 'digests.json'), 'utf8')) as Record<string, string>;
const slot = (name: string): Schema | null => { const file = join(CONTRACTS, 'slots', `${name}.json`); return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Schema : null; };

describe(`${AC[5]} relay@3 beside relay@1 and relay@2, which don't change`, () => {
  it(`${AC[5]} relay@1's and relay@2's digests are unchanged, relay@3's is frozen beside them, the shipped relay answers each protocol with its own hello, and the relay suite passes with relay@3's cases`, async () => {
    const f: string[] = [];
    const d = digests();
    for (const name of ['relay@1', 'relay@2'] as const) {
      if (d[name] !== DIGEST[name]) f.push(`packages/contracts/digests.json names ${name} ${String(d[name])}, not the committed ${DIGEST[name]}`);
      const s = slot(name);
      if (!s || d1Digest(s) !== DIGEST[name]) f.push(`packages/contracts/slots/${name}.json no longer gives the digest ${DIGEST[name]}`);
    }
    const three = slot('relay@3');
    if (!three) f.push('packages/contracts/slots/relay@3.json does not exist');
    else {
      if (typeof d['relay@3'] !== 'string' || d1Digest(three) !== d['relay@3']) f.push(`packages/contracts/digests.json names relay@3 ${String(d['relay@3'])}, not the d1 digest of slots/relay@3.json`);
      const props = Object.keys(((three as unknown as Record<string, unknown>)['properties'] ?? {}) as Record<string, unknown>);
      const two = Object.keys(((slot('relay@2') as unknown as Record<string, unknown>)['properties'] ?? {}) as Record<string, unknown>);
      for (const k of [...two, 'find', 'found']) if (!props.includes(k)) f.push(`slots/relay@3.json has no member ${k}`);
    }
    expect(f, `${AC[5]} the protocols' contracts:\n  ${f.join('\n  ')}`).toEqual([]);

    const relay = await startRelay(relayBin('deep-relay'), certs());
    const ca = certs().ca;
    const g: string[] = [
      ...relayHelloFailures(await connect(relay.host, ca, null), { protocol: 'relay@1', digest: DIGEST['relay@1'], subprotocol: null }, 'a connection asking for no subprotocol'),
      ...relayHelloFailures(await connect(relay.host, ca, SUBPROTOCOL.two), { protocol: 'relay@2', digest: DIGEST['relay@2'], subprotocol: SUBPROTOCOL.two }, 'a connection asking for relay.2'),
      ...relayHelloFailures(await connect(relay.host, ca, SUBPROTOCOL.three), { protocol: 'relay@3', digest: d['relay@3'], subprotocol: SUBPROTOCOL.three }, 'a connection asking for relay.3'),
    ];
    expect(g, `${AC[5]} the shipped relay's hellos:\n  ${g.join('\n  ')}`).toEqual([]);
    const suite = await relaySuite(relayBin('deep-relay-suite'), relay, ca, 'the relay suite on the shipped relay');
    expect(suite.checks['relay@3']?.status, `${AC[5]} the relay suite holds relay@3's cases (checks.relay@3) and they pass on the shipped relay; its checks: ${Object.keys(suite.checks).join(', ')}`).toBe('PASS');
    expect([suite.status, suite.exit, suiteFailures(suite)], `${AC[5]} the relay suite passes on the shipped relay`).toEqual(['PASS', 0, []]);
  }, TIMEOUT);

  it(`${AC[5]} against a relay that speaks only relay@1 and relay@2 the prompt shows Join alone once the second choice is clicked, no find is sent, and a link's Join works as today`, async () => {
    const relay = await startRelay(relayBin('deep-relay'), certs(), { planted: PLANTED.oldRelay });
    const door = await startDoor(relay.host, certs(), { signals: false });
    closing(() => door.close());
    const ca = certs().ca;
    const piece = findPiece(DOC.old, door.url, { count: 2 });
    const at = await promptAt(builds.show(), temp(), piece, ca, `${AC[5]} the app`);
    expect(offeredFailures(at, 'before any click'), 'the prompt offers the second choice before any click: a copy opens nothing before one').toEqual([]);
    const evidence = temp();
    putEvidence(evidence, piece.program.bytes);
    const doc = String(piece.doc['id']);
    const s = new Script();
    s.present(doc, piece.doc);
    s.scope();
    s.click(centreOf(at.find!.button));
    const lobby = s.add(lobbyCall(1));
    const after = s.scope();
    const r = await runShow(builds.show(), scenario({ evidence, docs: [{ id: doc }], relayCa: ca, calls: s.calls }), 'the click on the second choice');
    presented(r[0], 'the piece');
    const f: string[] = [];
    if (typeof r[lobby]!['code'] !== 'string') f.push(`the lobby call after a find against a relay without relay@3 answers ${show(r[lobby], 300)}, not a code: the copy can't be seated by a find there`);
    const prompt = promptOf(r[after], 'the scope after the click');
    if (!prompt) f.push('after the click the app shows no Join prompt at all, not Join alone');
    const shown = findOf(r[after]);
    if (shown !== null) f.push(`after the relay's hello named no relay@3 the prompt still shows the second choice: state.join.find is ${show(shown ?? 'missing', 200)}, not null`);
    if (foundOn(door).length) f.push(`a find crossed the door to a relay that doesn't speak relay@3: ${show(foundOn(door).map((x) => x.message))}`);
    const hellos = door.connections.flatMap((c) => c.received.filter((m) => m.member === 'hello').map((m) => m.json?.['hello']));
    if (!hellos.length) f.push('the click opened no connection that read the relay\'s hello');
    expect(f, `${AC[5]} the find against an old relay:\n  ${f.join('\n  ')}`).toEqual([]);

    const plays = roomPlays(2, OLD_STEPS);
    const stores: [string, string] = [temp(), temp()];
    for (const store of stores) putEvidence(store, piece.program.bytes);
    const pair = await livePair({ bins: [builds.show(), builds.show()], stores, linkFile: join(temp(), 'link'), document: piece.doc, steps: OLD_STEPS, plays, relayCa: ca }, 'the link\'s Join');
    const one = playedOf(pair.one.reply, 'the link\'s first copy');
    const two = playedOf(pair.two.reply, 'the link\'s second copy');
    const g: string[] = [];
    if (one.match !== two.match) g.push(`the copies played matches ${one.match} and ${two.match}, not the link's one`);
    for (const c of [one, two]) if (c.ran < OLD_STEPS) g.push(`copy ${c.player} ran ${c.ran} match steps, not ${OLD_STEPS}; ended ${String(c.end)}`);
    g.push(...hashFailures(one, two, 'the link\'s match', { hashEvery: HASH_EVERY, atLeast: Math.floor(OLD_STEPS / HASH_EVERY) - 1 }));
    expect(g, `${AC[5]} a link's Join through the old relay works as today:\n  ${g.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);
});
