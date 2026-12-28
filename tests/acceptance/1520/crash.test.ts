import { expect, test } from 'vitest';
import {
  AC3, bound, heldWords, hubHeld, load, makeHome, must, ownRun, ownTree, pause, settle, signal, sleep, startCheck, startHub, startedOf, type Sample,
} from './helpers.ts';

test(`${AC3} killing the hub by its PID ends its idle-sleep assertion within 2 s`, async () => {
  const h = makeHome();
  const hub = await startHub(h);
  let killed = false;
  try {
    const check = await startCheck(hub, h.work, 'fixture-long', 300);
    const events = await settle(hub, (all) => startedOf(all, check.run) !== undefined && all.some((e) => e.kind === 'process.tracked'), 120_000);
    must(startedOf(events, check.run) !== undefined, `BLOCKED: the fixture check ${check.run} never started (${load()})`);
    ownRun(events, check.run);
    let holding: Sample = hubHeld(hub.pid);
    for (const end = Date.now() + 60_000; holding.held.length === 0 && Date.now() < end;) {
      await pause(2000);
      holding = hubHeld(hub.pid);
    }
    expect(holding.held.map((x) => x.line), `while ${check.check} runs the hub holds an idle-sleep assertion before it is killed (${heldWords(holding)})`).not.toEqual([]);
    const holders = holding.held.map((x) => x.pid);
    ownTree(hub.pid);
    const at = Date.now();
    process.kill(hub.pid, 'SIGKILL');
    killed = true;
    // absence: #1520.2a47c7e1 the criterion's "within 2 s" is a read at a fixed time after the kill, which no event marks once the hub is dead; an earlier empty read could miss a holder that is slow to appear in pmset
    await sleep(Math.max(0, at + 2000 - Date.now()));
    const after = hubHeld(hub.pid, holders);
    expect(after.held.map((x) => `${x.line} [${x.args}]`), `2 s after the hub (PID ${hub.pid}) was killed, the assertion it held (PIDs ${holders.join(', ')}) must be gone; still held`).toEqual([]);
  } finally {
    if (!killed) ownTree(hub.pid);
    signal(hub.pid, 'SIGKILL');
    await Promise.race([hub.exit, bound(5000)]);
  }
}, 900_000);
