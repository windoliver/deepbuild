import { afterAll, describe, expect, it } from 'vitest';
import { asApp, hook, logEnd, makeHome, newSession, result } from '../34/helpers.ts';
import { appConfig, binaries, cleanup, Confirmer, confirmEnv, counts, ID, launchApp, relay, say, settled, startHub, waitFor, stopHub, type HubOptions, type Line } from './helpers.ts';

afterAll(cleanup, 120_000);

describe('a power cut that loses the tail', () => {
  it(`${ID.powerCut} #34's power-cut criterion still holds: a lost tail gives a new start ID, and the app redoes its reads`, async () => {
    await binaries();
    const home = makeHome();
    const options: HubOptions = { home, vfs: { cutAfter: 1_000_000_000 }, env: confirmEnv(new Confirmer()) };
    let hub = await startHub(options);
    const cli = await asApp(hub);
    const r = await relay(hub.socket);
    appConfig(home, r.path);
    const app = launchApp(home);
    try {
      await settled(r, 0, 'after launch');
      result(await cli.call('test.load', { verdicts: 1 }, 60_000));
      const kept = await logEnd(cli);
      const s = newSession(home, 'claude-code');
      for (let i = 0; i < 6; i++) await hook(hub.socket, s);
      await waitFor(() => r.heard() >= kept + 6, 60_000, `the app's subscription carrying ${kept + 1} to ${kept + 6}`);
      const before = hub.start;
      await stopHub(hub, 'SIGKILL');
      const cutAt = Date.now();
      hub = await startHub(options);
      const page = result(await (await asApp(hub)).call('events.read', { after: kept, limit: 1000 }));
      const survived = (page.events as Line[]).map((e) => e.log_pos as number).filter((p) => p > kept && p <= kept + 6);
      expect(survived, `BLOCKED: setup: the cut didn't lose ${kept + 1} to ${kept + 6}`).toEqual([]);
      expect(hub.start, 'a lost tail gives a new start ID').not.toBe(before);
      await settled(r, cutAt, 'after the restart that found a lost tail');
      const after = r.calls.filter((c) => c.at >= cutAt);
      const c = counts(after);
      say({ what: 'power cut', startBefore: before, startAfter: hub.start, ...c });
      expect(c.byMethod['inbox.read'] ?? 0, `after the lost tail the app didn't read the inbox again; its calls were ${JSON.stringify(c.byMethod)}`).toBeGreaterThan(0);
      const reread = after.filter((x) => x.method === 'events.read').map((x) => Number(x.params?.after ?? 0));
      expect(reread.some((p) => p <= kept), `after the lost tail the app didn't read the record again from before the lost positions ${kept + 1} to ${kept + 6}; its events.read started after ${JSON.stringify(reread)}`).toBe(true);
    } finally {
      await app.stop();
      await r.close();
      await stopHub(hub);
    }
  }, 900_000);
});
