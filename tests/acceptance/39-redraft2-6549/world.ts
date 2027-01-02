import { spawn, type ChildProcess } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  allEvents, childEnv, deep, git, hookEntries, hookShown, isDeepBuild, makeHome, MINUTE, newThread, NODE, ofSession, own, parseObject, payload, REPO, shown, startHub, stopHub, waitFor,
  type Ev, type Home, type HookRun, type Hub, type Line, type Thread,
} from '../39/helpers.ts';

const ENGINE = fileURLToPath(new URL('./fixtures/engine.mjs', import.meta.url));
const PROGRAMS = ['deep-hook', 'deep-show', 'deep-evidence', 'deep-js-list'];
const load = (): string => `load ${loadavg()[0]!.toFixed(1)}`;
const callOf = (command: string): Line => ({ tool_name: 'Bash', tool_input: { command, description: 'May I push this branch?' } });

const installerStandIn = (h: Home): string => join(h.tmp, 'installer.sh');
const installerRan = (h: Home): string => join(h.tmp, 'installer-ran');
function offline(h: Home): Record<string, string> {
  return {
    DEEP_HUB_TEST_INSTALLER: installerStandIn(h),
    NODE_USE_ENV_PROXY: '1',
    HTTPS_PROXY: 'http://127.0.0.1:9',
    HTTP_PROXY: 'http://127.0.0.1:9',
    NO_PROXY: 'localhost,127.0.0.1,::1',
  };
}

function needPrograms(): void {
  const missing = PROGRAMS.filter((name) => !existsSync(join(REPO, 'target/debug', name)));
  if (missing.length) throw Error(`BLOCKED: target/debug lacks ${missing.join(', ')}`);
}

export interface SetUp { h: Home; repo: string }

export async function setUpOffline(): Promise<SetUp> {
  needPrograms();
  const h = makeHome();
  writeFileSync(installerStandIn(h), `#!/bin/sh\necho ran > '${installerRan(h)}'\nexit 1\n`, { mode: 0o755 });
  const repo = join(h.tmp, 'repo');
  mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'base');
  const hub = await startHub(h, { env: offline(h) });
  const r = await deep(h, ['setup'], offline(h));
  await stopHub(hub);
  if (existsSync(installerRan(h))) throw Error(`BLOCKED: deep setup ran an agent installer although claude and codex are on PATH: ${shown(r)}`);
  if (r.code !== 0) throw Error(`BLOCKED: deep setup must exit 0: ${shown(r)}`);
  return { h, repo };
}

export const ourCommands = (h: Home, event: string): string[] =>
  existsSync(h.hooksFile) ? hookEntries(h.hooksFile).filter((e) => e.event === event && isDeepBuild(e.hook.command)).map((e) => String(e.hook.command)) : [];

export class Engine {
  private waiting = new Map<number, (l: Line) => void>();
  private sent = 0;
  private constructor(private readonly h: Home, private readonly child: ChildProcess) {
    let buffer = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      buffer += d;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const l = parseObject(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (l && typeof l.n === 'number') this.waiting.get(l.n)?.(l);
      }
    });
  }
  static start(h: Home, cwd: string): Engine {
    const child = spawn(NODE, [ENGINE], { cwd, env: childEnv(h, offline(h)), stdio: ['pipe', 'pipe', 'inherit'] });
    own(child.pid);
    return new Engine(h, child);
  }
  hook(t: Thread, event: string, extra: Line = {}): Promise<HookRun> {
    const commands = ourCommands(this.h, event);
    if (commands.length !== 1) return Promise.reject(Error(`BLOCKED: ~/.codex/hooks.json holds ${commands.length} DeepBuild entries for ${event}, not one`));
    const n = ++this.sent;
    const timeoutMs = 150_000;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error(`the hook engine stand-in gave no answer for ${event}`)), timeoutMs + 5000); // deadline: bounds the wait for the engine's answer to one hook
      this.waiting.set(n, (l) => {
        clearTimeout(timer);
        if (l.failed) { reject(Error(String(l.failed))); return; }
        resolve({ ran: { code: l.code as number, stdout: String(l.stdout), stderr: String(l.stderr), ms: 0 }, reply: parseObject(String(l.stdout).trim()) });
      });
      this.child.stdin!.write(`${JSON.stringify({ n, command: commands[0], payload: payload(t, event, extra), cwd: t.cwd, timeoutMs })}\n`);
    });
  }
  async begin(t: Thread, prompt = 'Push the release branch.'): Promise<void> {
    await this.hook(t, 'SessionStart');
    await this.hook(t, 'UserPromptSubmit', { prompt });
  }
}

async function onRecord<T>(hub: Hub, read: (events: Ev[]) => T | undefined, otherwise: string): Promise<T> {
  try {
    return await waitFor(async () => read(await allEvents(hub)), MINUTE, 'the record');
  } catch (cause) {
    throw Error(`${otherwise}; ${load()}`, { cause });
  }
}

export interface Codex { h: Home; hub: Hub; engine: Engine; thread: Thread }

export async function afterYouDenied({ h, repo }: SetUp, command: string): Promise<Codex> {
  const engine = Engine.start(h, repo);
  const asking = newThread(h, { cwd: repo });
  await engine.begin(asking);
  const unheard = await engine.hook(asking, 'PermissionRequest', callOf(command));
  const hub = await startHub(h, { env: offline(h) });
  const ask = await onRecord(hub, (events) => ofSession(events, asking.id, 'ask.created').find((e) => e.data.subject?.target?.ref === command), `BLOCKED: the hub raised no ask for the permission request it was away for, which the entry ended with ${hookShown(unheard)}`);
  const option = (ask.data.options as Line[]).find((o) => o.decision === 'deny')?.id as string | undefined;
  if (!option) throw Error(`BLOCKED: ask:${ask.id} has no option whose decision is deny`);
  const answered = await deep(h, ['inbox', 'answer', `ask:${ask.id}`, option], offline(h));
  if (answered.code !== 0) throw Error(`BLOCKED: deep inbox answer ask:${ask.id} ${option} must exit 0: ${shown(answered)}`);
  await onRecord(hub, (events) => events.find((e) => e.kind === 'decision.created' && e.data.ask === `ask:${ask.id}` && e.data.answer === option), `BLOCKED: the answer ${option} to ask:${ask.id} saved no decision`);

  const thread = newThread(h, { cwd: repo });
  await engine.begin(thread);
  await onRecord(hub, (events) => ofSession(events, thread.id, 'user.ask')[0], 'BLOCKED: the record never held the prompt of the session to judge');
  chmodSync(join(h.root, 'spool'), 0o770);
  return { h, hub, engine, thread };
}

export async function permissionReply({ hub, engine, thread }: Codex, command: string): Promise<HookRun> {
  const run = await engine.hook(thread, 'PermissionRequest', callOf(command));
  const late = `INCONCLUSIVE: the hub was late for the permission request for ${command}, which the entry ended with ${hookShown(run)}`;
  if (run.ran.stderr.includes('deep-hook: could not spool')) throw Error(`${late}; ${load()}`);
  await onRecord(hub, (events) => ofSession(events, thread.id, 'permission.request').find((e) => e.data.command === command), late);
  return run;
}
