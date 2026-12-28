import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CORES, PINNED_LOAD, PRESSES, baked, bakeLine, build, cleanScratch, isObj, list, livePlay, obj, p99, readings, scratch, serialsOf, show, showRun,
  sizedRepeats, storeProgram, verdict, type Built, type Obj,
} from './helpers.ts';

let showBin: Built = { bin: '', error: 'not built' };
let logicBin: Built = { bin: '', error: 'not built' };

beforeAll(() => {
  logicBin = build('deep-logic', true);
  showBin = build('deep-show', false);
// deadline: two cargo builds, each bounded at nine minutes by build's own timeout
}, 1_100_000);
afterAll(() => cleanScratch());

function store(): string {
  const root = mkdtempSync(join(scratch(), 'store-'));
  storeProgram(root);
  return root;
}

function outs(port: Obj): Obj[] {
  return list(port['received'], 'the port\'s received messages')
    .map((m, i) => obj(m, `received ${i}`))
    .filter((m) => isObj(m['message']) && typeof m['message']['step'] === 'number');
}

describe('#210.91594eec budgets: a port\'s delivery, an each reading of 16 values, and a piece with no port and only latest readings', () => {
  it('#210.91594eec a port delivers each step\'s entries within 2 ms of the step at the 99th percentile, over a 10 s live play of the port fixture, judged on five timed runs by the one-minute load pinned above the cores and the idle cores read', async (ctx) => {
    expect(showBin.error, 'deep-show builds').toBe('');
    const root = store();
    const live = livePlay(true);
    const serials = serialsOf(showBin.bin, root, live);
    const calls = [...live.prefix, ...live.rest(serials)];
    const playAt = calls.findIndex((c) => c['call'] === 'play');
    const connectAt = calls.findIndex((c) => c['call'] === 'connect');
    const portAt = calls.findIndex((c) => c['call'] === 'port');
    const scenario = (): { ms: number; delays: number[] } => {
      const { ms, replies } = showRun(showBin.bin, root, calls, 'the port fixture played live for 10 s');
      expect(replies[playAt]!['playing'], `your click's serial plays the piece: ${show(replies[playAt])}`).toBe(true);
      const opened = obj(replies[connectAt]!['port'], `Connect with your click's serial answers the port: ${show(replies[connectAt])}`);
      expect(opened['state'], `the port opens on your Connect: ${show(opened)}`).toBe('open');
      const port = obj(replies[portAt]!['port'], `the port's state: ${show(replies[portAt])}`);
      const sent = outs(port);
      expect(sent.length, `the plug-in receives one Out for each step a press landed in (${PRESSES} presses, 50 ms apart): ${show(port)}`).toBeGreaterThanOrEqual(PRESSES - 2);
      const delays = sent.map((m, i) => {
        const message = obj(m['message'], `Out ${i}`);
        const entries = list(message['entries'], `Out ${i}'s entries`);
        expect(entries.length, `Out ${i} carries the step's entries: ${show(message)}`).toBeGreaterThan(0);
        for (const e of entries) expect(obj(e, `Out ${i}'s entry`)['control'], `Out ${i} carries only the notes control's entries`).toBe('notes');
        const ns = m['delay_ns'];
        expect(typeof ns === 'number' && Number.isFinite(ns) && ns >= 0, `Out ${i} says how long after its step it was handed to the plug-in: ${show(m)}`).toBe(true);
        return ns as number;
      });
      return { ms, delays };
    };
    const warm = scenario();
    const repeats = sizedRepeats(warm.ms, 600, 8);
    const r = await readings(() => {
      const delays: number[] = [];
      for (let n = 0; n < repeats; n++) delays.push(...scenario().delays);
      return p99(delays) / 1e6;
    });
    rmSync(root, { recursive: true, force: true });
    await verdict(ctx, `the port's delivery after its step, p99 in ms, ${repeats} live plays a run, the load pinned at ${PINNED_LOAD} on ${CORES} cores`, 2, r);
// deadline: six to forty-eight 10 s live plays of a debug deep-show, seconds each
  }, 480_000);

  it('#210.91594eec an each reading of 16 values adds under 0.05 ms a step: a bake whose item reads 16 values a step against the same bake whose item leaves them unread, judged on five timed runs by the one-minute load pinned above the cores and the idle cores read', async (ctx) => {
    expect(logicBin.error, 'deep-logic builds').toBe('');
    const steps = 6000;
    const read = bakeLine({ reads: true, delivery: 'each', perStep: 16, steps });
    const unread = bakeLine({ reads: false, delivery: 'each', perStep: 16, steps });
    const pair = (first: boolean): { read: number; unread: number } => {
      const once = (reads: boolean): number => {
        const b = baked(logicBin.bin, reads ? read : unread, `a bake of ${steps} steps, 16 values a step, ${reads ? 'read each' : 'unread'}`);
        expect(b.steps, 'the bake reports each step').toBe(steps);
        if (reads) {
          expect(b.presses, `the item read every value: 16 a step over ${steps} steps, its counts summed`).toBeGreaterThanOrEqual(16 * (steps - 1));
          expect(b.presses, 'and no value twice').toBeLessThanOrEqual(16 * steps);
        } else expect(b.presses, 'an item that reads nothing counts nothing').toBe(0);
        return b.ms;
      };
      if (first) {
        const a = once(true);
        return { read: a, unread: once(false) };
      }
      const b = once(false);
      return { read: once(true), unread: b };
    };
    const warm = pair(true);
    const pairs = sizedRepeats(warm.read + warm.unread, 1500, 10);
    const r = await readings(() => {
      let added = 0;
      for (let n = 0; n < pairs; n++) {
        const p = pair(n % 2 === 0);
        added += p.read - p.unread;
      }
      return Math.max(0, added / (pairs * steps));
    });
    await verdict(ctx, `the ms an each reading of 16 values adds a step, over ${pairs} pairs of ${steps}-step bakes a run, the load pinned at ${PINNED_LOAD} on ${CORES} cores`, 0.05, r);
// deadline: six runs of up to ten pairs of release bakes of 6,000 steps, under a second each
  }, 300_000);

  it('#210.91594eec a piece with no port and only latest readings gains no work per frame: its live play does no port work in any frame, and a bake reading its latest value a step costs within 10% of the same bake with the value unread, judged on five timed runs by the one-minute load pinned above the cores and the idle cores read', async (ctx) => {
    expect(showBin.error, 'deep-show builds').toBe('');
    expect(logicBin.error, 'deep-logic builds').toBe('');
    const root = store();
    const live = livePlay(false);
    const serials = serialsOf(showBin.bin, root, live);
    const calls = [...live.prefix, ...live.rest(serials)];
    const { replies } = showRun(showBin.bin, root, calls, 'the fixture with no port played live for 10 s');
    rmSync(root, { recursive: true, force: true });
    const playAt = calls.findIndex((c) => c['call'] === 'play');
    expect(replies[playAt]!['playing'], `your click's serial plays the piece: ${show(replies[playAt])}`).toBe(true);
    const transport = obj(replies[calls.length - 1]!['transport'], `the play's transport: ${show(replies[calls.length - 1])}`);
    expect(list(transport['frames'], 'frames').length, `the play drew frames: ${show(transport)}`).toBeGreaterThan(0);
    expect(list(transport['steps'], 'steps').length, `the play ran steps: ${show(transport)}`).toBeGreaterThan(0);
    expect(transport['port_work'], `a piece with no port does no port work in any frame: ${show(transport)}`).toBe(0);

    const steps = 6000;
    const read = bakeLine({ reads: true, delivery: 'latest', perStep: 1, steps });
    const unread = bakeLine({ reads: false, delivery: 'latest', perStep: 1, steps });
    const pair = (first: boolean): { read: number; unread: number } => {
      const once = (reads: boolean): number => {
        const b = baked(logicBin.bin, reads ? read : unread, `a bake of ${steps} steps, one value a step, ${reads ? 'read latest' : 'unread'}`);
        expect(b.steps, 'the bake reports each step').toBe(steps);
        if (reads) {
          expect(b.presses, `the latest reading holds one value a step over ${steps} steps`).toBeGreaterThanOrEqual(steps - 1);
          expect(b.presses, 'and never more than one').toBeLessThanOrEqual(steps);
        } else expect(b.presses, 'an item that reads nothing counts nothing').toBe(0);
        return b.ms;
      };
      if (first) {
        const a = once(true);
        return { read: a, unread: once(false) };
      }
      const b = once(false);
      return { read: once(true), unread: b };
    };
    const warm = pair(true);
    const pairs = sizedRepeats(warm.read + warm.unread, 1500, 10);
    const r = await readings(() => {
      let withRead = 0;
      let without = 0;
      for (let n = 0; n < pairs; n++) {
        const p = pair(n % 2 === 0);
        withRead += p.read;
        without += p.unread;
      }
      return withRead / without;
    });
    await verdict(ctx, `a latest reading's step cost over the same steps with it unread, a ratio over ${pairs} pairs of ${steps}-step bakes a run, the load pinned at ${PINNED_LOAD} on ${CORES} cores`, 1.1, r);
// deadline: one live play and six runs of up to ten pairs of release bakes of 6,000 steps
  }, 300_000);
});
