import { describe, it } from 'vitest';
import { DOC, LOGIC, armyProgram, lockstepDoc, scripts } from '../549/fixtures.ts';
import { failsNaming, none, num, obj, once, putEvidence, type JsonObject } from '../549/helpers.ts';
import { depthOf, hashesOf, replayCall, rollbacksOf, sameHashes, scriptLines, trackFailures, trackLines, type Copy551 } from '../551/helpers.ts';
import { DELAY, HASH_EVERY, feel, type Planted } from '../280/fixtures.ts';
import { FULL, Script, TIMEOUT, playFeel, presented, readingOf, runShow, scenario, useBuilds, useChildren, useTemp, type Felt } from '../280/helpers.ts';
import { AC, type Transport } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();

const PEERS = 4;
const STEPS = 3600;
const ROUND_TRIP_MS = 40;
const LOSS_RATE = 0.03;
const LEAST_CUT_PERCENT = 40;
const LEAST_ROLLBACKS = 100;
const LEAST_HASHES = STEPS / HASH_EVERY - 2;
const plays = scripts(PEERS, STEPS, DELAY);

function fourPeerPiece(): JsonObject {
  const piece = lockstepDoc(armyProgram(), {});
  const items = piece['items'] as Record<string, JsonObject>;
  const logic = items[LOGIC]!;
  return {
    ...piece,
    items: {
      ...items,
      [LOGIC]: { ...logic, params: { ...(logic['params'] as JsonObject), step_rate: 60 } },
      match: { ...items['match']!, params: { relay: 'https://relay.test/5761', players: PEERS } },
    },
  };
}

function storeWithProgram(): string {
  const evidence = temp();
  putEvidence(evidence, armyProgram().bytes);
  return evidence;
}

function playUnderLoss(transport: Transport, planted?: Planted): Promise<Felt> {
  const profile = { latency: Array.from({ length: PEERS }, () => ROUND_TRIP_MS / 2), jitter: 0, loss: { rate: LOSS_RATE, seed: 5761 }, transport };
  return playFeel(builds.show(), storeWithProgram(), `AC2 ${transport}`, {
    document: fourPeerPiece(), steps: STEPS, plays, feel: feel(profile, { players: PEERS, items: ['items/block'], seed: 5761 }), ...(planted ? { planted } : {}),
  });
}
const overWebSocket = once(() => playUnderLoss('websocket'));

const p95 = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.ceil(0.95 * values.length) - 1] ?? 0;
const depthsOf = (c: Copy551): number[] => rollbacksOf(c, 'AC2').map(depthOf);

function cutFailures(websocket: Felt, datagram: Felt): string[] {
  const [slow, fast] = [websocket, datagram].map((m) => m.copies.flatMap(depthsOf)) as [number[], number[]];
  const failures = ([['websocket', slow], ['datagram', fast]] as const).filter(([, d]) => d.length < LEAST_ROLLBACKS).map(([name, d]) => `the ${name} match rolled back ${d.length} times, too few for a p95 of what the loss costs`);
  const [was, is] = [p95(slow), p95(fast)];
  if ((was - is) * 100 < LEAST_CUT_PERCENT * was) failures.push(`p95 rollback depth is ${is} match steps in datagram mode and ${was} in WebSocket mode, not cut by at least ${LEAST_CUT_PERCENT}%`);
  return failures;
}

function readingFailures(m: Felt, transport: Transport): string[] {
  return m.copies.flatMap((c) => {
    const read = num(obj(readingOf(m.report, c.player).raw['depth'], `${transport} copy ${c.player}: depth`)['p95'], `${transport} copy ${c.player}: depth.p95`);
    const own = p95(depthsOf(c));
    return read === own ? [] : [`${transport}: net.feel reads copy ${c.player}'s depth.p95 as ${read}, where its rollbacks give ${own}`];
  });
}

function peerFailures(m: Felt, transport: Transport): string[] {
  return m.copies.flatMap((c) => {
    const what = `${transport}: copy ${c.player}`;
    const ended = c.ran < STEPS || c.end !== null ? [`${what} ran ${c.ran} of ${STEPS} match steps and ended ${String(c.end)}`] : [];
    if (!c.record) return [...ended, `${what} has no record`];
    const before = c.record.confirmed + 1;
    const short = before < LEAST_HASHES * HASH_EVERY ? [`${what} confirmed only ${before} of ${STEPS} match steps`] : [];
    return [...ended, ...short, ...trackFailures(trackLines(c.record.track, before), scriptLines(plays, before, DELAY), `${what}'s merged track and the entries made`)];
  });
}

async function replayFailures(m: Felt, transport: Transport): Promise<string[]> {
  const evidence = storeWithProgram();
  const s = new Script();
  s.present(DOC.lockstep, fourPeerPiece());
  const track = m.copies[0]!.record!.raw['track'];
  const replayed = s.add(replayCall(DOC.lockstep, Array.isArray(track) ? track : [], STEPS, HASH_EVERY));
  const r = await runShow(builds.show(), scenario(evidence, [DOC.lockstep], s.calls), `AC2 ${transport} replay`);
  presented(r[0], `AC2 ${transport} replay: the piece`);
  const alone = hashesOf(r[replayed], `AC2 ${transport} replay`);
  return m.copies.flatMap((c) => sameHashes(c, alone, `${transport}: copy ${c.player} and the merged track replayed alone`, LEAST_HASHES));
}

describe(`${AC[2]} what 3% loss costs four peers in datagram and WebSocket mode`, () => {
  it(`${AC[2]} at 40 ms round trips, 3% loss and net@1's default window and delay, datagram mode's p95 rollback depth is at least 40% under WebSocket mode's, and on each every peer's full-state hashes are the merged input track's, replayed alone`, async () => {
    const websocket = await overWebSocket();
    const datagram = await playUnderLoss('datagram');
    none([...peerFailures(websocket, 'websocket'), ...peerFailures(datagram, 'datagram')], 'every peer plays the whole match and records the entries made');
    none([...await replayFailures(websocket, 'websocket'), ...await replayFailures(datagram, 'datagram')], 'every peer holds the hashes its merged track replays to');
    none([...readingFailures(websocket, 'websocket'), ...readingFailures(datagram, 'datagram'), ...cutFailures(websocket, datagram)], 'datagram mode cuts p95 rollback depth');
  }, TIMEOUT);

  it(`${AC[2]} (planted) a datagram mode that holds later frames behind a lost one, as TCP does, and a datagram copy whose next frame doesn't repeat a lost message (net_resends_from_newest) are each caught`, async () => {
    const websocket = await overWebSocket();
    failsNaming(cutFailures(websocket, websocket), [/not cut by at least 40%/], 'the datagram mode that is TCP');
    failsNaming(peerFailures(await playUnderLoss('datagram', 'net_resends_from_newest'), 'datagram'), [/copy [1-4] ran \d+ of 3600/, /timeout/], 'the copy whose next frame repeats nothing');
  }, TIMEOUT);
});
