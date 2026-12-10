import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import { waitFor, within } from '../65/helpers.ts';
import { channelPackage, removeChannelPackages } from '../65-redraft-1582b/channels.ts';
import {
  childEnv, CLI, deep, NODE, openWorld as openWorld1945, own, parse, Provider, redact, REPO, shown, type Hub, type Line, type Vm, type World, type WorldOptions,
} from '../1945/helpers.ts';

export * from '../1945/helpers.ts';

function signal(pid: number, name: NodeJS.Signals): void {
  try {
    process.kill(pid, name);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
  }
}

function processTable(): { pid: number; ppid: number; start: string }[] {
  return execFileSync('ps', ['-axo', 'pid=,ppid=,lstart='], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).split('\n')
    .map((l) => /^\s*(\d+)\s+(\d+)\s+(.*?)\s*$/.exec(l)).filter((m): m is RegExpExecArray => !!m).map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), start: m[3]! }));
}

function descendantsOf(root: number): Map<number, string> {
  const rows = processTable();
  const found = new Map<number, string>();
  for (let queue = [root]; queue.length;) {
    const parent = queue.shift()!;
    for (const r of rows) if (r.ppid === parent && !found.has(r.pid)) { found.set(r.pid, r.start); queue.push(r.pid); }
  }
  return found;
}

async function stopHubAndChildren(hub: Hub): Promise<void> {
  if (hub.child.exitCode !== null || hub.child.signalCode !== null) return;
  const state = { gone: false };
  const exited = once(hub.child, 'exit').then(() => { state.gone = true; });
  const tree = descendantsOf(hub.pid);
  signal(hub.pid, 'SIGTERM');
  await within(20_000, () => {
    for (const [pid, start] of descendantsOf(hub.pid)) tree.set(pid, start);
    return state.gone;
  });
  if (!state.gone) signal(hub.pid, 'SIGKILL');
  await exited;
  const now = new Map(processTable().map((r) => [r.pid, r.start] as const));
  for (const [pid, start] of tree) if (now.get(pid) === start) signal(pid, 'SIGKILL');
}

async function startHubInto(hub: Hub, home: string, env: Record<string, string | undefined>): Promise<void> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  const output: string[] = [];
  let out = '';
  let size = 0;
  const keep = (d: string) => { if (size < 32_000_000) { output.push(d); size += d.length; } };
  child.stderr!.setEncoding('utf8').on('data', keep);
  Object.assign(hub, { pid: child.pid!, child, output });
  const ready = await new Promise<Line | undefined>((resolve) => {
    // deadline: a hub that never prints its ready line is BLOCKED after three minutes, as the original's start is
    const timer = setTimeout(() => resolve(undefined), 180_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      keep(d);
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  hub.socket = typeof ready?.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock');
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub didn't start again with channels.json (deep hub run${env.DEEP_HUB_PLANT ? ` with DEEP_HUB_PLANT=${env.DEEP_HUB_PLANT}` : ''}): ${redact(output.join('').slice(-2000))}`);
}

export async function openWorld(vm: Vm, o: WorldOptions): Promise<World> {
  const { channel, ...rest } = o;
  const w = await openWorld1945(vm, rest);
  if (!channel) return w;
  const provider = await Provider.start();
  const routes = [{ kinds: ['authority', 'unblock', 'choice', 'taste', 'exception', 'definition'], to: ['chat'] }];
  await stopHubAndChildren(w.hub);
  writeFileSync(join(w.home, '.deepbuild', 'channels.json'), `${JSON.stringify({ channels: { chat: { api: provider.api, token: `bot-${w.id}` } }, routes, quiet: null }, null, 2)}\n`, { mode: 0o600 });
  await startHubInto(w.hub, w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, ...(o.plant ? { DEEP_HUB_PLANT: o.plant } : {}), ...(o.noToolWait ? { MCP_TOOL_TIMEOUT: '30000' } : {}) });
  w.provider = provider;
  const r = await deep(w, ['install', channelPackage('chat')], 600_000);
  if (r.code !== 0) throw Error(`BLOCKED: deep install of the chat channel exited ${r.code}: ${redact(shown(r))}`);
  await waitFor(() => provider.got.length > 0, 300_000, 'the chat channel\'s first call to its provider')
    .catch(() => { throw Error('BLOCKED: the chat channel, installed, never called its provider'); });
  return w;
}

afterAll(removeChannelPackages, 120_000);
