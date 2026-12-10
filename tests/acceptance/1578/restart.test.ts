import { afterAll, describe, expect, it } from 'vitest';
import {
  appConfig, BIG, binaries, cleanup, counts, fillerRecord, ID, isRead, judgeFold, launchApp, noFailures, PLANT, referenceMac, relay, sampleMain,
  say, settled, SMALL, startHub, stopHub, theCall, waitFor, type Call, type Hub, type Relay, type Sampled, type Window,
} from './helpers.ts';

afterAll(cleanup, 120_000);

const HUB_START_MS = 600_000;
const FOLD_SAMPLE_S = 20;

interface Restarted { before: string; after: string; calls: Call[]; events: number }
interface Flow { fold?: Sampled | string; restarted?: Restarted; error?: string }

async function restartFlow(events: number, sampleFold: boolean): Promise<Flow> {
  const flow: Flow = {};
  let hub: Hub | undefined;
  let r: Relay | undefined;
  let app: Window | undefined;
  try {
    await binaries();
    const record = await fillerRecord(events);
    hub = await startHub({ home: record.home }, HUB_START_MS);
    r = await relay(hub.socket);
    appConfig(record.home, r.path);
    const launched = Date.now();
    app = launchApp(record.home);
    if (sampleFold) {
      await waitFor(() => r!.calls.some((c) => c.method === 'events.read') || app!.child.exitCode !== null, 600_000, 'the app\'s first events.read through the relay');
      flow.fold = await sampleMain(app.pid, FOLD_SAMPLE_S).done;
    }
    await settled(r, launched, 'after launch');
    const before = hub.start;
    await stopHub(hub);
    const restartAt = Date.now();
    hub = await startHub({ home: record.home }, HUB_START_MS);
    await settled(r, restartAt, 'after the clean restart');
    flow.restarted = { before, after: hub.start, calls: r.calls.filter((c) => c.at >= restartAt), events };
  } catch (e) {
    flow.error = (e as Error).message;
  } finally {
    await app?.stop();
    await r?.close();
    if (hub) await stopHub(hub);
  }
  return flow;
}

let big: Promise<Flow> | undefined;
const bigFlow = (): Promise<Flow> => (big ??= restartFlow(BIG, true));
let small: Promise<Flow> | undefined;
const smallFlow = (): Promise<Flow> => (small ??= restartFlow(SMALL, false));

function restartOf(flow: Flow, what: string): Restarted {
  if (!flow.restarted) throw Error(`BLOCKED: ${what}: ${flow.error ?? 'no restart was seen'}`);
  return flow.restarted;
}

function reading(label: string, r: Restarted): ReturnType<typeof counts> {
  const c = counts(r.calls);
  say({ what: label, events: r.events, startBefore: r.before, startAfter: r.after, ...c });
  return c;
}

describe('a clean restart of the hub on a large record', () => {
  it(`${ID.restart} after a clean restart on a record of 1,000,000 events, the app makes no read from position 0`, async () => {
    const r = restartOf(await bigFlow(), 'the 1,000,000-event restart');
    const c = reading('clean restart, 1,000,000 events', r);
    expect(c.calls, 'BLOCKED: the app made no call through the relay after the restart').toBeGreaterThan(0);
    expect(c.fromZero, `after a clean restart on 1,000,000 events the app read from position 0 ${c.fromZero} times (events.read with after 0); its reads after the restart were ${JSON.stringify(c.byMethod)}`).toBe(0);
  }, 1_800_000);

  it(`${ID.budget} on the reference Mac, a restart's reconnect is at most 5 reads, on a record of 1,000 events and on one of 1,000,000`, async (ctx) => {
    const off = referenceMac();
    if (off) ctx.skip(`INCONCLUSIVE: a budget on the reference Mac; ${off}; this is not a pass`);
    const large = reading('reconnect budget, 1,000,000 events', restartOf(await bigFlow(), 'the 1,000,000-event restart'));
    const little = reading('reconnect budget, 1,000 events', restartOf(await smallFlow(), 'the 1,000-event restart'));
    const over = [['1,000', little], ['1,000,000', large]].filter(([, c]) => (c as ReturnType<typeof counts>).reads > 5)
      .map(([n, c]) => `a restart's reconnect on ${n} events made ${(c as ReturnType<typeof counts>).reads} reads (${JSON.stringify((c as ReturnType<typeof counts>).byMethod)})`);
    noFailures(over);
  }, 1_800_000);

  it(`${ID.fold} during a forced fold of 1,000,000 events the window paints within 100 ms at the 95th percentile, and a planted fold on the window's thread (${PLANT}) fails, naming the call`, async () => {
    const flow = await bigFlow();
    if (!flow.fold) throw Error(`BLOCKED: no reading of the window's thread during the fold: ${flow.error ?? 'none taken'}`);
    if (typeof flow.fold === 'string') throw Error(`BLOCKED: the window's thread can't be sampled: ${flow.fold}`);
    say({ what: 'forced fold, plain', total: flow.fold.total, idle: flow.fold.idle, held: flow.fold.total - flow.fold.idle, call: theCall([...flow.fold.blocked, ...flow.fold.busy]), file: flow.fold.file });
    noFailures(judgeFold(flow.fold));
    await binaries();
    const record = await fillerRecord(BIG);
    const hub = await startHub({ home: record.home }, HUB_START_MS);
    const r = await relay(hub.socket);
    appConfig(record.home, r.path);
    const app = launchApp(record.home, { plant: PLANT });
    let planted: Sampled | string;
    try {
      await waitFor(() => r.calls.some((c) => isRead(c)) || app.child.exitCode !== null, 600_000, 'the planted app\'s first read through the relay');
      planted = await sampleMain(app.pid, FOLD_SAMPLE_S).done;
    } finally {
      await app.stop();
      await r.close();
      await stopHub(hub);
    }
    if (typeof planted === 'string') throw Error(`BLOCKED: the planted window's thread can't be sampled: ${planted}`);
    const failures = judgeFold(planted);
    say({ what: 'forced fold, planted', plant: PLANT, total: planted.total, idle: planted.idle, failures });
    expect(failures.length, `the planted fold on the window's thread (${PLANT}) passed the judge`).toBeGreaterThan(0);
    expect(failures.join('; '), 'the planted fold\'s failure names a call of the app').toMatch(/deep_app::/);
  }, 1_800_000);
});
