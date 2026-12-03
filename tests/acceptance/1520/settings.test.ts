// AC7: holding the Mac awake changes no system setting and asks nothing. `pmset -g custom` is read before the hub
// starts and after a fixture check has run and the hub has stopped, and must read the same; the record holds no ask
// but the doctor's setup asks of a fresh home (about Claude Code's settings, `data.proves` `doctor <item>`, none naming
// sleep or power), and `deep inbox` lists no other ask. While the check runs the hub must hold its idle-sleep assertion: the control that makes this
// a run in which keeping awake happened, so a hub with no keep-awake at all fails this test too.
import { expect, test } from 'vitest';
import {
  AC7, allEvents, customSettings, deep, finishedOf, heldWords, hubHeld, load, makeHome, must, shown, sleep, startCheck, startHub, startedOf, stopHub,
  type Ev, type Line, type Sample,
} from './helpers.ts';

test(`${AC7} pmset -g custom reads the same before and after a run, and nothing asks you anything`, async () => {
  const before = customSettings();
  const h = makeHome();
  const hub = await startHub(h);
  const samples: Sample[] = [];
  let asked: string[] = [];
  let inbox: Line[] = [];
  let baseline: string[] = [];
  let doctor: string[] = [];
  try {
    await sleep(15_000);
    const first = await deep(h, ['inbox', '--json']);
    must(first.code === 0, `BLOCKED: deep inbox --json must list your asks: ${shown(first)}`);
    baseline = (((JSON.parse(first.stdout) as Line).rows ?? []) as Line[]).map((r) => String(r.id));
    const check = await startCheck(hub, h.work, 'fixture-settings', 30);
    let done = false;
    while (!done) {
      const events = await allEvents(hub);
      if (startedOf(events, check.run)) samples.push(hubHeld(hub.pid));
      done = finishedOf(events, check.run) !== undefined;
      if (!done) await sleep(2000);
    }
    await sleep(35_000);
    const events = await allEvents(hub);
    // The hub's doctor raises a fresh home's setup problems (data.proves `doctor <item>`, Claude Code's settings here)
    // whether or not anything runs, at start or a while after: those aren't this issue's, unless one is about sleep.
    const about = (e: Ev) => /sleep|awake|caffeinate|pmset|power setting/i.test(JSON.stringify(e.data));
    const setup = (e: Ev) => String(e.data?.proves ?? '').startsWith('doctor ') && !about(e);
    doctor = events.filter((e) => e.kind === 'ask.created' && setup(e)).map((e) => `ask:${e.id}`);
    asked = events.filter((e) => e.kind === 'ask.created' && !setup(e)).map((e) => `ask:${e.id} ${JSON.stringify(e.data).slice(0, 300)}`);
    const read = await deep(h, ['inbox', '--json']);
    must(read.code === 0, `BLOCKED: deep inbox --json must list your asks: ${shown(read)}`);
    inbox = (((JSON.parse(read.stdout) as Line).rows ?? []) as Line[]).filter((r) => !baseline.includes(String(r.id)) && !doctor.includes(String(r.id)));
  } finally {
    await stopHub(hub);
  }
  const after = customSettings();
  expect(after, 'pmset -g custom reads the same after the run as before it: no system setting changed').toBe(before);
  expect(asked, 'nothing asked you anything: the record holds no ask but the doctor\'s setup asks of a fresh home, and none about sleep or power').toEqual([]);
  expect(inbox.map((r) => String(r.title ?? r.id)), 'nothing asked you anything: deep inbox lists no ask it didn\'t list before the check').toEqual([]);
  must(samples.length >= 3, `INCONCLUSIVE: only ${samples.length} pmset reads while the check ran (${load()})`);
  expect(samples.some((s) => s.held.length > 0), `control: the hub held its idle-sleep assertion at some read while the check ran (reads: ${samples.map(heldWords).join(' | ')}), so this run is one where keeping awake happened`).toBe(true);
}, 900_000);
