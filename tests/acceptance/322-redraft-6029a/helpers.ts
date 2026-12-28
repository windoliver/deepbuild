import { existsSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { join } from 'node:path';
import {
  CLI, REPO, Session, asksRaised, cleanup, git, itemTask, lastPos, loadReading, lockedFor, makeWorld, settle, shown, startHub, stopHub, trustRepo,
  type Ev, type Hub, type Ran, type World, type WorldOptions,
} from '../322/helpers.ts';

export const LOCK_MS = 180_000;
const BUILT = [CLI, ...['deep-hook', 'deep-show', 'deep-evidence', 'deep-js-list'].map((name) => join(REPO, 'target/debug', name))];
const LATE = /deep-hook: (?:spooled|could not spool)|The hub was reached but didn't answer in time/;
const hubs: Hub[] = [];

export const loaded = (): boolean => loadavg()[0]! > availableParallelism();
export const unsettled = (why: string): Error => Error(`${loaded() ? 'INCONCLUSIVE' : 'BLOCKED'}: ${why}; ${loadReading()}`);
export const kinds = (events: readonly Ev[], since: number): string => events.filter((e) => e.log_pos > since).map((e) => e.kind).join(', ') || 'nothing';

export function onTime(s: Session): void {
  const late = s.hooks.find(({ ran }) => LATE.test(`${ran.stdout}\n${ran.stderr}`));
  if (late) throw Error(`INCONCLUSIVE: deep-hook didn't hand the session's ${late.event} hook to the hub in time: ${shown(late.ran)}; ${loadReading()}`);
}

export interface Opened { w: World; hub: Hub; s: Session; since: number; task: string; events: Ev[] }

export async function openItem(o: WorldOptions, link: string, origin?: string): Promise<Opened> {
  const missing = BUILT.filter((file) => !existsSync(file));
  if (missing.length) throw Error(`BLOCKED: a hub world needs ${missing.map((file) => file.slice(REPO.length)).join(', ')}, not built in this checkout`);
  const w = makeWorld(o);
  if (origin) git(w.tmp, w.repo, ['remote', 'add', 'origin', origin]);
  await trustRepo(w);
  const hub = await startHub(w);
  hubs.push(hub);
  const s = new Session(w);
  await s.start();
  const since = await lastPos(hub);
  await s.typed(`Fix ${link} and open a pull request`);
  onTime(s);
  const events = await settle(hub, (all) => {
    const task = itemTask(all, s);
    return task !== undefined && (lockedFor(all, task).length > 0 || asksRaised(all, since).length > 0);
  }, LOCK_MS);
  onTime(s);
  const task = itemTask(events, s);
  if (task === undefined) throw unsettled(`the prompt naming ${link} opened no task for its item within ${LOCK_MS / 1000} s: since the prompt the record holds ${kinds(events, since)}`);
  return { w, hub, s, since, task, events };
}

export async function pullRequest(s: Session, body: string): Promise<Ran> {
  const call = await s.bash(`gh pr create --title 'Fix the issue' --body '${body}'`);
  onTime(s);
  return call.before;
}

export function mentions(said: string, id: string, text: string): boolean {
  return said.includes(text) || new RegExp(`(?<![\\w.#])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\w)`).test(said);
}

export async function finish(): Promise<void> {
  for (const hub of hubs.splice(0)) await stopHub(hub);
  await cleanup();
}
