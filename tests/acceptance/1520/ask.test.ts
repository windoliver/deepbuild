import { expect, test } from 'vitest';
import {
  AC4, allEvents, askHome, finishedOf, heldWords, hubHeld, listed, load, must, pause, raiseAsk, settle, sleep, startCheck, startHub, startedOf, stopHub,
  type Sample,
} from './helpers.ts';

test(`${AC4} with only an open ask and no run going, the hub holds no idle-sleep assertion`, async () => {
  const h = askHome();
  const hub = await startHub(h);
  try {
    const ask = await raiseAsk(h);
    const events = await settle(hub, (all) => all.some((e) => e.kind === 'ask.created' && `ask:${e.id}` === ask), 60_000);
    must(events.some((e) => e.kind === 'ask.created' && `ask:${e.id}` === ask), `BLOCKED: ${ask} isn't in the record: ${listed(events.filter((e) => e.kind.startsWith('ask.')))}`);
    const raised = Date.now();
    const samples: Sample[] = [];
    while (Date.now() < raised + 40_000) {
      samples.push(hubHeld(hub.pid));
      // absence: #1520.3723b73b no assertion held while only the ask is open is shown only over a stretch of time, 40 s of pmset reads 3 s apart, since no event marks when a hub would take one for the ask
      await sleep(3000);
    }
    const now = await allEvents(hub);
    const running = now.filter((e) => e.kind === 'run.started' && !finishedOf(now, String(e.data.run ?? e.subject)));
    must(running.length === 0, `BLOCKED: a run was going while the ask was open, so this isn't the case of only an ask: ${listed(running)}`);
    must(!now.some((e) => (e.kind === 'ask.answered' || e.kind === 'ask.defaulted' || e.kind === 'ask.closed') && e.subject === ask), `BLOCKED: ${ask} closed before the reads ended`);
    must(samples.length >= 5, `INCONCLUSIVE: only ${samples.length} pmset reads in the 40 s (${load()})`);
    const holding = samples.filter((s) => s.held.length > 0);
    expect(holding.map((s) => `${s.at - raised} ms after ${ask} was raised: ${heldWords(s)}`), 'with only an open ask and no run, the hub holds no idle-sleep assertion').toEqual([]);

    const check = await startCheck(hub, h.work, 'fixture-control', 40);
    await settle(hub, (all) => startedOf(all, check.run) !== undefined, 120_000);
    let control: Sample = hubHeld(hub.pid);
    for (const end = Date.now() + 20_000; control.held.length === 0 && Date.now() < end;) {
      await pause(2000);
      control = hubHeld(hub.pid);
    }
    expect(control.held.map((x) => x.line), `control: once ${check.check} runs on the same hub, it holds the idle-sleep assertion (it held: ${heldWords(control)}), so the empty reads above are the ask's, not a hub that never holds one`).not.toEqual([]);
  } finally {
    await stopHub(hub);
  }
}, 900_000);
