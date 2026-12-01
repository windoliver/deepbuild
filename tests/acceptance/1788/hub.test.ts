import { expect, it } from 'vitest';
import { D, ENV_DEADLINE, NAMES, SECOND, fourHub, hubEvents, hubRoot, hubState, kit, leasesOf, lifecyclePackage, openHub, processesOf, rowsOf, sandboxRuns, shape, tally, unended, type Hub } from './helpers.ts';

type Stop = Awaited<ReturnType<Hub['stop']>>;

async function judgeStop(hub: Hub, s: Stop, runs: string[], overrun: boolean): Promise<string[]> {
  const failures: string[] = [];
  if (!s.returned) failures.push(`the hub's stop never returned: ${D}'s dh-env didn't stop, and the stop waited on it`);
  else if (s.error !== null) failures.push(`the hub's stop rejected: ${s.error}`);
  if (s.returned && overrun && s.took > ENV_DEADLINE + SECOND) failures.push(`the hub's stop returned ${s.took} ms after it started on the hub's clock, past ${ENV_DEADLINE + SECOND} ms`);
  const after = await tally(hub.host).catch(() => []);
  for (const row of after) if (rowsOf([row]) || row.processes || Number(row.leases)) failures.push(`${row.package}@${row.version} holds ${rowsOf([row])} rows, ${row.processes} processes and ${String(row.leases)} leases after the stop`);
  const left = unended(hub.root, runs);
  if (left.tracked < 3) failures.push(`the record tracks ${left.tracked} processes of the runs of a, b and c`);
  for (const pid of left.unended) failures.push(`process ${pid} has no process.ended`);
  if (!hubEvents(hub.root, 'hub.stopped').length) failures.push('the record holds no hub.stopped');
  const state = hubState(hub.root);
  if (state !== 'stopped') failures.push(`the hub's state reads ${String(state)}, not stopped`);
  const reports = s.said.filter((line) => line.includes(D));
  if (reports.length !== 1) failures.push(`the stop reported ${reports.length} failures naming ${D}: ${JSON.stringify(s.said)}`);
  else if (!reports[0]!.includes('dh-env')) failures.push(`the stop's report doesn't name ${D}'s environment dh-env: ${reports[0]}`);
  else if (overrun && !/overr/i.test(reports[0]!)) failures.push(`the stop's report doesn't say ${D} overran: ${reports[0]}`);
  return failures;
}

it('#1788.2bacb117 the hub stopped and started with a, b and c installed reads the same 18 rows and 3 processes as before the stop, and each process of the earlier run has a process.ended', async () => {
  const three = await Promise.all(NAMES.map((n) => lifecyclePackage(n)));
  const { root, releaseFile } = await hubRoot(three);
  const hub = await openHub(root, releaseFile, 3);
  const before = await tally(hub.host);
  expect(rowsOf(before), `the tally before the stop: ${JSON.stringify(before)}`).toBe(18);
  expect(processesOf(before)).toBe(3);
  const runs = sandboxRuns(await hub.host.loaded());
  const s = await hub.stop();
  expect(s.error, 'the hub stopped').toBeNull();
  const again = await openHub(root, releaseFile, 3);
  const after = await tally(again.host);
  expect(rowsOf(after), `the tally after the start: ${JSON.stringify(after)}`).toBe(18);
  expect(processesOf(after)).toBe(3);
  expect(shape(after), 'the tally after the start, against the one before the stop').toEqual(shape(before));
  const left = unended(root, runs);
  expect(left.tracked, 'processes of the earlier run tracked').toBeGreaterThanOrEqual(3);
  expect(left.unended, 'processes of the earlier run with no process.ended').toEqual([]);
});

it('#1788.2bacb117 a planted host that restores saved chords and then loads each package again holds each chord twice, reads 21 rows and fails the kit, naming the first chord', async () => {
  const compare = await kit();
  const three = await Promise.all(NAMES.map((n) => lifecyclePackage(n)));
  const { root, releaseFile } = await hubRoot(three);
  const hub = await openHub(root, releaseFile, 3, 'restores-chords-then-loads');
  const before = await tally(hub.host);
  await hub.stop();
  const again = await openHub(root, releaseFile, 3, 'restores-chords-then-loads');
  const after = await tally(again.host);
  expect(rowsOf(after)).toBe(21);
  const report = compare(before, after);
  expect(report.verdict).toBe('FAIL');
  expect(report.failures.join('\n')).toContain('⌥1');
});

it("#1788.256a266a with d, a, b and c loaded and d's environment stop planted to reject, a hub stop ends at 0 rows, 0 leases and 0 processes, a process.ended for each of the 3 processes, the record closed and the hub's state stopped, reporting 1 failure naming d and its environment", async () => {
  const { hub, runs } = await fourHub('reject');
  expect(await judgeStop(hub, await hub.stop(), runs, false)).toEqual([]);
});

it('#1788.256a266a a planted host that lets the first failed unload end its close leaves 18 rows, 3 processes and 1 lease, and fails the kit, naming a', async () => {
  const compare = await kit();
  const { hub } = await fourHub('reject', 'first-failed-unload-ends-close');
  await hub.stop();
  const after = await tally(hub.host);
  expect([rowsOf(after), processesOf(after), leasesOf(after)]).toEqual([18, 3, 1]);
  expect(hubState(hub.root)).not.toBe('stopped');
  const report = compare([], after);
  expect(report.verdict).toBe('FAIL');
  expect(report.failures.join('\n')).toContain('acceptance/a');
});

it("#1788.175b982b with d's environment stop planted never to settle, the hub stop returns within the environment call's deadline plus 1 s on the controlled clock, with the same tally, events and stopped state, and reports d as overrun", async () => {
  const { hub, runs } = await fourHub('hang');
  expect(await judgeStop(hub, await hub.stop(ENV_DEADLINE + SECOND), runs, true)).toEqual([]);
});

it('#1788.175b982b a planted host that waits on the stop with no deadline never returns and fails, naming d', async () => {
  await kit();
  const { hub, runs } = await fourHub('hang', 'stop-without-deadline');
  const failures = await judgeStop(hub, await hub.stop(ENV_DEADLINE + SECOND), runs, true);
  expect(failures[0]).toContain(`the hub's stop never returned: ${D}`);
});

it("#1788.63dd3bff the hub started again after the stop whose d failed loads all four and reads 19 rows, 3 processes and 1 lease, with no lease left under d's earlier run", async () => {
  const { hub, root, releaseFile } = await fourHub('reject');
  const s = await hub.stop();
  expect(hubState(root), `the first stop ended stopped: ${JSON.stringify(s)}`).toBe('stopped');
  const again = await openHub(root, releaseFile, 4);
  const after = await tally(again.host);
  expect(rowsOf(after), `the tally after the start: ${JSON.stringify(after)}`).toBe(19);
  expect(processesOf(after)).toBe(3);
  expect(leasesOf(after), 'leases held after the start').toBe(1);
  expect(leasesOf(after, D), `leases held under ${D}`).toBe(1);
});

it('#1788.63dd3bff a planted host that skips the lease release for a package whose stop failed reads 2 leases and fails the kit, naming the lease', async () => {
  const compare = await kit();
  const { hub, root, releaseFile } = await fourHub('reject', 'keeps-failed-leases');
  const before = await tally(hub.host);
  await hub.stop();
  const again = await openHub(root, releaseFile, 4, 'keeps-failed-leases');
  const after = await tally(again.host);
  expect(leasesOf(after)).toBe(2);
  const report = compare(before, after);
  expect(report.verdict).toBe('FAIL');
  expect(report.failures.join('\n')).toMatch(/lease/);
});
