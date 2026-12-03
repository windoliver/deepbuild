// AC3: the assertion ends with the hub, even on a crash. A fixture check runs (300 s) so the hub holds its idle-sleep
// assertion; the test kills the hub by its PID (SIGKILL: no clean stop), and 2 s later pmset must list no assertion of
// the hub's: none from its old process tree, none from a caffeinate waiting on its PID, and not the PID seen holding it.
import { expect, test } from 'vitest';
import {
  AC3, heldWords, hubHeld, load, makeHome, must, ownRun, ownTree, settle, sleep, startCheck, startHub, startedOf, type Sample,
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
    // The hub holds it while the check runs: read until it does, up to 60 s, so the kill comes while it is held.
    let holding: Sample = hubHeld(hub.pid);
    for (const end = Date.now() + 60_000; holding.held.length === 0 && Date.now() < end;) {
      await sleep(2000);
      holding = hubHeld(hub.pid);
    }
    expect(holding.held.map((x) => x.line), `while ${check.check} runs the hub holds an idle-sleep assertion before it is killed (${heldWords(holding)})`).not.toEqual([]);
    const holders = holding.held.map((x) => x.pid);
    ownTree(hub.pid);
    const at = Date.now();
    process.kill(hub.pid, 'SIGKILL');
    killed = true;
    await sleep(Math.max(0, at + 2000 - Date.now()));
    const after = hubHeld(hub.pid, holders);
    expect(after.held.map((x) => `${x.line} [${x.args}]`), `2 s after the hub (PID ${hub.pid}) was killed, the assertion it held (PIDs ${holders.join(', ')}) must be gone; still held`).toEqual([]);
  } finally {
    if (!killed) ownTree(hub.pid);
    try { process.kill(hub.pid, 'SIGKILL'); } catch { /* gone */ }
    await Promise.race([hub.exit, sleep(5000)]);
  }
}, 900_000);
