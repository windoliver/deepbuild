import '../55/env.ts';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setup, startHub, stopHub, type Hub } from '../27/helpers.ts';
import {
  ASK_SETTINGS, Host, about, create, editConfig, events, fakeAgent, kinds, makeHome, needPlugin, permissionAsked, permissionOf, said, specRepo, waitFor, within,
  type Ev, type Fake, type Line, type Permission,
} from '../55/helpers.ts';

export const AC = {
  killByName: '#1849.3f9428b8',
  asBefore: '#1849.809e7b59',
  shellTool: '#1849.d5e7c642',
  spooled: '#1849.0e6610ad',
} as const;

export interface World { home: string; repo: { dir: string; base: string }; hub: Hub; host: Host; f: Fake; servers: Record<string, Line> }

export async function copilotThroughPaseo(o: { plant?: string } = {}): Promise<World> {
  needPlugin();
  const { home } = makeHome();
  editConfig(home, (c) => { c.asks = ASK_SETTINGS; });
  const repo = specRepo(home);
  const hub = await startHub(home);
  await setup(home);
  const binary = hookBinary(home);
  if (!binary || !existsSync(binary)) throw Error(`BLOCKED: deep setup wrote no hook.binary that exists into ${join(home, '.deepbuild', 'config.json')} (got ${binary ?? 'nothing'})`);
  const host = await Host.start(home, o);
  const f = fakeAgent('copilot', repo.dir);
  const servers = await create(host, f);
  return { home, repo, hub, host, f, servers };
}

export function hookBinary(home: string): string | undefined {
  const file = join(home, '.deepbuild', 'config.json');
  if (!existsSync(file)) return undefined;
  const binary = (JSON.parse(readFileSync(file, 'utf8')) as Line).hook?.binary;
  return typeof binary === 'string' ? binary : undefined;
}

export async function stopTheHub(w: World): Promise<void> {
  await stopHub(w.hub);
  if (existsSync(w.hub.socket)) await waitFor(() => !existsSync(w.hub.socket), 10_000, `the stopped hub's socket ${w.hub.socket} to go`).catch(() => undefined);
}

export async function restartTheHub(w: World): Promise<void> {
  w.hub = await startHub(w.home);
}

export function guardWords(home: string, name: string): { reason: string; next_step: string } {
  const file = join(home, '.deepbuild', 'rules.json');
  if (!existsSync(file)) throw Error(`BLOCKED: no ${file}: the hub installed no rules for deep-hook to read`);
  const rules = JSON.parse(readFileSync(file, 'utf8')) as Line;
  const entry = (rules.entries ?? rules.guards ?? rules)[name] as Line | undefined;
  if (typeof entry?.reason !== 'string' || typeof entry?.next_step !== 'string') throw Error(`BLOCKED: ${file} holds no entry ${name} with a reason and a next_step: ${JSON.stringify(entry ?? null).slice(0, 400)}`);
  return { reason: entry.reason, next_step: entry.next_step };
}

export const shellRequest = (f: Fake, tool: string, command: string): Permission =>
  permissionOf(f, { kind: 'tool', name: tool, title: `Run ${command}`, input: { command }, detail: { type: 'shell', command } });

export async function asks(w: World, p: Permission): Promise<void> {
  const fired = await permissionAsked(w.host, w.f, p);
  const settled = await w.host.settled(fired);
  if (settled.errors?.length) throw Error(`agent.permission.before failed in the plugin: ${JSON.stringify(settled.errors)}`);
}

export const answersTo = (w: World, p: Permission): Line[] => w.host.callsOf(w.f, 'respondToPermission').filter((c) => c.args?.requestId === p.id);
export const denialOf = (w: World, p: Permission): Line | undefined => answersTo(w, p).find((c) => c.args?.response?.behavior === 'deny');
export const allowOf = (w: World, p: Permission): Line | undefined => answersTo(w, p).find((c) => c.args?.response?.behavior === 'allow');
export const denialWaited = (w: World, p: Permission, ms: number): Promise<Line | undefined> => within(ms, () => denialOf(w, p));

export const requestNamed = (w: World, p: Permission): string =>
  `paseo's permission request ${p.id} (tool ${p.name}, command ${JSON.stringify(p.input?.command)}) of Copilot session ${w.f.session} (paseo agent ${w.f.agent.id})`;

export async function told(w: World, p: Permission): Promise<string> {
  const evs = (await events(w.home).catch(() => [] as Ev[])).filter((e) => about(e, w.f.session));
  return `the plugin answered it ${JSON.stringify(answersTo(w, p))}; the session's record: ${kinds(evs) || 'nothing'}; its asks: ${evs.filter((e) => e.kind === 'ask.created').map(said).join('; ') || 'none'}; plugin errors ${JSON.stringify(w.host.errors()).slice(0, 600)}; plugin stderr ${JSON.stringify(w.host.stderr().slice(-600))}`;
}

export const spoolFile = (home: string): string => join(home, '.deepbuild', 'spool', 'spool.jsonl');
export function spooled(home: string): Line[] {
  const file = spoolFile(home);
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l) as Line]; } catch { return [{ unparsed: l }]; } });
}
export const spooledFor = (home: string, session: string): Line[] => spooled(home).filter((l) => l.payload?.session_id === session);
