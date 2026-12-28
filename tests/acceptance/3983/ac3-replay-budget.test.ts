import { describe, expect, it } from 'vitest';
import { honestPeer, type JsonObject } from './fixtures.ts';
import {
  AC, FULL, TIMEOUT, loadReading, none, p95, serve, serverReplay, useBuilds, useChildren, useReleaseShow, useTemp,
} from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
const release = useReleaseShow();
useChildren();
const temp = useTemp();
const STEPS = 3600;
const BUDGET_MS = 6;
const TIMED_STEPS = 600;
const PEERS = [
  honestPeer(1, STEPS), honestPeer(2, STEPS), honestPeer(3, STEPS, { leaveStep: 1800 }), honestPeer(4, STEPS),
  honestPeer(5, STEPS, { joinStep: 1200 }), honestPeer(6, STEPS, { joinStep: 2400, leaveStep: 3000 }),
];

describe(`${AC[3]} the server's recorded track replays bit for bit, and 32 players step within budget`, () => {
  it(`${AC[3]} replaying the server's 3,600-step input and join/leave track offline gives its exact end_state_hash, and the track without its last join gives another`, async () => {
    const s = await serve(builds.show(), temp(), 'AC3 a 3,600-step match', { steps: STEPS, peers: PEERS });
    const f: string[] = [];
    if (s.record.steps !== STEPS) f.push(`AC3: the record holds ${s.record.steps} steps, not ${STEPS}`);
    if (s.record.endStateHash !== s.endStateHash) f.push(`AC3: the record's end_state_hash ${s.record.endStateHash} is not the server's ${s.endStateHash}`);
    if (s.record.joins.length < PEERS.length) f.push(`AC3: the record holds ${s.record.joins.length} joins, not ${PEERS.length}`);
    if (s.record.leaves.length < 2) f.push(`AC3: the record holds ${s.record.leaves.length} leaves, not 2`);
    const replayed = await serverReplay(builds.show(), temp(), 'AC3 offline replay', s.record.raw);
    if (replayed.endStateHash !== s.endStateHash) f.push(`AC3: the offline replay ends at ${replayed.endStateHash}, the server at ${s.endStateHash}`);
    const lastJoin = s.record.joins.reduce((a, b) => (Number(b['step']) > Number(a['step']) ? b : a));
    const altered: JsonObject = { ...s.record.raw, joins: s.record.joins.filter((j) => j !== lastJoin) };
    const other = await serverReplay(builds.show(), temp(), 'AC3 replay without the last join', altered);
    if (other.endStateHash === s.endStateHash) f.push('AC3: the replay without the last join ends at the same end_state_hash, so it does not replay the join/leave track');
    none(f, 'the server replays its recorded track exactly');
  }, TIMEOUT);

  it(`${AC[3]} 32 concurrent players step within 6 ms p95 per 60 Hz tick, recorded with the 1-minute load`, async () => {
    const peers = Array.from({ length: 32 }, (_, k) => honestPeer(k + 1, TIMED_STEPS));
    const before = loadReading();
    const s = await serve(release(), temp(), 'AC3 32 players timed', { steps: TIMED_STEPS, peers });
    const after = loadReading();
    expect(s.tickMs.length, 'AC3: one tick time a step').toBe(TIMED_STEPS);
    const reading = p95(s.tickMs);
    const said = `p95 ${reading.toFixed(3)} ms over ${s.tickMs.length} ticks against ${BUDGET_MS} ms; 1-minute load ${before.load.toFixed(1)} to ${after.load.toFixed(1)} on ${after.cores} cores`;
    console.log(`AC3 reading: ${said}`);
    if (reading > BUDGET_MS && Math.max(before.load, after.load) > after.cores) throw Error(`INCONCLUSIVE: ${said}; read again on a quieter machine; this is not a pass`);
    expect(reading, `AC3: ${said}`).toBeLessThanOrEqual(BUDGET_MS);
  }, TIMEOUT);
});
