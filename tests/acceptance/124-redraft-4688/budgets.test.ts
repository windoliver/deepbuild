import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { Drive, PANELS, SAVE, blocked, driveBin, fitOrSkip, fiveRuns, judge, nodesIn } from './helpers.ts';

const ID = '#124.b8efd107';
const LAUNCH_MS = 2000;
const ACTION_MS = 50;
const SNAPSHOT_MS = 20;
const MEMORY_BYTES = 500_000_000;
const CALLS_PER_RUN = 50;
const MEMORY_CALLS = 10;
// deadline: a cold cargo build of deep-replica and six timed blocks of replica calls fit well inside an hour
const BOUND = 3_600_000;

describe(`${ID} replica budgets on a fit reference Mac, each run judged by the cores it left idle`, () => {
  it(`${ID} a replica launches in under 2 s, from spawning deep-drive to launch's answer on a fixture panel`, async (ctx) => {
    const { b, machine } = await fitOrSkip(ctx);
    const bin = await driveBin();
    const timed = await fiveRuns(b, 'launch', 'ms', async () => {
      const at = performance.now();
      const drive = await Drive.start(bin);
      await drive.launch(PANELS.form);
      const ms = performance.now() - at;
      await drive.end();
      return ms;
    });
    judge(ctx, b, machine, 'a replica launches', LAUNCH_MS, timed);
  }, BOUND);

  it(`${ID} an action's round trip takes under 50 ms plus its wait: a click on Save, the reply's time less its waited_ms`, async (ctx) => {
    const { b, machine } = await fitOrSkip(ctx);
    const drive = await Drive.start(await driveBin());
    const { replica } = await drive.launch(PANELS.form);
    let clicks = 0;
    const timed = await fiveRuns(b, 'action round trip less its wait', 'ms', async () => {
      let sum = 0;
      for (let n = 0; n < CALLS_PER_RUN; n++) {
        const { reply, ms } = await drive.call({ call: 'act', replica, locator: SAVE, act: { kind: 'click' } });
        if (typeof reply.waited_ms !== 'number' || !Number.isFinite(reply.waited_ms)) blocked(`the click's reply gives no waited_ms: ${JSON.stringify(reply).slice(0, 300)}`);
        expect(reply.result, `the click on Save was delivered: ${JSON.stringify(reply).slice(0, 300)}`).toBe('delivered');
        sum += ms - reply.waited_ms;
        clicks += 1;
      }
      return sum / CALLS_PER_RUN;
    });
    const { reply } = await drive.call({ call: 'see', replica, see: { scope: 'window', include: ['roles', 'names', 'values'] } });
    expect(JSON.stringify(reply.snapshot), `the panel counted every click: Saved ${clicks}`).toContain(`Saved ${clicks}`);
    await drive.end();
    judge(ctx, b, machine, 'an action round trip less its wait', ACTION_MS, timed);
  }, BOUND);

  it(`${ID} a 2,000-node snapshot takes under 20 ms: see over the window of a panel of 2,000 controls`, async (ctx) => {
    const { b, machine } = await fitOrSkip(ctx);
    const drive = await Drive.start(await driveBin());
    const { replica } = await drive.launch(PANELS.many);
    const see = { call: 'see', replica, see: { scope: 'window', include: ['roles', 'names', 'values', 'bounds'] } };
    const { reply } = await drive.call(see);
    const nodes = nodesIn(reply.snapshot?.tree);
    console.log(`snapshot: the window's tree holds ${nodes} nodes`);
    if (nodes < 2000) blocked(`the many-nodes panel's snapshot holds ${nodes} nodes, under 2,000, so it times no 2,000-node snapshot`);
    const timed = await fiveRuns(b, 'snapshot', 'ms', async () => {
      let sum = 0;
      for (let n = 0; n < CALLS_PER_RUN; n++) sum += (await drive.call(see)).ms;
      return sum / CALLS_PER_RUN;
    });
    await drive.end();
    judge(ctx, b, machine, 'a 2,000-node snapshot', SNAPSHOT_MS, timed);
  }, BOUND);

  it(`${ID} a replica stays under 500 MB with two running on the machine at once: each one's peak resident memory`, async (ctx) => {
    const { b, machine } = await fitOrSkip(ctx);
    const bin = await driveBin();
    const one = async (): Promise<number> => {
      const drive = await Drive.start(bin, { peak: true });
      const { replica } = await drive.launch(PANELS.many);
      for (let n = 0; n < MEMORY_CALLS; n++) {
        await drive.call({ call: 'act', replica, locator: SAVE, act: { kind: 'click' } });
        await drive.call({ call: 'see', replica, see: { scope: 'window', include: ['roles', 'names', 'values', 'bounds'] } });
      }
      await drive.call({ call: 'screenshot', replica, screenshot: { target: 'window' } });
      const peak = await drive.end();
      if (peak === null) blocked('no peak resident memory was read');
      return peak!;
    };
    const timed = await fiveRuns(b, 'peak memory of the larger of two replicas', 'bytes', async () => {
      const peaks = await Promise.all([one(), one()]);
      console.log(`memory: the two replicas' peaks ${JSON.stringify(peaks)} bytes`);
      return Math.max(...peaks);
    });
    judge(ctx, b, machine, 'a replica\'s peak memory with two running', MEMORY_BYTES, timed);
  }, BOUND);
});
