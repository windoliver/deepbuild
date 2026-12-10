import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { appConfig, axProbe, binaries, cleanup, ID, installedRoot, judgeSilent, launchApp, makeHome, names, noFailures, poll, sampleMain, say, tempDir, waitFor } from './helpers.ts';

afterAll(cleanup, 120_000);

const WATCH_S = 30;
const SAYS_WITHIN_MS = 2000;
const DOWN = /hub isn.t answering/i;

function silentHub(): Promise<{ path: string; accepted: number[]; close(): Promise<void> }> {
  const path = join(tempDir(), 'silent.sock');
  const accepted: number[] = [];
  const held = new Set<net.Socket>();
  const server = net.createServer((s) => { accepted.push(Date.now()); held.add(s); s.on('error', () => undefined); s.resume(); });
  return new Promise((resolve) => server.listen(path, () => resolve({
    path, accepted,
    close: () => new Promise<void>((done) => { for (const s of held) s.destroy(); server.close(() => done()); }),
  })));
}

describe('a planted hub that accepts the app\'s connection and never answers', () => {
  it(`${ID.silent} the window keeps painting with no frame over 100 ms for 30 s, and the list says the hub isn't answering within 2 s`, async () => {
    await binaries();
    const home = makeHome();
    const hub = await silentHub();
    mkdirSync(join(installedRoot(home), 'app'), { recursive: true });
    writeFileSync(join(installedRoot(home), 'app', 'hub.token'), `${randomBytes(16).toString('hex')}\n`, { mode: 0o600 });
    appConfig(home, hub.path);
    const app = launchApp(home);
    try {
      const first = await waitFor(() => hub.accepted[0] ?? (app.child.exitCode !== null && -1), 60_000, 'the app\'s connection to the silent hub');
      expect(first, `BLOCKED: deep-app exited before it connected: ${app.err().slice(-800)}`).toBeGreaterThan(0);
      const probe = axProbe().then((path) => ({ path }), (e: Error) => ({ error: e.message }));
      let saidAt: number | undefined;
      let shown: string[] = [];
      let watching = true;
      const watcher = (async () => {
        const p = await probe;
        if (!('path' in p)) return;
        while (watching && saidAt === undefined) {
          shown = await names(p.path, app.pid);
          if (shown.some((n) => DOWN.test(n))) saidAt = Date.now();
          else await poll();
        }
      })();
      const s = await sampleMain(app.pid, WATCH_S).done;
      watching = false;
      await watcher;
      if (typeof s === 'string') throw Error(`BLOCKED: the window's thread can't be sampled: ${s}`);
      const stalls = judgeSilent(s);
      say({ what: 'silent hub', seconds: WATCH_S, total: s.total, idle: s.idle, accepted: hub.accepted.length, stalls, saidMs: saidAt === undefined ? null : saidAt - first, file: s.file });
      noFailures(stalls);
      const p = await probe;
      if (!('path' in p)) throw Error(p.error);
      expect(saidAt, `the list didn't say the hub isn't answering in ${WATCH_S} s; the window shows ${JSON.stringify(shown.slice(0, 40))}`).toBeDefined();
      expect(saidAt! - first, `the list said the hub isn't answering ${saidAt! - first} ms after the app connected, over ${SAYS_WITHIN_MS} ms`).toBeLessThanOrEqual(SAYS_WITHIN_MS);
    } finally {
      await app.stop();
      await hub.close();
    }
  }, 600_000);
});
