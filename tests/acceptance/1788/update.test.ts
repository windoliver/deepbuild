import { expect, it } from 'vitest';
import { idOf, installChecked, kit, lifecyclePackage, loadThree, minutes, openWorld, press, rollback, rowsOf, runsIn, shape, tally, type World } from './helpers.ts';

const B = idOf('b');

async function failedUpdate(w: World): Promise<string> {
  const v2 = await lifecyclePackage('b', { version: '2.0.0', second: true, extraChord: '⌥9', throws: true });
  try {
    const load = await w.host.load(await installChecked(w.host, v2));
    return load.status === 'loaded' ? 'loaded' : load.reason;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
async function mountedUpdate(w: World): Promise<void> {
  const load = await w.host.load(await installChecked(w.host, await lifecyclePackage('b', { version: '2.0.0', second: true, extraChord: '⌥9' })));
  expect(load.status, `b@2.0.0 mounted: ${JSON.stringify(load)}`).toBe('loaded');
}

it('#1788.d367cf46 an update to b@2.0.0 that throws on mount leaves the tally as before it: 6 rows for 1.0.0 and 0 for 2.0.0; ⌥9 reaches nothing and ⌥2 reaches 1.0.0 once', async () => {
  const w = await openWorld();
  await loadThree(w);
  const before = await tally(w.host);
  const outcome = await failedUpdate(w);
  expect(outcome, 'b@2.0.0 throws on mount, so the update fails').not.toBe('loaded');
  const after = await tally(w.host);
  expect(rowsOf(after, B, '1.0.0'), `b@1.0.0's rows after the failed update: ${JSON.stringify(after)}`).toBe(6);
  expect(rowsOf(after, B, '2.0.0'), "b@2.0.0's rows after the failed update").toBe(0);
  expect(shape(after), 'the tally after the failed update, against the one before it').toEqual(shape(before));
  expect(await press(w.host, '⌥9', 'b.board'), 'what ⌥9 reaches').toEqual([]);
  expect((await press(w.host, '⌥2', 'b.board')).map((r) => `${r.extension}@${r.version}`), 'what ⌥2 reaches').toEqual([`${B}@1.0.0`]);
});

it("#1788.d367cf46 a planted loader that leaves version 2's chord bound fails the kit, naming ⌥9 and the version", async () => {
  const compare = await kit();
  const w = await openWorld('leaves-new-chord-bound');
  await loadThree(w);
  const before = await tally(w.host);
  await failedUpdate(w);
  const report = compare(before, await tally(w.host));
  expect(report.verdict).toBe('FAIL');
  expect(report.failures.join('\n')).toContain('⌥9');
  expect(report.failures.join('\n')).toContain('2.0.0');
});

it('#1788.819d17cd b@2.0.0 mounted with its 8 rows and rolled back to 1.0.0 reads 6 rows for 1.0.0 and 0 for 2.0.0, and its second schedule runs 0 times in the next 100 minutes', async () => {
  const w = await openWorld();
  await loadThree(w);
  await mountedUpdate(w);
  const mounted = await tally(w.host);
  expect(rowsOf(mounted, B, '2.0.0'), `b@2.0.0's rows once mounted: ${JSON.stringify(mounted)}`).toBe(8);
  await rollback(w.host, B);
  const after = await tally(w.host);
  expect(rowsOf(after, B, '1.0.0'), `b@1.0.0's rows after the rollback: ${JSON.stringify(after)}`).toBe(6);
  expect(rowsOf(after, B, '2.0.0'), "b@2.0.0's rows after the rollback").toBe(0);
  const from = w.now();
  await minutes(w, 100);
  expect(await runsIn(w, 'ext.b.second', from, w.now()), "runs of b@2.0.0's second schedule in the 100 minutes after the rollback").toBe(0);
});

it('#1788.819d17cd a planted rollback that swaps the files and keeps what is registered leaves 8 rows and fails the kit, naming the schedule', async () => {
  const compare = await kit();
  const w = await openWorld('rollback-keeps-registered');
  await loadThree(w);
  const before = await tally(w.host);
  await mountedUpdate(w);
  await rollback(w.host, B);
  const after = await tally(w.host);
  expect(rowsOf(after, B), `b's rows after the planted rollback: ${JSON.stringify(after)}`).toBe(8);
  const report = compare(before, after);
  expect(report.verdict).toBe('FAIL');
  expect(report.failures.join('\n')).toMatch(/schedule/);
});
