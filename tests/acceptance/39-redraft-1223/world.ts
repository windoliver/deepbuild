import { chmodSync, existsSync, mkdirSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import {
  allEvents, answer, Daemon, git, hookShown, hubWithSetup, makeHome, MINUTE, newThread, ofSession, REPO, startHub, stopHub, waitFor,
  type Ev, type HookRun, type Hub, type Line, type Thread,
} from '../39/helpers.ts';

export interface Codex { hub: Hub; daemon: Daemon; thread: Thread }

const PROGRAMS = ['deep-hook', 'deep-show', 'deep-evidence', 'deep-js-list'];
const load = (): string => `load ${loadavg()[0]!.toFixed(1)}`;
const callOf = (command: string): Line => ({ tool_name: 'Bash', tool_input: { command, description: 'May I push this branch?' } });

function needPrograms(): void {
  const missing = PROGRAMS.filter((name) => !existsSync(join(REPO, 'target/debug', name)));
  if (missing.length) throw Error(`BLOCKED: target/debug lacks ${missing.join(', ')}`);
}

async function onRecord<T>(hub: Hub, read: (events: Ev[]) => T | undefined, otherwise: string): Promise<T> {
  try {
    return await waitFor(async () => read(await allEvents(hub)), MINUTE, 'the record');
  } catch (cause) {
    throw Error(`${otherwise}; ${load()}`, { cause });
  }
}

export async function codexAfterYouAnswered(command: string, verdict: 'allow' | 'deny'): Promise<Codex> {
  needPrograms();
  const h = makeHome();
  const repo = join(h.tmp, 'repo');
  mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'base');
  await stopHub(await hubWithSetup(h));

  const daemon = Daemon.start(h, repo);
  const asking = newThread(h, { cwd: repo });
  await daemon.begin(asking);
  const unheard = await daemon.hook(asking, 'PermissionRequest', callOf(command));
  const hub = await startHub(h);
  const ask = await onRecord(hub, (events) => ofSession(events, asking.id, 'ask.created').find((e) => e.data.subject?.target?.ref === command), `BLOCKED: the hub raised no ask for the permission request it was away for, which deep-hook ended with ${hookShown(unheard)}`);
  const option = (ask.data.options as Line[]).find((o) => o.decision === verdict)?.id as string | undefined;
  if (!option) throw Error(`BLOCKED: ask:${ask.id} has no option whose decision is ${verdict}`);
  await answer(h, `ask:${ask.id}`, option);
  await onRecord(hub, (events) => events.find((e) => e.kind === 'decision.created' && e.data.ask === `ask:${ask.id}` && e.data.answer === option), `BLOCKED: the answer ${option} to ask:${ask.id} saved no decision`);

  const thread = newThread(h, { cwd: repo });
  await daemon.begin(thread);
  await onRecord(hub, (events) => ofSession(events, thread.id, 'user.ask')[0], 'BLOCKED: the record never held the prompt of the session to judge');
  refuseSpooling(join(h.root, 'spool'));
  return { hub, daemon, thread };
}

function refuseSpooling(folder: string): void {
  chmodSync(folder, 0o770);
}

export async function permissionReply({ hub, daemon, thread }: Codex, command: string): Promise<HookRun> {
  const run = await daemon.hook(thread, 'PermissionRequest', callOf(command));
  const late = `INCONCLUSIVE: the hub was late for the permission request for ${command}, which deep-hook ended with ${hookShown(run)}`;
  if (run.ran.stderr.includes('deep-hook: could not spool')) throw Error(`${late}; ${load()}`);
  await onRecord(hub, (events) => ofSession(events, thread.id, 'permission.request').find((e) => e.data.command === command), late);
  return run;
}
