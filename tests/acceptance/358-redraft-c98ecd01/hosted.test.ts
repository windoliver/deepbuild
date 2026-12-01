import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';
import { captureWindow, ocr, reads, sees, type Line } from '../1454/helpers.ts';
import { App, blocked, MIN, REPO, requireMacos, t26, useCleanup } from '../1462/helpers.ts';

useCleanup();

const VIEW = 'ext.lantern.view';
const BALLAST_MIB = 192;
const HOST = 'deep-panel-host';
const DEBUG = join(REPO, 'target', 'debug');
const words = (mib: number): string => `Lantern panel holds ${mib} MiB`;

const panelScript = (mib: number): string => [
  'import { View, div } from "@deepbuild/panel";',
  '',
  `const ballast = new Uint8Array(${mib} * 1024 * 1024).fill(7);`,
  '',
  'export default class Lantern extends View {',
  '  render() {',
  '    return div().size_full().p(8).child(`Lantern panel holds ${ballast.length >> 20} MiB`);',
  '  }',
  '}',
  '',
].join('\n');

const entryScript = [
  'export default async function (deep: any): Promise<void> {',
  `  await deep.registerView('${VIEW}', 'panel', 'sidebar', {});`,
  '}',
  '',
].join('\n');

function lanternPackage(mib: number): string {
  const dir = join(t26.tempDir(), 'lantern');
  mkdirSync(join(dir, 'panel'), { recursive: true });
  writeFileSync(join(dir, 'panel', 'main.js'), panelScript(mib));
  writeFileSync(join(dir, 'index.ts'), entryScript);
  const manifest = { id: 'test/lantern', version: '1.0.0', digest: '', requires: { preview: ['deep.registerView'] } };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}

async function cargoBuild(pkg: string): Promise<void> {
  const env: NodeJS.ProcessEnv = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  delete env.CARGO_TARGET_DIR;
  // deadline: a cold debug build of deep-app takes most of a quarter hour on the reference Mac; prebuilt as the README says, it is a no-op
  const built = await t26.run('cargo', ['build', '--locked', '-q', '-p', pkg, '--bin', pkg], { env, timeoutMs: 15 * MIN });
  if (built.code !== 0) blocked(`panel ${VIEW}: cargo build -p ${pkg} exited ${built.code}, so the app never ran: ${built.stderr.slice(-600)}`);
}

async function appBuilt(): Promise<string> {
  for (const pkg of ['deep-hook', 'deep-replica', HOST, 'deep-app']) await cargoBuild(pkg);
  return join(DEBUG, 'deep-app');
}

async function windowText(app: App, dir: string, name: string): Promise<Line[]> {
  const shown = await app.windows();
  const main = [...shown].sort((a, b) => b.frame[2]! * b.frame[3]! - a.frame[2]! * a.frame[3]!)[0];
  if (!main) return [];
  return ocr(await captureWindow(main.id, join(dir, `${name}.png`)));
}

interface Opened { shown: boolean; drew: boolean; seen: string }

async function openFromCommandK(app: App, mib: number): Promise<Opened> {
  const dir = t26.tempDir();
  let drew = false;
  let seen = '';
  // deadline: installed views reach ⌘K only once the app has read the hub, which a debug build under load takes up to two minutes for
  const deadline = Date.now() + 2 * MIN;
  for (let attempt = 0; Date.now() < deadline; attempt++) {
    await app.key('escape');
    await app.key('cmd-k');
    await app.type(VIEW);
    drew ||= reads(await windowText(app, dir, `query-${attempt}`), VIEW);
    await app.key('enter');
    // deadline: a page mounts within a few frames; eight seconds bounds the wait for its words on a loaded machine
    const pageBy = Date.now() + 8000;
    for (let look = 0; Date.now() < pageBy; look++) {
      const page = await windowText(app, dir, `page-${attempt}-${look}`);
      seen = sees(page);
      if (reads(page, words(mib))) return { shown: true, drew, seen };
    }
  }
  return { shown: false, drew, seen };
}

async function footprintMib(pid: number): Promise<number | null> {
  const top = await t26.run('/usr/bin/top', ['-l', '1', '-pid', String(pid), '-stats', 'pid,mem']);
  const row = top.stdout.split('\n').map((l) => l.trim().split(/\s+/)).find(([p]) => p === String(pid));
  const mem = row?.[1] ? /^([\d.]+)([BKMG])/.exec(row[1]) : null;
  if (!mem) return null;
  const scale: Record<string, number> = { B: 1 / 1048576, K: 1 / 1024, M: 1, G: 1024 };
  return Number(mem[1]) * scale[mem[2]!]!;
}

async function steadyFootprintMib(pid: number): Promise<number | null> {
  const samples: number[] = [];
  for (let i = 0; i < 3; i++) {
    const mib = await footprintMib(pid);
    if (mib !== null) samples.push(mib);
  }
  return samples.length ? samples.sort((a, b) => a - b)[samples.length >> 1]! : null;
}

async function hostsUnder(roots: number[]): Promise<{ pid: number; mib: number }[]> {
  const ps = await t26.run('/bin/ps', ['-axo', 'pid=,ppid=,comm=']);
  const rows = ps.stdout.split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(l)).filter((m): m is RegExpExecArray => !!m)
    .map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), command: m[3]!.trim() }));
  const under = new Set(roots);
  for (let grew = true; grew;) {
    grew = false;
    for (const r of rows) if (under.has(r.ppid) && !under.has(r.pid)) { under.add(r.pid); grew = true; }
  }
  const hosts = rows.filter((r) => under.has(r.pid) && !roots.includes(r.pid) && basename(r.command) === HOST);
  const out: { pid: number; mib: number }[] = [];
  for (const h of hosts) out.push({ pid: h.pid, mib: (await steadyFootprintMib(h.pid)) ?? 0 });
  return out;
}

interface Reading { mib: number; opened: Opened; appPid: number; hubPid: number; app: number; hosts: { pid: number; mib: number }[] }

async function readingWithPanel(bin: string, mib: number): Promise<Reading> {
  const { home } = t26.makeHome();
  const hub = await t26.startHub(home);
  try {
    const version = (JSON.parse(readFileSync(join(REPO, 'packages/cli/package.json'), 'utf8')) as { version: string }).version;
    writeFileSync(join(t26.rootOf(home), 'setup-finished.json'), JSON.stringify({ version }));
    const installed = await t26.deep(home, ['install', lanternPackage(mib)]);
    const said = `${installed.stdout}${installed.stderr}`.replaceAll(home, '~');
    if (/platform sandbox: it exited \(SIG/.test(said)) blocked(`panel ${VIEW}: this Mac can't run a sandboxed package, so deep install loads nothing: ${said.slice(-300)}`);
    expect(installed.code, `panel ${VIEW}: deep install of its package (${mib} MiB) exited ${installed.code}: ${said.slice(-800)}`).toBe(0);
    const app = await App.launch(home, bin);
    try {
      const opened = await openFromCommandK(app, mib);
      if (!opened.shown && !opened.drew) blocked(`panel ${VIEW}: the window never drew ⌘K's query, so it is covered or not drawing and says nothing about the panel; it read ${opened.seen}`);
      return { mib, opened, appPid: app.pid, hubPid: hub.pid, app: (await steadyFootprintMib(app.pid)) ?? 0, hosts: await hostsUnder([app.pid, hub.pid]) };
    } finally {
      await app.stop();
    }
  } finally {
    await t26.stopHub(hub);
  }
}

function hostedProblems(empty: Reading, full: Reading): string[] {
  const out: string[] = [];
  for (const r of [empty, full]) {
    if (!r.opened.shown) out.push(`panel ${VIEW}: its page opened from ⌘K never drew "${words(r.mib)}" in the window; the window read ${r.opened.seen}`);
  }
  const most = (r: Reading): number => Math.max(0, ...r.hosts.map((h) => h.mib));
  if (!full.hosts.length) out.push(`panel ${VIEW}: no ${HOST} process ran under the app (pid ${full.appPid}) or the hub (pid ${full.hubPid}) while its page showed`);
  else if (most(full) - most(empty) < BALLAST_MIB * 0.75) {
    out.push(`panel ${VIEW}: its script didn't run in ${HOST}: the host's footprint was ${most(full).toFixed(0)} MiB with the ${BALLAST_MIB} MiB panel against ${most(empty).toFixed(0)} MiB with the empty one, ${(most(full) - most(empty)).toFixed(0)} MiB more, under ${BALLAST_MIB * 0.75}`);
  }
  const appGrew = full.app - empty.app;
  if (appGrew >= BALLAST_MIB / 2) out.push(`panel ${VIEW}: the app's process loaded its script: the app's footprint was ${full.app.toFixed(0)} MiB with the ${BALLAST_MIB} MiB panel against ${empty.app.toFixed(0)} MiB with the empty one, ${appGrew.toFixed(0)} MiB more, at least ${BALLAST_MIB / 2}`);
  return out;
}

describe('a panel from a package outside the signed release, in the real app', () => {
  it('#358.c98ecd01 a panel deep install loads from a package outside DeepBuild\'s signed release runs in deep-panel-host: the app\'s process loads none of its scripts, and its tree reaches the window from the host', async () => {
    requireMacos();
    const bin = await appBuilt();
    const empty = await readingWithPanel(bin, 0);
    const full = await readingWithPanel(bin, BALLAST_MIB);
    expect(hostedProblems(empty, full)).toEqual([]);
  }, 19 * MIN);
});
