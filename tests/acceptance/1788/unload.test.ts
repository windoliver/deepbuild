import { expect, it } from 'vitest';
import { CHORDS, MINUTE, NAMES, SESSION_START, chordOf, idOf, kit, loadThree, minutes, openWorld, press, processesOf, rowsOf, runsIn, seen, tally, type Name, type World } from './helpers.ts';

const B = idOf('b');

async function unloadAll(w: World, order: Name[]): Promise<void> {
  for (const name of order) await w.host.disable(idOf(name));
}
async function rounds(w: World): Promise<void> {
  const pkgs = await loadThree(w);
  for (let round = 0; round < 2; round++) {
    await unloadAll(w, NAMES);
    for (const name of NAMES) {
      const load = await w.host.load(pkgs[name]);
      expect(load.status, `${idOf(name)} loaded again in round ${round + 2}: ${JSON.stringify(load)}`).toBe('loaded');
    }
  }
}
async function until(what: string, done: () => Promise<boolean> | boolean): Promise<void> {
  const end = Date.now() + 30_000;
  while (!(await done())) {
    if (Date.now() > end) throw Error(`BLOCKED: setup: ${what} never happened`);
    // deadline: paces the poll for the awaited condition, which the 30 s bound above turns into BLOCKED if it never comes
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
const readingsOf = async (w: World, name: Name): Promise<number> => (await w.host.readings(`ext.${name}.level`, { from: 0, to: Number.MAX_SAFE_INTEGER })).length;

async function heldUnload(w: World): Promise<string[]> {
  await loadThree(w);
  await minutes(w, 1);
  const run = (await w.host.loaded()).find((l) => l.id === B)?.run;
  w.http.hold = '/level/b';
  w.set(w.now() + MINUTE);
  await w.host.tick();
  await until("b's source call held open", () => w.http.held.length === 1);
  const readings = await readingsOf(w, 'b');
  const failures: string[] = [];
  const during = (await tally(w.host)).find((r) => r.package === B);
  if (!(Number(during?.calls) >= 1)) failures.push(`the tally counts ${String(during?.calls)} calls under way for ${B} while its source's call is held open: ${JSON.stringify(during)}`);
  const unloaded = w.now();
  const unloading = w.host.disable(B);
  await until('b leaving the loaded list', async () => !(await w.host.loaded()).some((l) => l.id === B));
  w.http.hold = null;
  for (const held of w.http.held.splice(0)) held.answer();
  await unloading;
  await w.host.idle();
  const from = w.now();
  await minutes(w, 100);
  const to = w.now();
  const made = (await readingsOf(w, 'b')) - readings;
  if (made !== 0) failures.push(`${B} made ${made} reading${made === 1 ? '' : 's'} after its unload, and its panel as many updates`);
  const bRuns = await runsIn(w, 'ext.b.poll', unloaded, to);
  if (bRuns !== 0) failures.push(`${B}'s schedule ran ${bRuns} times after its unload`);
  for (const name of ['a', 'c'] as const) {
    const n = await runsIn(w, `ext.${name}.poll`, from, to);
    if (n !== 100) failures.push(`${idOf(name)}'s schedule ran ${n} times in the 100 minutes, not 100`);
  }
  const tracked = (await w.events('process.tracked')).filter((e) => (e.data as { run?: string }).run === run);
  const ended = new Set((await w.events('process.ended')).filter((e) => (e.data as { run?: string }).run === run).map((e) => (e.data as { pid?: number }).pid));
  if (!tracked.length) failures.push(`the record tracks no process of ${B}'s run ${String(run)}`);
  for (const e of tracked) if (!ended.has((e.data as { pid?: number }).pid)) failures.push(`${B}'s process ${String((e.data as { pid?: number }).pid)} of run ${String(run)} has no process.ended`);
  return failures;
}

it('#1788.569aab07 a, b and c loaded read 18 rows and 3 processes, and unloaded in the order a, b, c, and again c, b, a, read the tally from before any loaded, row for row, with 0 processes', async () => {
  const w = await openWorld();
  const before = await tally(w.host);
  const pkgs = await loadThree(w);
  for (const order of [NAMES, [...NAMES].reverse()]) {
    for (const name of NAMES) if (!(await w.host.loaded()).some((l) => l.id === idOf(name))) expect((await w.host.load(pkgs[name])).status).toBe('loaded');
    const loaded = await tally(w.host);
    for (const name of NAMES) expect(rowsOf(loaded, idOf(name)), `${idOf(name)}'s rows: its handler, source, schedule, action, panel and chord ${CHORDS[name]}: ${JSON.stringify(loaded)}`).toBe(6);
    expect(rowsOf(loaded), 'rows with a, b and c loaded').toBe(18);
    expect(processesOf(loaded), 'processes with a, b and c loaded').toBe(3);
    await unloadAll(w, order);
    const after = await tally(w.host);
    expect(after, `the tally after unloading ${order.join(', ')}, against the one before any loaded`).toEqual(before);
    expect(processesOf(after)).toBe(0);
  }
});

it("#1788.569aab07 a planted host that keeps a schedule's timer after an unload reads 1 under that package's schedule slot, and the kit fails naming the package and the slot", async () => {
  const compare = await kit();
  const w = await openWorld('keeps-schedule-timer');
  const before = await tally(w.host);
  await loadThree(w);
  await unloadAll(w, NAMES);
  const after = await tally(w.host);
  expect(after.find((r) => r.package === idOf('a'))?.schedules, `a's row after its unload on the planted host: ${JSON.stringify(after)}`).toBe(1);
  const report = compare(before, after);
  expect(report.verdict).toBe('FAIL');
  expect(report.failures.join('\n')).toContain(idOf('a'));
  expect(report.failures.join('\n')).toMatch(/schedule/);
});

it("#1788.2d3783ab after two rounds of load and unload and a third load, one event calls each handler once, one minute runs each schedule once, and ⌥2 in b's focused panel reaches b once", async () => {
  const w = await openWorld();
  await rounds(w);
  await w.host.deliver([SESSION_START]);
  for (const name of NAMES) expect(await seen(w, name), `${idOf(name)}'s handler after one session.start`).toMatchObject({ heard: 1 });
  const from = w.now();
  await minutes(w, 1);
  for (const name of NAMES) expect(await runsIn(w, `ext.${name}.poll`, from, w.now()), `${idOf(name)}'s schedule runs in one minute`).toBe(1);
  const t = await tally(w.host);
  expect(chordOf(t, '⌥2'), `the bindings of ⌥2 the tally holds after the third load: ${JSON.stringify(t)}`).toBe(1);
  const reached = await press(w.host, '⌥2', 'b.board');
  expect(reached.map((r) => r.extension), "what ⌥2 in b's focused panel reached").toEqual([B]);
  expect(await seen(w, 'b')).toMatchObject({ pressed: 1 });
});

it('#1788.2d3783ab a planted host that binds a package\'s chord again at each load reaches b 3 times, and the kit fails naming the chord', async () => {
  const compare = await kit();
  const w = await openWorld('binds-chord-each-load');
  const pkgs = await loadThree(w);
  const first = await tally(w.host);
  for (let round = 0; round < 2; round++) {
    await unloadAll(w, NAMES);
    for (const name of NAMES) await w.host.load(pkgs[name]);
  }
  expect((await press(w.host, '⌥2', 'b.board')).filter((r) => r.extension === B)).toHaveLength(3);
  const report = compare(first, await tally(w.host));
  expect(report.verdict).toBe('FAIL');
  expect(report.failures.join('\n')).toContain('⌥2');
});

it("#1788.37fa8689 b unloaded while its source's call is held open, then answered: over 100 minutes b makes 0 readings, 0 schedule runs and 0 panel updates, a's and c's schedules run 100 times each, and each process of b's run has a process.ended", async () => {
  const w = await openWorld();
  expect(await heldUnload(w)).toEqual([]);
});

it("#1788.37fa8689 a planted host that delivers the held call's answer records 1 reading and fails, naming the package", async () => {
  await kit();
  const w = await openWorld('delivers-held-answer');
  expect((await heldUnload(w)).join('\n')).toContain(`${B} made 1 reading`);
});
