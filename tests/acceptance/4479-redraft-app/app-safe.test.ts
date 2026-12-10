import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { call, hubHome, hubRunning, startHub, stopHub, waitFor, type Hub, type Line } from '../4479/helpers.ts';
import { appBinary, childEnv, cleanup, onMac, run, setUpHome, shown } from '../41/app/helpers.ts';

afterAll(cleanup, 60_000);

const AC_SAFE = '#4479.1c09098d';
const BUILD = 3_600_000;
const CHECK = 120_000;

function corruptDisk(root: string): void {
  mkdirSync(join(root, 'extensions', 'acme', 'broken', '1.0.0-x'), { recursive: true });
  writeFileSync(join(root, 'extensions', 'installed.json'), '{"acme/broken": {"id": "acme/broken", "version": "1.0.0", "folder": ');
  writeFileSync(join(root, 'extensions', 'acme', 'broken', '1.0.0-x', 'deepbuild.json'), '{ "id": "acme/broken", "version": ');
  writeFileSync(join(root, 'extensions', 'acme', 'broken', '1.0.0-x', 'index.js'), 'throw Error("never runs");\n');
  mkdirSync(join(root, 'packs', 'refused'), { recursive: true });
  writeFileSync(join(root, 'packs', 'acme-broken.json'), '{"ref": "acme/broken@1", "digest": ');
}

async function safeHubOverCorruptDisk(): Promise<Hub> {
  const at = hubHome();
  corruptDisk(at.root);
  const hub = await startHub(at, true);
  if ('failed' in hub) throw Error(`deep hub run --safe over a corrupted installed.json, packs/ and extension folder didn't start: ${hub.failed}`);
  return hub;
}

async function askListedInAppInbox(hub: Hub): Promise<{ raised: Line; row: Line | undefined }> {
  const raised = await call(hub, 'app', 'agents.propose', { via: 'app', server: { name: 'dh4479-app-probe', transport: 'stdio', command: process.execPath, args: ['-e', '0'] }, agents: ['claude-code'] });
  if (raised.error) return { raised, row: undefined };
  const ask = String(raised.result.ask);
  const row = await waitFor(async () => {
    const inbox = await call(hub, 'app', 'inbox.read', {});
    return ((inbox.result?.asks ?? []) as Line[]).find((r) => r.ask === ask);
  }, 30_000);
  return { raised, row };
}

it(`${AC_SAFE} deep-app --hub-check against deep hub run --safe over a corrupted installed.json, packs/ entry and extension manifest prints hub ok and exits 0, and an ask raised on that hub is listed by the app's inbox.read`, async () => {
  onMac();
  const app = await appBinary();
  const hub = await safeHubOverCorruptDisk();
  try {
    expect(hub.ready.safe, `the ready line says safe mode: ${JSON.stringify(hub.ready)}`).toBe(true);
    const env = { ...childEnv(setUpHome()), HOME: hub.home };
    const ran = await run(app, ['--hub-check'], { env, cwd: hub.home, timeoutMs: CHECK });
    if (ran.timedOut || ran.signal) expect.fail(`deep-app --hub-check didn't finish on its own: ${shown(ran)}`);
    expect(ran.code, `deep-app --hub-check against the safe hub exits 0: ${shown(ran)}`).toBe(0);
    expect(ran.stdout, `deep-app --hub-check prints hub ok: ${shown(ran)}`).toMatch(/^hub ok/m);
    expect(ran.stderr, `the safe hub refused none of the window's calls: ${shown(ran)}`).not.toMatch(/refused a call/);
    const { raised, row } = await askListedInAppInbox(hub);
    expect(raised.error, `an ask is raised on the safe hub: ${JSON.stringify(raised)}`).toBeUndefined();
    expect(row, `the app's inbox.read lists the ask ${String(raised.result?.ask)}`).toBeDefined();
    expect(hubRunning(hub), `the safe hub still runs: ${hub.stderr().slice(-1500)}`).toBe(true);
  } finally {
    await stopHub(hub);
  }
}, BUILD);
