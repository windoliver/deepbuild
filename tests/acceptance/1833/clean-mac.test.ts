import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, openSync, statSync, ftruncateSync } from 'node:fs';
import net from 'node:net';
import { cpus, loadavg } from 'node:os';
import { basename, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, describe, expect, it } from 'vitest';
import { AC, blocked, cleanup, finderEnv, inconclusive, onMac, release, run, shown, stopLoginServices, tempDir, unpackApp, type Ran, type Release } from './helpers.ts';

const DOWNLOAD_LIMIT_BYTES = 80_000_000;
const SETUP_LIMIT_MS = 30_000;
const homes: string[] = [];
afterAll(() => {
  for (const home of homes) stopLoginServices(home);
  cleanup();
});

function downloadOver(file: string): string | null {
  const size = statSync(file).size;
  return size < DOWNLOAD_LIMIT_BYTES ? null : `the app download ${basename(file)} is ${size} bytes, not under 80 MB (${DOWNLOAD_LIMIT_BYTES} bytes)`;
}

function asksIn(ledger: string): string[] {
  if (!existsSync(ledger)) return [];
  const db = new DatabaseSync(ledger, { readOnly: true });
  try {
    return (db.prepare("SELECT kind FROM events WHERE kind LIKE 'ask.created%'").all() as { kind: string }[]).map((r) => r.kind);
  } finally {
    db.close();
  }
}

function nodeOrNpmOnThisMac(): string[] {
  const places = ['/usr/local/bin', '/opt/homebrew/bin', '/usr/bin'].flatMap((dir) => ['node', 'npm'].map((name) => join(dir, name))).filter(existsSync);
  const shell = process.env.SHELL ?? '/bin/zsh';
  const login = spawnSync(shell, ['-l', '-c', 'command -v node; command -v npm'], { encoding: 'utf8', env: { HOME: process.env.HOME ?? '', PATH: '/usr/bin:/bin', SHELL: shell }, timeout: 30_000 });
  return [...places, ...login.stdout.split('\n').map((l) => l.trim()).filter(Boolean)];
}

const answers = (socket: string) => new Promise<boolean>((resolve) => {
  const s = net.connect(socket);
  s.once('connect', () => { s.destroy(); resolve(true); });
  s.once('error', () => resolve(false));
});

let once: Promise<{ r: Release; home: string; ran: Ran }> | undefined;
function setUpOnCleanMac(): Promise<{ r: Release; home: string; ran: Ran }> {
  once ??= (async () => {
    onMac();
    const r = release();
    const found = nodeOrNpmOnThisMac();
    if (found.length) blocked(`this is no clean Mac: Node or npm is installed at ${[...new Set(found)].join(', ')}`);
    const app = unpackApp(r.download);
    const home = join(tempDir('dh1833c-'), 'h');
    homes.push(home);
    const ran = await run(join(app, 'Contents', 'MacOS', 'deep-app'), ['--set-up'], { env: finderEnv(home), timeoutMs: 600_000 });
    return { r, home, ran };
  })();
  return once;
}

describe(`${AC[2]} on a clean Mac one Set up click sets everything up and asks nothing else`, () => {
  it(`${AC[2]} with no Node or npm on the Mac, the release app's Set up, opened as Finder opens it, installs this release's deep, starts the hub and records no ask`, async () => {
    const { r, home, ran } = await setUpOnCleanMac();
    if (ran.code !== 0) expect.fail(`${AC[2]} Set up must succeed on a clean Mac with no Node or npm: ${shown(ran)}`);
    const deep = join(home, '.deepbuild', 'versions', 'current', 'bin', 'deep');
    expect(existsSync(deep), `${AC[2]} Set up must install the app's runtime as the current version, ${deep}`).toBe(true);
    const version = await run(deep, ['--version'], { env: finderEnv(home), timeoutMs: 60_000 });
    expect(`${version.stdout}${version.stderr}`, `${AC[2]} the installed deep must run with no Node on the Mac and be this release: ${shown(version)}`).toContain(r.version);
    expect(await answers(join(home, '.deepbuild', 'hub.sock')), `${AC[2]} Set up must leave the hub answering`).toBe(true);
    expect(asksIn(join(home, '.deepbuild', 'ledger.db')), `${AC[2]} one Set up click asks nothing else`).toEqual([]);
  }, 1_200_000);

  it(`${AC[2]} (wrong program) a record holding an ask after Set up fails, naming the ask`, () => {
    const ledger = join(tempDir('dh1833l-'), 'ledger.db');
    const db = new DatabaseSync(ledger);
    db.exec("CREATE TABLE events (log_pos INTEGER PRIMARY KEY, kind TEXT NOT NULL); INSERT INTO events (kind) VALUES ('setup.step'), ('ask.created')");
    db.close();
    expect(asksIn(ledger)).toEqual(['ask.created']);
  });
});

describe(`${AC[3]} the app download under 80 MB and setup under 30 s on a clean Mac`, () => {
  it(`${AC[3]} the release's app download is under 80 MB`, () => {
    const r = release();
    const over = downloadOver(r.download);
    if (over) expect.fail(`${AC[3]} ${over}`);
  });

  it(`${AC[3]} Set up from the release app on a clean Mac takes under 30 s`, async () => {
    const { ran } = await setUpOnCleanMac();
    if (ran.code !== 0) expect.fail(`${AC[3]} Set up didn't succeed, so it has no time to judge: ${shown(ran)}`);
    const load = loadavg()[0]!;
    if (ran.ms >= SETUP_LIMIT_MS && load >= cpus().length) inconclusive(`Set up took ${Math.round(ran.ms)} ms under a 1-minute load of ${load.toFixed(1)} on ${cpus().length} cores`);
    expect(ran.ms, `${AC[3]} Set up on a clean Mac must take under 30 s (load ${load.toFixed(1)} on ${cpus().length} cores)`).toBeLessThan(SETUP_LIMIT_MS);
  }, 1_200_000);

  it(`${AC[3]} (wrong program) a download of 80,000,001 bytes fails, naming its size`, () => {
    const file = join(tempDir('dh1833d-'), 'DeepBuild-9.9.9.zip');
    const fd = openSync(file, 'w');
    ftruncateSync(fd, DOWNLOAD_LIMIT_BYTES + 1);
    closeSync(fd);
    const over = downloadOver(file);
    expect(over).toContain('DeepBuild-9.9.9.zip');
    expect(over).toContain('80000001 bytes');
  });
});
