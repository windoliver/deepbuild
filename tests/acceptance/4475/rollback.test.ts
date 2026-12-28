import { expect, it } from 'vitest';
import { admit, child, committed, hubStart, intact, openWorld, piece, reopen, tempDir, versionAnswer } from './helpers.ts';

const AC = '#4475.afc0947e';
const S = 'acme/stocks';
const CRASH_MS = 3_000;

it(`${AC} upgrading a live ${S}@1.0.0 to a 2.0.0 whose process crashes on load leaves 1.0.0 loaded from its intact folder, installed.json naming it, and serving, with no further call`, async () => {
  const w = await openWorld();
  await admit(w.host, piece({ id: S }));
  const v1 = committed(w.home).find((e) => e.id === S)!;
  expect(await versionAnswer(w.host, S), '1.0.0 serves before the upgrade').toBe('1.0.0');
  const pkg = await w.host.install({ from: piece({ id: S, version: '2.0.0', crashes: { afterMs: CRASH_MS } }), builtBy: null });
  const checked = await w.host.check(pkg);
  expect(checked.passed, `2.0.0 passes conformance, where it doesn't crash: ${checked.reasons.join('; ')}`).toBe(true);
  const load = await w.host.load(pkg);
  expect(load.status, '2.0.0 crashes on load, so it is not what loads').not.toBe('loaded');
  expect((await w.host.loaded()).filter((l) => l.id === S).map((l) => l.version), 'what is loaded of stocks after the crash').toEqual(['1.0.0']);
  expect(committed(w.home).filter((e) => e.id === S).map((e) => `${e.version} ${e.folder}`), 'installed.json names 1.0.0 in its own folder').toEqual([`1.0.0 ${v1.folder}`]);
  expect(intact(v1), `1.0.0's folder ${v1.folder} is intact, its digest the one it installed with`).toBe(true);
  expect(await versionAnswer(w.host, S), '1.0.0 serves after the crash').toBe('1.0.0');
}, 180_000);

it(`${AC} a hub killed while ${S}@2.0.0 is loading, whose process crashes on load, starts again on the same home with 1.0.0 loaded from its intact folder and serving, with no further call`, async () => {
  const dir = tempDir('upgrade');
  const host = child(['upgrade', dir, piece({ id: S }), piece({ id: S, version: '2.0.0', crashes: { afterMs: CRASH_MS } })]);
  await host.line('LOADING', 120_000);
  host.kill();
  expect((await host.exit).signal, 'the first hub is killed mid-load').toBe('SIGKILL');
  const w = await reopen(dir);
  const started = await hubStart(w.host);
  const v1 = committed(w.home).find((e) => e.id === S);
  expect((await w.host.loaded()).filter((l) => l.id === S).map((l) => l.version), `what is loaded of stocks once the hub starts again: ${JSON.stringify(started)}`).toEqual(['1.0.0']);
  expect(v1?.version, 'installed.json names 1.0.0').toBe('1.0.0');
  expect(intact(v1!), `1.0.0's folder ${v1!.folder} is intact, its digest the one it installed with`).toBe(true);
  expect(await versionAnswer(w.host, S), '1.0.0 serves after the restart').toBe('1.0.0');
}, 240_000);
