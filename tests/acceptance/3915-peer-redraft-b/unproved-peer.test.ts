import { afterEach, describe, expect, it } from 'vitest';
import { allRole, callSix, cliConnection, codesOf, CRITERION, ownProcess, shown, SIX, startHub, stopHubs, type Hub, type Method, type Outcome, type Peer } from './helpers.ts';

const MIN = 60_000;

afterEach(stopHubs, MIN);

async function sixWhileReadsFail(hub: Hub, peer: Peer | undefined): Promise<Record<Method, Outcome>> {
  hub.failReads();
  let outcomes: Record<Method, Outcome>;
  try {
    const conn = await cliConnection(hub, peer);
    try {
      outcomes = await callSix(hub, conn);
    } finally {
      conn.close();
    }
  } finally {
    hub.restoreReads();
  }
  if (!hub.refusedReads().length) throw Error('BLOCKED: the hub read no process table while its reads were made to fail, so the calls never met a peer it could not prove');
  return outcomes;
}

describe(`${CRITERION} lease.wait, lease.gpu, work.approve, start.approve, env.up and env.down are refused with role when the hub can't prove the caller's peer`, () => {
  it(`${CRITERION} a cli connection naming its own process, whose start the hub can't read, is refused all six calls with role, while the same connection from a peer the hub proves is refused none with role`, async () => {
    const hub = await startHub();
    const me = ownProcess();
    const unproved = await sixWhileReadsFail(hub, me);
    expect(codesOf(unproved), `the six calls while the hub could not read process ${me.pid}'s start:\n${shown(unproved)}`).toEqual(allRole());

    const conn = await cliConnection(hub, me);
    let proved: Record<Method, Outcome>;
    try {
      proved = await callSix(hub, conn);
    } finally {
      conn.close();
    }
    expect(SIX.filter((m) => proved[m].code === 'role'), `the six calls from your own terminal, process ${me.pid} proved by the OS, refused with role:\n${shown(proved)}`).toEqual([]);
  }, 10 * MIN);

  it(`${CRITERION} a cli connection naming no process, whose peer's start the hub can't read, is refused all six calls with role`, async () => {
    const hub = await startHub();
    const unproved = await sixWhileReadsFail(hub, undefined);
    expect(codesOf(unproved), `the six calls with no peer in the hello while the hub could not read the process table:\n${shown(unproved)}`).toEqual(allRole());
  }, 10 * MIN);
});
