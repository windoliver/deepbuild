import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { withDeclared } from '../declared.ts';
import {
  CLI, COVERED, DEEP_HOOK, NODE, allEvents, childEnv, digest, hook, newThread, payload, permissionSubject, reply, run, runCommand, shown, spooled, startHub, stopHub, waitFor,
  type Hub, type Line, type Ran, type World,
} from '../39-redraft/helpers.ts';

export function giveSetupAnAgentAndNoInstaller(w: World): NodeJS.ProcessEnv {
  writeFileSync(join(w.bin, 'codex'), `#!/bin/sh\n[ "$1" = --version ] && echo "codex-cli ${COVERED}"\nexit 0\n`, { mode: 0o755 });
  const installer = join(w.tmp, 'refusing-installer.sh');
  writeFileSync(installer, '#!/bin/sh\necho "the stand-in installer ran: setup took an agent on PATH for none" >&2\nexit 70\n', { mode: 0o755 });
  return childEnv(w, { DEEP_HUB_TEST_INSTALLER: installer });
}

export async function sessionOfRepo(w: World): Promise<{ session: string; project: string }> {
  const first = await startHub(w);
  let id = '';
  await waitFor(async () => {
    const t = newThread(w, w.repo, 'cli');
    const r = await hook(w, payload(t, 'SessionStart', { source: 'startup' }));
    if (r.code !== 0) throw Error(`BLOCKED: SessionStart through deep-hook: ${shown(r)}`);
    id = t.id;
    return waitFor(async () => (await allEvents(w, first)).some((e) => e.kind === 'session.start' && e.session === id), 10_000, 'the start').catch(() => false);
  }, 90_000, "a session's start in the record");
  await stopHub(first);
  const record = await openRecord({ path: join(w.root, 'ledger.db'), now: Date.now });
  try {
    const [row] = (await record.raw(`SELECT project_id AS project FROM events WHERE kind = 'session.start' AND session_id = '${id}'`)) as { project: string | null }[];
    if (!row?.project) throw Error(`BLOCKED: the session's start names no project for ${w.repo}`);
    return { session: id, project: row.project };
  } finally {
    await record.close();
  }
}

export async function raisePermissionAsk(w: World, session: string, project: string, command: string): Promise<string> {
  const record = await openRecord({ path: join(w.root, 'ledger.db'), now: Date.now });
  try {
    const asks = withDeclared(await openAsks({ record, now: Date.now, deliver: () => undefined, home: w.root }));
    const as = { writer: 'core', actor: 'you', scope: 'you', session, agent: 'codex', project };
    return await asks.raise(as as never, 'permission.request', {
      kind: 'authority', question: `Allow the agent to run \`${command}\`?`,
      options: [{ id: 'approve', label: 'Allow it', decision: 'allow' }, { id: 'decline', label: 'Deny it', decision: 'deny' }],
      recommended: null, default: 'decline', fallback: 'you', provisional: false, owner: 'you', subject: permissionSubject(command),
      pinned_to: { kind: 'evidence', ref: digest(command) },
    }, { steps: [{ does: `Allow it: ${command}`, changes: [command], undo: null, public: false, cost: 0 }], diff: digest(command) });
  } finally {
    await record.close();
  }
}

export async function answerInYourTerminal(w: World, ask: string, option: string): Promise<void> {
  const r = await run(NODE, [CLI, 'inbox', 'answer', ask, option], { env: childEnv(w), cwd: w.tmp });
  if (r.code !== 0 || !/saved as a decision for repo:/.test(r.stdout)) throw Error(`BLOCKED: your answer ${option} to ${ask} wasn't saved for the repo: ${shown(r)}`);
}

export async function waitForTheSavedDecision(w: World, hub: Hub): Promise<void> {
  await waitFor(async () => (await allEvents(w, hub)).some((e) => e.kind === 'decision.created'), 30_000, 'your saved decision in the record');
}

async function waitForTheSessionStart(w: World, hub: Hub, session: string): Promise<void> {
  await waitFor(async () => (await allEvents(w, hub)).some((e) => e.kind === 'session.start' && e.session === session), 30_000, `${session}'s start in the record`);
}

export async function claudeCodeGetsTheSavedDeny(w: World, hub: Hub, command: string): Promise<void> {
  for (let tries = 0; ; tries++) {
    const id = crypto.randomUUID();
    const base = { session_id: id, transcript_path: join(w.tmp, `${id}.jsonl`), cwd: w.repo, permission_mode: 'default' };
    await runCommand(w, `'${DEEP_HOOK}' claude-code SessionStart`, { ...base, hook_event_name: 'SessionStart', source: 'startup', model: 'claude-haiku-5-5' });
    await waitForTheSessionStart(w, hub, id);
    const r = await runCommand(w, `'${DEEP_HOOK}' claude-code PermissionRequest`, { ...base, hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command } });
    if (spooled(w, r, id, 'PermissionRequest') && tries < 5) continue;
    if (reply(r)?.hookSpecificOutput?.decision?.behavior === 'deny') return;
    throw Error(`BLOCKED: the saved deny doesn't reach Claude Code's prompt for \`${command}\`, so this world saved nothing: ${shown(r)}; hub ${hub.stderr().slice(-500)}`);
  }
}

export function codexPermissionEntries(hooks: Line): string[] {
  return ((hooks.hooks?.PermissionRequest ?? []) as Line[]).flatMap((g) => (g.hooks ?? []) as Line[]).map((h) => String(h.command)).filter((c) => c.includes('deep-hook'));
}

export async function codexAsksThroughEntry(w: World, hub: Hub, entry: string, command: string): Promise<{ r: Ran; late: boolean }> {
  const t = newThread(w, w.repo, 'cli');
  for (const body of [payload(t, 'SessionStart', { source: 'startup' }), payload(t, 'UserPromptSubmit', { prompt: 'Fetch the installer.' })]) {
    const r = await hook(w, body);
    if (r.code !== 0) throw Error(`BLOCKED: ${String(body.hook_event_name)} through deep-hook: ${shown(r)}`);
  }
  await waitForTheSessionStart(w, hub, t.id);
  const offered = [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: command }], behavior: 'allow', destination: 'localSettings' }];
  const r = await runCommand(w, entry, payload(t, 'PermissionRequest', { tool_name: 'Bash', tool_input: { command, description: 'May I?' }, permission_suggestions: offered }));
  return { r, late: spooled(w, r, t.id, 'PermissionRequest') };
}
