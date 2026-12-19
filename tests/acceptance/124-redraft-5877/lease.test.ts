import { afterAll, describe, expect, test } from 'vitest';
import {
  AC5, cleanup, closeReplica, expectLaunched, launchedHandle, launchReplica, LEASE, machineWithTwoSessions, NO_LEASE_PLANT, PER_MACHINE, replicaRunsHere,
} from './helpers.ts';

afterAll(cleanup, 60_000);

async function twoPerMachineUnderTheLease(plant?: string): Promise<void> {
  const { drivers: [a, b] } = await machineWithTwoSessions(plant);
  const first = expectLaunched(await launchReplica(a), 'session A\'s first launch');
  expectLaunched(await launchReplica(a), 'session A\'s second launch');
  const third = await launchReplica(b);
  const said = JSON.stringify(third.value ?? third.reply);
  expect(launchedHandle(third), `the third launch on a machine running ${PER_MACHINE} replicas, from another session, must launch nothing: ${said.slice(0, 1500)}`).toBeUndefined();
  expect(said, `the refused third launch must name the ${LEASE} lease: ${said.slice(0, 1500)}`).toMatch(new RegExp(`\\b${LEASE}\\b[^"]*\\blease\\b|\\blease\\b[^"]*\\b${LEASE}\\b`));
  await closeReplica(a, first);
  expectLaunched(await launchReplica(b), 'session B\'s launch once session A closed a replica');
}

describe(AC5, () => {
  test('a third replica on one machine is refused naming the replica lease, and a closed replica frees its place', async () => {
    const why = replicaRunsHere();
    if (why) expect.fail(why);
    await twoPerMachineUnderTheLease();
  }, 1_800_000);

  test('the planted hub that launches without the replica lease fails at the third launch', async () => {
    const why = replicaRunsHere();
    if (why) expect.fail(why);
    await expect(twoPerMachineUnderTheLease(NO_LEASE_PLANT)).rejects.toThrow(/the third launch on a machine running 2 replicas, from another session, must launch nothing/);
  }, 1_800_000);
});
