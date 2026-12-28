import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { D, dCalls, ENV_DEADLINE_MS, heldLeases, hubEvents, hubState, ID, ledgerEvents, liveProcesses, stopHub, stopWorld } from './helpers.ts';

const PROCESS_KINDS = ['process.tracked', 'process.ended'];
const LEASE_KINDS = ['lease.acquired', 'lease.released'];
const STOP_WAIT_MS = 60_000;

describe(`${ID} a hub stop whose ${D} environment stop never settles`, () => {
  it(`${ID} with ${D}, a, b and c loaded in that order and ${D}'s environment stop planted never to settle, the hub's stop returns within that environment call's deadline plus 1 s, with 0 leases, 0 processes, a process.ended for each of the 3 processes, the state stopped, and ${D} reported once as overrun`, async () => {
    const { hub, d, worktree } = await stopWorld();
    const ups = dCalls(d).filter((l) => l.call === 'up' && l.checkout === worktree);
    expect(ups.length, `deep env up came up through ${D}'s environment, once, for ${worktree}: ${JSON.stringify(dCalls(d))}`).toBe(1);

    const before = await hubEvents(hub, [...PROCESS_KINDS, ...LEASE_KINDS]);
    const live = liveProcesses(before.filter((e) => PROCESS_KINDS.includes(e.kind)));
    expect(live.length, `before the stop the sandboxed packages a, b and c run 3 processes in all: ${JSON.stringify(live)}`).toBe(3);
    const leased = heldLeases(before, `ext:${D}`);
    expect(leased.length, `before the stop ${D} holds its 1 lease: ${JSON.stringify(dCalls(d).filter((l) => l.call === 'lease'))}`).toBe(1);

    writeFileSync(d.plant, 'never-settles');
    const exitedAt = await stopHub(hub, STOP_WAIT_MS);
    const down = dCalls(d).find((l) => l.call === 'down' && l.planted === 'never-settles' && l.handle?.id === ups[0]!.handle.id);
    expect(down, `the hub's stop asked ${D}'s environment to stop the stack its up started: ${JSON.stringify(dCalls(d))}`).toBeDefined();
    const took = exitedAt === undefined ? Number.POSITIVE_INFINITY : exitedAt - Number(down!.at);
    expect(took, `the hub's stop returned within ${D}'s environment call's deadline of ${ENV_DEADLINE_MS} ms plus 1 s after it asked ${D}'s environment to stop; it took ${exitedAt === undefined ? `over ${STOP_WAIT_MS} ms, never returning` : `${took} ms`}, so it waited on ${D}'s stop. Hub stderr: ${hub.stderr().slice(-2000)}`).toBeLessThanOrEqual(ENV_DEADLINE_MS + 1000);

    expect(hubState(hub.root), `the hub wrote its stopped state after ${D}'s stop overran`).toBe('stopped');

    const reports = hub.stderr().split('\n').filter((line) => line.includes(`${D} didn't stop`));
    expect(reports.length, `the stop reports ${D}'s failure once: ${hub.stderr().slice(-2000)}`).toBe(1);
    expect(reports[0], `the report names ${D}'s environment local and that its stop overran`).toMatch(/local.*overran/);

    const after = ledgerEvents(hub.root, [...PROCESS_KINDS, ...LEASE_KINDS]);
    const ended = new Set(after.filter((e) => e.kind === 'process.ended').map((e) => `${e.data.run} ${e.data.pid}`));
    const unended = live.filter((p) => !ended.has(`${p.run} ${p.pid}`));
    expect(unended, `each of the 3 processes a, b and c ran before the stop has its process.ended on the record`).toEqual([]);
    expect(liveProcesses(after.filter((e) => PROCESS_KINDS.includes(e.kind))), `the record reads 0 processes running after the stop`).toEqual([]);
    expect(heldLeases(after, `ext:${D}`), `${D}'s lease was released though its stop overran: the record reads 0 leases held by ${D}`).toEqual([]);
  });
});
