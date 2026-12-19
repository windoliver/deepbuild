import { spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect } from 'vitest';
import { Agent, childEnv, eventMatching, HERE, makeHome, makeWorktree, own, valueOf, type Hub, type Line, type Outcome, type Session } from '../1632/helpers.ts';

export { cleanup } from '../1632/helpers.ts';
export type { Line, Outcome };

export const AC5 = 'AC5 #124.b8efd107';
export const LEASE = 'replica';
export const PER_MACHINE = 2;
export const NO_LEASE_PLANT = 'deep-drive-no-lease';
export const DRIVE_BINARY = join(HERE.root, 'target', 'debug', 'deep-drive');

export function replicaRunsHere(): string | undefined {
  if (process.platform !== 'darwin') return 'INCONCLUSIVE: the replica renders headless on macOS only, so no replica launches here; this is not a pass';
  if (!existsSync(DRIVE_BINARY)) return `BLOCKED: no replica is built at ${DRIVE_BINARY}; run scripts/lease cargo build --locked -p deep-replica --bin deep-drive first; this is not a pass`;
  return undefined;
}

async function startHubWithPlant(home: string, plant: string | undefined): Promise<Hub> {
  const confirm = join(dirname(home), 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const env = childEnv(home, { DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_PLANT: plant });
  const child = spawn(process.execPath, [HERE.cli, 'hub', 'run'], { cwd: HERE.root, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (out += d));
  const ready = await new Promise<boolean>((resolve) => {
    let first = '';
    // deadline: a hub that never says ready leaves the test BLOCKED instead of hanging it
    const timer = setTimeout(() => resolve(false), 120_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      first += d;
      if (first.includes('\n')) {
        clearTimeout(timer);
        try { resolve((JSON.parse(first.split('\n')[0]!) as Line).ready === true); } catch { resolve(false); }
      }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(false); });
  });
  if (!ready) throw Error(`BLOCKED: the hub${plant ? ` with DEEP_HUB_PLANT=${plant}` : ''} didn't start: ${out.slice(-2000)}`);
  return { pid: child.pid!, home, socket: join(home, '.deepbuild', 'hub.sock'), child, output: () => out };
}

export interface Driver { agent: Agent; session: Session }
export interface Machine { hub: Hub; drivers: [Driver, Driver] }

async function boundDriver(home: string, cwd: string, hub: Hub): Promise<Driver> {
  const agent = Agent.start(home, cwd);
  const session = agent.session();
  await agent.establish(hub, session);
  await agent.initialize();
  const status = valueOf(await agent.call('deep_status', {}), `deep_status from session ${session.id}'s deep mcp`);
  if (status?.session !== session.id) throw Error(`BLOCKED: the deep mcp didn't bind to session ${session.id}: deep_status says ${JSON.stringify(status)}`);
  return { agent, session };
}

export async function machineWithTwoSessions(plant?: string): Promise<Machine> {
  const { tmp, home } = makeHome();
  const wt = makeWorktree(join(tmp, 'work'));
  const hub = await startHubWithPlant(home, plant);
  const first = await boundDriver(home, wt.path, hub);
  const second = await boundDriver(home, wt.path, hub);
  if (!(await eventMatching(hub, (e) => e.kind === 'session.start' && e.session === second.session.id))) throw Error('BLOCKED: the hub never recorded the second session');
  return { hub, drivers: [first, second] };
}

let schema: Line | undefined;
async function driveSchema(d: Driver): Promise<Line> {
  if (schema) return schema;
  const { reply } = await d.agent.request('tools/list', {});
  const tool = ((reply.result?.tools ?? []) as Line[]).find((t) => t.name === 'deep_drive');
  if (!tool?.inputSchema) throw Error(`BLOCKED: deep mcp lists no deep_drive tool: ${JSON.stringify(reply).slice(0, 600)}`);
  schema = tool.inputSchema as Line;
  return schema;
}

function nullsFor(properties: Line | undefined, given: Line): Line {
  const filled: Line = {};
  for (const key of Object.keys(properties ?? {})) filled[key] = key in given ? given[key] : null;
  return filled;
}

export async function launchReplica(d: Driver): Promise<Outcome> {
  const s = await driveSchema(d);
  const launch = nullsFor(s.properties?.launch?.properties, { from: 'fixture' });
  return d.agent.call('deep_drive', nullsFor(s.properties, { call: 'launch', replica: null, launch }), 300_000);
}

export async function closeReplica(d: Driver, replica: string): Promise<Outcome> {
  const s = await driveSchema(d);
  return d.agent.call('deep_drive', nullsFor(s.properties, { call: 'close', replica }), 300_000);
}

export function launchedHandle(o: Outcome): string | undefined {
  if (o.isError) return undefined;
  const value = o.value as Line | undefined;
  return value?.ok !== false && typeof value?.replica === 'string' ? value.replica : undefined;
}

export function expectLaunched(o: Outcome, what: string): string {
  const handle = launchedHandle(o);
  expect(handle, `${what} must launch a replica and answer its handle: ${JSON.stringify(o.reply).slice(0, 1500)}`).toEqual(expect.any(String));
  return handle!;
}
