import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, gitRepo, guardedCalls, replies, startHubThatCannotProve, startOfProcess, UNPROVED_PEER, type Hub } from './helpers.ts';

let hub: Hub;
let repo: string;
beforeAll(async () => {
  hub = await startHubThatCannotProve(process.pid);
  repo = gitRepo();
}, 180_000); // deadline: a hub start on a loaded machine
afterAll(cleanup, 60_000); // deadline: stopping the hub by its PID

const refusedWithRole = (answered: { method: string; reply: Record<string, any> | undefined }[]) => {
  for (const { method, reply } of answered) {
    expect(reply, `${method} was answered`).toBeDefined();
    expect(reply && 'result' in reply, `${method} was served to a process the hub can't prove: ${JSON.stringify(reply)}`).toBe(false);
    expect(reply?.error?.code, `${method} must be refused with role: ${JSON.stringify(reply)}`).toBe('role');
  }
};

describe(`${UNPROVED_PEER} lease, approval and env calls from a process the hub can't prove are refused with role`, () => {
  it(`${UNPROVED_PEER} a cli hello naming its true peer, which the hub can't confirm, gets role for lease.wait, lease.gpu, work.approve, start.approve, env.up and env.down`, async () => {
    const peer = { pid: process.pid, start: startOfProcess(process.pid) };
    expect(peer.start.length, 'this process read its own start time').toBeGreaterThan(0);
    const { hello, answered } = await replies(hub, peer, guardedCalls(repo));
    expect(hello?.role, `the cli hello with the control token is accepted: ${JSON.stringify(hello)}`).toBe('cli');
    expect(answered.map((a) => a.method)).toEqual(['lease.wait', 'lease.gpu', 'work.approve', 'start.approve', 'env.up', 'env.down']);
    refusedWithRole(answered);
  }, 600_000); // deadline: six calls, each bounded by its own reply wait

  it(`${UNPROVED_PEER} a cli hello naming no peer, on a hub that can't read its process, gets role for lease.wait, lease.gpu, work.approve, start.approve, env.up and env.down`, async () => {
    const { hello, answered } = await replies(hub, undefined, guardedCalls(repo));
    expect(hello?.role, `the cli hello with the control token is accepted: ${JSON.stringify(hello)}`).toBe('cli');
    expect(answered.map((a) => a.method)).toEqual(['lease.wait', 'lease.gpu', 'work.approve', 'start.approve', 'env.up', 'env.down']);
    refusedWithRole(answered);
  }, 600_000); // deadline: six calls, each bounded by its own reply wait
});
