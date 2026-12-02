import { chmodSync, copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import {
  childEnv, CLI, cleanup, Conn, DEEP_HOOK, installedRoot, makeHome, NODE, REPO, run, setAddress, startHub, stopHub, tempDir, appTokenOf, type Hub, type Ran,
} from '../16/helpers.ts';

afterAll(cleanup, 60_000);

const AC1 = '#2958.9c0089ca';
const AC2 = '#2958.db948145';
const BUILD_MS = 3_600_000;
const CHECK_MS = 120_000;

const shown = (r: Ran): string => `exit ${r.code}${r.signal ? ` (signal ${r.signal})` : ''}\nstdout: ${JSON.stringify(r.stdout.slice(0, 2000))}\nstderr: ${JSON.stringify(r.stderr.slice(0, 2000))}`;

function once<T>(make: () => Promise<T>): () => Promise<T> {
  let made: Promise<T> | undefined;
  return () => (made ??= make());
}

async function cargoBuild(args: readonly string[], what: string): Promise<void> {
  const env = { ...process.env, PATH: `${dirname(NODE)}:${process.env.PATH ?? ''}` };
  const r = await run(join(REPO, 'scripts/lease'), args, { cwd: REPO, env, timeoutMs: BUILD_MS });
  if (r.code !== 0) throw Error(`BLOCKED: ${what} didn't build: ${shown(r)}`);
}

const builtApp = once(async (): Promise<string> => {
  if (!existsSync(CLI)) throw Error(`BLOCKED: no built CLI at ${CLI}, so no hub can start; run npm run build --workspaces`);
  await cargoBuild(['cargo', 'build', '--locked', '-q', '-p', 'deep-hook'], 'deep-hook, which the hub runs from target/debug,');
  if (!existsSync(DEEP_HOOK)) throw Error(`BLOCKED: no deep-hook at ${DEEP_HOOK} after its build`);
  await cargoBuild(['cargo', 'build', '--locked', '-q', '-p', 'deep-app', '--bin', 'deep-app'], 'deep-app');
  const bin = join(tempDir(), 'bin');
  mkdirSync(bin);
  const app = join(bin, 'deep-app');
  copyFileSync(join(REPO, 'target/debug/deep-app'), app);
  chmodSync(app, 0o755);
  return app;
});

async function appHelloAnswer(socket: string, token: string): Promise<string> {
  const conn = await Conn.open(socket);
  try {
    conn.send({ v: 1, hello: 'app', token });
    const reply = await conn.next();
    if (!reply) return 'no reply';
    if (reply.error && typeof reply.error.code === 'string') return reply.error.code as string;
    if (typeof reply.role === 'string') return `role:${reply.role}`;
    return `unexpected: ${Object.keys(reply).join(',')}`;
  } finally {
    conn.close();
  }
}

const hubCheck = (app: string, home: string): Promise<Ran> => run(app, ['--hub-check'], { env: childEnv(home), cwd: home, timeoutMs: CHECK_MS });

interface DevWorld { home: string; dev: Hub; installedAnswer: string }
const devWorld = once(async (): Promise<DevWorld> => {
  const home = makeHome();
  const installed = await startHub({ home });
  await stopHub(installed);
  if (!existsSync(join(installedRoot(home), 'control.token'))) throw Error(`BLOCKED: the installed hub left no control.token in ${installedRoot(home)} once stopped`);
  const folder = join(tempDir(), 'dev');
  mkdirSync(folder);
  const dev = await startHub({ home, root: folder });
  if (dev.socket !== join(folder, 'hub.sock')) throw Error(`BLOCKED: the hub run with --root ${folder} listens at ${dev.socket}, not in its root`);
  setAddress(home, `unix:${dev.socket}`);
  const installedAnswer = await appHelloAnswer(dev.socket, appTokenOf(installedRoot(home)));
  const ownAnswer = await appHelloAnswer(dev.socket, appTokenOf(folder));
  if (installedAnswer !== 'credential' || ownAnswer !== 'role:app') {
    throw Error(`BLOCKED: the hub run with --root doesn't refuse the installed root's token with the credential refusal and take its own as the app (installed root's token: ${installedAnswer}; its own: ${ownAnswer})`);
  }
  return { home, dev, installedAnswer };
});

interface InstalledWorld { home: string; hub: Hub }
const installedWorld = once(async (): Promise<InstalledWorld> => {
  const home = makeHome();
  const hub = await startHub({ home });
  if (existsSync(join(installedRoot(home), 'config.json'))) throw Error('BLOCKED: the installed hub wrote a config.json, and this world wants none');
  if (hub.socket !== join(installedRoot(home), 'hub.sock')) throw Error(`BLOCKED: the installed hub listens at ${hub.socket}, not ${installedRoot(home)}/hub.sock`);
  const ownAnswer = await appHelloAnswer(hub.socket, appTokenOf(installedRoot(home)));
  if (ownAnswer !== 'role:app') throw Error(`BLOCKED: the installed hub doesn't take its own token as the app: ${ownAnswer}`);
  return { home, hub };
});

it(`${AC1} with hub.address at a hub run with --root in another folder, deep-app --hub-check is answered by that hub as the app, with no refusal`, async () => {
  const app = await builtApp();
  const w = await devWorld();
  const r = await hubCheck(app, w.home);
  const why = `deep-app --hub-check with hub.address unix:${w.dev.socket} (a hub run with --root ${w.dev.root}; the installed hub stopped, its control.token left, which that hub refuses with: ${w.installedAnswer}):\n${shown(r)}`;
  expect(r.signal, why).toBeNull();
  expect(`${r.stdout}${r.stderr}`, why).not.toMatch(/refused/);
  expect(`${r.stdout}${r.stderr}`, why).not.toMatch(/\bcredential\b/);
  expect(r.stdout, why).toMatch(/^hub ok/m);
  expect(r.code, why).toBe(0);
}, BUILD_MS);

it(`${AC2} with no config, deep-app --hub-check reaches the installed hub as before`, async () => {
  const app = await builtApp();
  const w = await installedWorld();
  const r = await hubCheck(app, w.home);
  const why = `deep-app --hub-check with no config.json, the installed hub running at ${w.hub.socket}:\n${shown(r)}`;
  expect(r.signal, why).toBeNull();
  expect(`${r.stdout}${r.stderr}`, why).not.toMatch(/refused/);
  expect(r.stdout, why).toMatch(/^hub ok/m);
  expect(r.code, why).toBe(0);
}, BUILD_MS);
