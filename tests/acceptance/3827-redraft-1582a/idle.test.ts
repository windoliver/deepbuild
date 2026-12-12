import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, it } from 'vitest';
import { awake, bytes, C1, C4, C5, C6, endedRuns, IDLE_MINUTES, idle, idled, idsOf, inCheckout, JOBS, lines, living, note, openHub, processesOf, reading, REPO, rowTasks, shared, SOURCES, startsOf, text, unread, type Reading } from '../3827/helpers.ts';
import { channelPackage, type ChannelName } from '../65-redraft-1582a/channels.ts';

const PACKAGES = realpathSync(mkdtempSync('/tmp/dh3827-'));
afterAll(() => rmSync(PACKAGES, { recursive: true, force: true }), 120_000);
const asPackageName = (name: ChannelName): string => relative(join(REPO, 'packages'), channelPackage(name, PACKAGES));
const CHANNELS = (['chat', 'email', 'paseo', 'text'] as const).map(asPackageName);
const SHIPPED = [...CHANNELS, ...JOBS, ...SOURCES];
const NOTHING_OPEN = idsOf(JOBS);
const HOLDERS = idsOf([...CHANNELS, ...SOURCES]);
const ALL = idsOf(SHIPPED);
const TEN_MINUTES = 10;
const HOUR = 60;
const READER_SHARE = 0.05;

const world = shared(async () => {
  const hub = await openHub(SHIPPED);
  const loaded = await reading(hub);
  note('loaded', `the 14 packages as loaded, before any idle time, ${loaded.sum === null ? 'with a reading missing' : `${bytes(loaded.sum)} over ${loaded.processes} processes`}\n${lines(loaded)}`, loaded);
  return { hub, loaded };
});

function everyPackageRuns(loaded: Reading): void {
  assert.deepEqual([CHANNELS.length, JOBS.length, SOURCES.length, ALL.length], [4, 8, 2, 14], 'this repo ships 14 packages: 4 channels, 8 jobs and 2 sources');
  const without = loaded.rows.filter((row) => !row.listed || row.pids.length !== 1).map((row) => `${row.id} (${row.listed ? 'listed' : 'not listed'}, ${row.pids.length} processes)`);
  assert.ok(loaded.rows.length === 14 && !without.length, `as loaded, each of the 14 packages is listed and has one process of its own, and ${without.join(', ') || `${loaded.rows.length} are installed`} ${without.length === 1 ? 'does' : 'do'} not`);
}

it(`${C1} after five idle minutes with no call a process is left for each of the 6 packages that hold a stream source or a listening channel, and for none of the 8 that hold nothing open`, async () => {
  const { hub, loaded } = await world();
  everyPackageRuns(loaded);
  await idle(hub, IDLE_MINUTES - 1);
  const early = idled(hub) < IDLE_MINUTES ? ALL.filter((id) => !processesOf(hub, id).length) : [];
  assert.deepEqual(early, [], `${IDLE_MINUTES - 1} idle minutes after its load ${early.join(', ')} has no process: an idle package's process ends once it has had no call for ${IDLE_MINUTES} minutes, not before`);
  await idle(hub, IDLE_MINUTES);
  await awake(hub, NOTHING_OPEN);
  const kept = NOTHING_OPEN.filter((id) => processesOf(hub, id).length > 0);
  const gone = HOLDERS.filter((id) => !processesOf(hub, id).length);
  assert.ok(!kept.length && !gone.length, `after ${IDLE_MINUTES} idle minutes with no call, ${kept.length} of the ${NOTHING_OPEN.length} packages that hold nothing open still have a process (${kept.map((id) => `${id} pid ${processesOf(hub, id).join(', ')}`).join('; ') || 'none'}), and ${gone.length} of the ${HOLDERS.length} that hold a stream source or a listening channel have none (${gone.join(', ') || 'none'})`);
}, 900_000);

it(`${C1} the reading at five idle minutes lists every one of the 14 packages, with its process's footprint or as asleep`, async () => {
  const { hub, loaded } = await world();
  everyPackageRuns(loaded);
  await idle(hub, IDLE_MINUTES);
  await awake(hub, NOTHING_OPEN);
  const read = await reading(hub);
  note('five-idle-minutes', `the 14 packages at ${IDLE_MINUTES} idle minutes\n${lines(read)}`, read);
  const unlisted = read.rows.filter((row) => !row.listed).map((row) => row.id);
  assert.deepEqual(unlisted, [], `at ${IDLE_MINUTES} idle minutes the host no longer lists ${unlisted.join(', ')} as loaded, so the reading can list it neither with a process's footprint nor as asleep: a package that sleeps stays loaded`);
  const doubled = read.rows.filter((row) => row.pids.length > 1).map((row) => `${row.id} (pid ${row.pids.join(', ')})`);
  assert.deepEqual(doubled, [], `the reading lists more than one process for ${doubled.join('; ')}: a package has one process, or is asleep`);
  unread(read, `at ${IDLE_MINUTES} idle minutes`);
  const asleep = read.rows.filter((row) => !row.pids.length).map((row) => row.id);
  assert.deepEqual(asleep, NOTHING_OPEN, `the reading at ${IDLE_MINUTES} idle minutes lists ${asleep.length} packages as asleep (${asleep.join(', ') || 'none'}) and ${read.processes} processes; the ${NOTHING_OPEN.length} packages that hold nothing open are ${NOTHING_OPEN.join(', ')}\n${lines(read)}`);
  const weightless = read.rows.filter((row) => row.pids.length && !(Number.isSafeInteger(row.footprintBytes) && row.footprintBytes! > 0)).map((row) => `${row.id}: ${text(row.footprintBytes)}`);
  assert.deepEqual(weightless, [], `the reading gives no footprint in bytes for a package with a process: ${weightless.join('; ')}`);
}, 900_000);

it(`${C5} the summed footprint of package processes on that hub at ten idle minutes has fallen from the 14 processes' by at least what the 8 packages that hold nothing open held`, async () => {
  const { hub, loaded } = await world();
  everyPackageRuns(loaded);
  unread(loaded, 'as loaded');
  await idle(hub, TEN_MINUTES);
  await awake(hub, NOTHING_OPEN);
  const read = await reading(hub);
  unread(read, `at ${TEN_MINUTES} idle minutes`);
  const held = loaded.rows.filter((row) => NOTHING_OPEN.includes(row.id));
  const needed = held.reduce((sum, row) => sum + row.footprintBytes!, 0);
  const fell = loaded.sum! - read.sum!;
  const words = `the summed footprint of package processes read ${bytes(loaded.sum!)} over ${loaded.processes} processes as loaded, which is what a hub that ends no idle package holds, and ${bytes(read.sum!)} over ${read.processes} processes at ${TEN_MINUTES} idle minutes: it fell by ${bytes(fell)}, and the ${held.length} packages that hold nothing open held ${bytes(needed)}`;
  note('ten-idle-minutes', `${words}\n${lines(read)}`, { loaded, tenIdleMinutes: read, fellBytes: fell, neededBytes: needed });
  assert.ok(held.length === NOTHING_OPEN.length && needed > 0, `the reading as loaded holds no footprint for the ${NOTHING_OPEN.length} packages that hold nothing open: ${text(held)}`);
  const allowed = Math.round((loaded.sum! - needed) * READER_SHARE);
  assert.ok(fell >= needed - allowed, `${words} (${held.map((row) => `${row.id} ${bytes(row.footprintBytes!)}`).join(', ')}); a fall of at least ${bytes(needed - allowed)} is asked: what they held, less ${Math.round(READER_SHARE * 100)}% of what the other packages held, the share #2698 holds its reader's footprint to\n${lines(read)}`);
}, 900_000);

it(`${C5} the summed footprint of the package processes a hub keeps is a row: a task of benchmarks/budgets.json carries this criterion`, () => {
  const rows = rowTasks();
  assert.ok(rows.length > 0, `no task of benchmarks/budgets.json lists ${C5} in its criteria, so the summed footprint of the package processes a hub keeps is no row beside #2677's`);
  const unrunnable = rows.filter((row) => !(Array.isArray(row.command) && row.command.length > 0 && row.command.every((word) => typeof word === 'string') && row.command.some(inCheckout))).map((row) => text(row));
  assert.deepEqual(unrunnable, [], `the task that carries ${C5} names no command that runs a file of this checkout: ${unrunnable.join('; ')}`);
});

it(`${C4} ${C6} a package that holds a stream source or a listening channel open keeps its process over an hour with no call`, async () => {
  const { hub, loaded } = await world();
  everyPackageRuns(loaded);
  const first = new Map(HOLDERS.map((id) => [id, { pid: loaded.rows.find((row) => row.id === id)!.pids[0]!, starts: startsOf(hub, id).length }]));
  await idle(hub, HOUR);
  const live = new Set(living(hub).map((start) => start.pid));
  const ended = await endedRuns(hub);
  const lost = HOLDERS.flatMap((id) => {
    const { pid, starts } = first.get(id)!;
    const run = startsOf(hub, id).find((start) => start.pid === pid)!.run;
    const why = [
      ...(live.has(pid) ? [] : [`its process (pid ${pid}) is gone`]),
      ...(ended.has(run) ? [`the record holds a process.ended for its run ${run}`] : []),
      ...(startsOf(hub, id).length > starts ? [`${startsOf(hub, id).length - starts} more processes were started for it`] : []),
    ];
    return why.length ? [`${id}: ${why.join(', ')}`] : [];
  });
  assert.deepEqual(lost, [], `over an hour with no call, a package that holds a stream source or a listening channel open was ended while it held it: ${lost.join('; ')}`);
}, 900_000);
