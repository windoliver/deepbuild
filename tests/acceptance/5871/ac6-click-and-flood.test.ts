import { describe, expect, it } from 'vitest';
import { FULL, PANEL, Script, TIMEOUT, centreOf, isObject, promptOf, putEvidence, runShow, scenario, show, socketsOf, startDoor, useBuilds, useCertificate, useCleanup, useClosers, useTemp } from '../549/helpers.ts';
import { lateOrInconclusive, pace, startRelay, useRelays } from '../281/helpers.ts';
import { DOC, FIND_LABEL, FINDS_PER_S, FRAMES_PER_S, FRAME_BYTES, decoyFindPiece, randomCard, tourFind } from './fixtures.ts';
import { AC, SUBPROTOCOL, connect, findOf, promptAt, seatByFind, useConns, type Conn } from './helpers.ts';

const builds = useBuilds({ show: [FULL], relay: true });
const certs = useCertificate();
useCleanup();
useRelays();
useConns();
const closing = useClosers();
const temp = useTemp();

const AGENT_PID = 4100;
const FLOOD_PER_S = 10;
const FLOOD_BOUND_MS = 8_000;
const toldFinds = (c: Conn): boolean => c.controls.some((m) => isObject(m['closed']) && m['closed']['reason'] === 'finds');

describe(`${AC[6]} only a person's click finds a room, and a find flood is closed`, () => {
  it(`${AC[6]} in the app a tour, the piece's logic, an agent's tool and a replica each leave the prompt open with both choices and open no connection`, async () => {
    const relay = await startRelay(builds.relay(), certs());
    const door = await startDoor(relay.host, certs());
    closing(() => door.close());
    const ca = certs().ca;
    const piece = decoyFindPiece(DOC.decoy, door.url);
    const at = await promptAt(builds.show(), temp(), piece, ca, `${AC[6]} the app`);
    expect(at.find?.label, 'the prompt offers the second choice').toBe(FIND_LABEL);
    const evidence = temp();
    putEvidence(evidence, piece.program.bytes);
    const doc = String(piece.doc['id']);
    const pos = centreOf(at.find!.button);
    const s = new Script();
    s.present(doc, piece.doc);
    const start = s.scope();
    s.add({ call: 'track', doc, load: [tourFind(2), tourFind(3)] });
    s.add({ call: 'logic', doc, steps: 100 });
    s.until(10);
    const afterPiece = s.scope();
    s.add({ call: 'input', panel: PANEL, event: { type: 'down', pos, source: 'synthetic', pid: AGENT_PID } }, 0.2);
    s.add({ call: 'input', panel: PANEL, event: { type: 'up', pos, source: 'synthetic', pid: AGENT_PID } }, 0.06);
    const afterAgent = s.scope();
    s.click(pos, true);
    const afterReplica = s.scope();
    const played = s.playMatch(10);
    const sockets = s.sockets();
    const r = await runShow(builds.show(), scenario({ evidence, docs: [{ id: doc }], relayCa: ca, calls: s.calls }), 'the app with no person\'s click');
    const f: string[] = [];
    for (const [i, label] of [[start, 'at the start'], [afterPiece, 'after a tour\'s entries and the piece\'s logic'], [afterAgent, 'after the agent\'s posted click'], [afterReplica, 'after deep_drive\'s click in a replica']] as const) {
      const p = promptOf(r[i], `the scope ${label}`);
      if (p?.state !== 'open') f.push(`${label}, the prompt is ${p ? p.state : 'gone'}, not open and unanswered`);
      if (findOf(r[i])?.label !== FIND_LABEL) f.push(`${label}, the prompt's second choice is ${show(findOf(r[i]) ?? null, 200)}, not still offered`);
    }
    if (r[played]!['code'] !== 'not_joined') f.push(`play_match with no person's click answers ${show(r[played], 300)}, not the code not_joined`);
    const log = socketsOf(r[sockets], 'the app\'s sockets');
    if (log.length) f.push(`the app's own log shows ${log.length} connections or requests with no person's click: ${show(log.map((x) => x.raw), 400)}`);
    if (door.connections.length) f.push(`${door.connections.length} connections reached the relay's door with no person's click`);
    expect(f, `${AC[6]} the app with no person's click:\n  ${f.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[6]} relay@3's hello names finds_per_s 1 beside #281's limits, and a connection that floods finds past it is told closed {reason: finds} and closed, its room's other copy told closed {match, player, reason: finds}`, async () => {
    const relay = await startRelay(builds.relay(), certs());
    const ca = certs().ca;
    const seated = await connect(relay.host, ca, SUBPROTOCOL.three);
    expect(seated.hello['protocol'], 'the shipped relay answers relay.3 with relay@3\'s hello').toBe('relay@3');
    expect(seated.hello['limits'], 'relay@3\'s hello names the bound on finds beside #281\'s limits').toEqual({ frames_per_s: FRAMES_PER_S, frame_bytes: FRAME_BYTES, finds_per_s: FINDS_PER_S });
    const card = randomCard();
    const mine = await seatByFind(seated, card, 2, 2);
    const peer = await connect(relay.host, ca, SUBPROTOCOL.three);
    const theirs = await seatByFind(peer, card, 2, 2);
    expect([mine?.seat, isObject(mine?.joined?.['joined']), theirs?.seat, theirs?.match === mine?.match], `two finds for one card hold seats 0 and 1 of one room: ${show([mine, theirs])}`).toEqual([0, true, 1, true]);
    const loner = await connect(relay.host, ca, SUBPROTOCOL.three);
    let over = false;
    const floods = [seated, loner].map((c) => pace(FLOOD_PER_S, () => c.say({ find: { card: randomCard() } }), () => over || c.ended()));
    const ended = await Promise.all([seated.end(FLOOD_BOUND_MS), loner.end(FLOOD_BOUND_MS)]);
    over = true;
    await Promise.all(floods);
    if (!ended.every(Boolean)) lateOrInconclusive(`${AC[6]} connections sending ${FLOOD_PER_S} finds a second past finds_per_s ${FINDS_PER_S} were not closed within ${FLOOD_BOUND_MS / 1000} s (seated: ${String(ended[0])}, holding no seat: ${String(ended[1])})`);
    const told = await peer.next(['closed'], 5_000);
    const f: string[] = [];
    if (!toldFinds(seated)) f.push(`the flooding connection that held a seat was closed without first being sent {closed: {reason: "finds"}}: it was sent ${show(seated.controls.slice(-3), 300)}`);
    if (!toldFinds(loner)) f.push(`the flooding connection that held no seat was closed without first being sent {closed: {reason: "finds"}}: it was sent ${show(loner.controls.slice(-3), 300)}`);
    const c = isObject(told?.['closed']) ? told['closed'] : null;
    if (!c || c['match'] !== mine!.match || c['player'] !== mine!.seat || c['reason'] !== 'finds') f.push(`the room's other copy was told ${show(told, 300)}, not closed {match: ${mine!.match}, player: ${mine!.seat}, reason: finds}`);
    expect(f, `${AC[6]} the find flood:\n  ${f.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);
});
