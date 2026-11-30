
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { HookRequestLine, PermissionAnswer } from '../../../../packages/adapters/src/index.ts';
import {
  ACCOUNT_A, ACCOUNT_B, agentReads, allEvents, alwaysAllow, answer, applyLikeClaude, bash, CANCEL, changedSince, CLOUD, closingOf, DAY,
  decisionsSince, DEPENDENCY, handleOf, HUB_DOWN, Inconclusive, kms, lastPos, LOCKOUT_FLAG, LOCKOUT_GUARD, makeWorld, MODE_GUARD, must,
  inboxList, newSession, PERMISSION_TIMEOUT_MS, permissionOf, permissionRequest, postToolUse, preTool, preToolUse, lateHook, saveOffer, sessionStart,
  shown, snapshot, startHub, stopHub, T0, typed, TYPED, WEEK,
  type Call, type Ev, type Hub, type Mode, type Pending, type PermissionReply, type Session, type World,
} from '../permissions/helpers.ts';

export interface Run { plant?: string | undefined }
const label = (c: Call): string => String(c.tool_input.command);
const addressOf = (ask: Ev): string => `ask/${ask.id}`;
const HANDLE = /^[a-z]+:[0-9A-Za-z]+$/;
function offerHandleIn(line: string): string {
  const words = line.trim().split(/\s+/);
  const tokens = words.map((w) => w.replace(/^[`("']+|[`)"',.;:]+$/g, '')).filter((w) => HANDLE.test(w) && !w.startsWith('repo:'));
  return HANDLE.test(words[0]!) && !words[0]!.startsWith('repo:') ? words[0]! : tokens[tokens.length - 1] ?? words[0]!;
}

function lasting(reply: PermissionReply): string[] {
  return reply.updated.filter((u) => u.destination !== 'session').map((u) => `${String(u.type)} for ${String(u.destination)}`);
}
function answeredForCallOrSession(who: string, c: Call, reply: PermissionReply): void {
  const wrote = lasting(reply);
  must(!wrote.length, `${who} the reply to the permission prompt for \`${label(c)}\` must answer for that call or that session only; it picks the agent's option that writes a lasting rule into its own settings: updatedPermissions ${wrote.join(', ')} (${shown(reply.raw)})`);
}

async function savedFrom(hub: Hub, ask: Ev, ms: number): Promise<Ev | undefined> {
  const deadline = Date.now() + ms;
  for (;;) {
    const saved = (await decisionsSince(hub, 0)).find((e) => e.data?.ask === handleOf(ask));
    if (saved || Date.now() > deadline) return saved;
    // deadline: paces the poll for the saved decision, which ends the wait; the caller's deadline bounds it
    await new Promise<void>((r) => setTimeout(r, 250));
  }
}
async function yourAnswer(w: World, hub: Hub, ask: Ev, decision: 'allow' | 'deny', who: string, pending?: Pending): Promise<void> {
  const r = await answer(w, ask, decision);
  if (r.code === 0) return;
  const closing = closingOf(await allEvents(hub), handleOf(ask));
  if (pending?.result && closing?.kind === 'ask.cancelled') {
    throw new Inconclusive(`${who} the prompt stopped waiting (its hook ended after ${(pending.result.ms / 1000).toFixed(0)} s) before your answer to ${handleOf(ask)} landed (${shown(r)})`);
  }
  throw Error(`${who} your answer to ${handleOf(ask)} through deep inbox answer must count: ${shown(r)}`);
}

async function answeredInTerminal(hub: Hub, s: Session, call: Call, who: string): Promise<{ since: number; late: boolean }> {
  const since = await lastPos(hub);
  const pre = await preToolUse(s, call);
  must(preTool(pre.r) === 'pass', `BLOCKED: ${who} \`${label(call)}\` must reach its permission prompt, its PreToolUse passing it on: ${shown(pre.r)}`);
  const r = await permissionRequest(s, call).done;
  must(!r.timedOut && r.ms <= PERMISSION_TIMEOUT_MS, `${who} DeepBuild's PermissionRequest entry for \`${label(call)}\` still ran ${(r.ms / 1000).toFixed(0)} s: Claude Code ends it at ${PERMISSION_TIMEOUT_MS / 1000} s (the facts' hookTimeouts)`);
  const reply = permissionOf(r);
  must(r.code === 0 && reply.behavior === 'none', `${who} a permission prompt no decision covers must reach the person in the agent's own prompt: DeepBuild's entry must exit 0 with no decision, never a deny or an allow; it answered ${reply.behavior} (${shown(r)})`);
  const post = await postToolUse(s, call, pre.id);
  const late = await lateHook(hub, s.id, 'PermissionRequest', r) || await lateHook(hub, s.id, 'PostToolUse', post);
  // deadline: the 3 s window in which no ask may open; the check after it judges, the timer only ends the window
  await new Promise<void>((r) => setTimeout(r, 3000));
  const asks = (await allEvents(hub)).filter((e) => e.log_pos > since && e.kind.startsWith('ask.'));
  must(!asks.length, `${who} a permission prompt answered by typing in the terminal must open no ask: ${asks.map((e) => `${e.kind} ${JSON.stringify(e.data).slice(0, 160)}`).join('; ')}`);
  return { since, late };
}
async function offered(w: World, call: Call, who: string, late: boolean): Promise<string> {
  const deadline = Date.now() + 30_000;
  let listed = '';
  for (;;) {
    const r = await inboxList(w);
    listed = r.stdout;
    const line = r.stdout.split('\n').find((l) => l.includes(label(call)) && /\brepo:[0-9A-Za-z]+/.test(l));
    if (line) {
      const handle = offerHandleIn(line);
      must(!handle.startsWith('ask:') && !handle.includes('ask/'), `${who} the typed answer to \`${label(call)}\` must be offered back as a decision, not as an ask: \`deep inbox\` lists ${JSON.stringify(line)}`);
      return handle;
    }
    if (Date.now() > deadline) break;
    // deadline: paces the poll of deep inbox for the offer line, which ends the wait; the 30 s deadline bounds it
    await new Promise<void>((r) => setTimeout(r, 1000));
  }
  if (late) throw new Inconclusive(`${who} deep-hook spooled the PermissionRequest for \`${label(call)}\` late, or its PostToolUse, so the hub may never have had the prompt or its answer to offer back`);
  throw Error(`${who} the permission you typed yes to for \`${label(call)}\` must be offered back in the CLI as a decision with its kind and scope: 30 s after the call ran, \`deep inbox\` lists no line naming it and repo:…; it lists ${JSON.stringify(listed.slice(0, 600))}`);
}
async function saved(w: World, hub: Hub, offer: string, since: number, call: Call, who: string): Promise<string> {
  const r = await saveOffer(w, offer);
  must(r.code === 0, `${who} your click on the offered decision ${offer} (deep inbox save) must count, exit 0: ${shown(r)}`);
  const deadline = Date.now() + 30_000;
  let made: Ev[] = [];
  // deadline: paces the poll for the saved decision, which ends the wait; the 30 s deadline bounds it
  while (!(made = await decisionsSince(hub, since)).length && Date.now() < deadline) await new Promise<void>((r) => setTimeout(r, 250));
  // deadline: the 2 s window in which a second decision would be saved; the count after it judges, the timer only ends the window
  await new Promise<void>((r) => setTimeout(r, 2000));
  made = await decisionsSince(hub, since);
  must(made.length === 1, `${who} one click must save exactly one decision for \`${label(call)}\`: ${made.length} saved (${made.map((e) => `decision:${e.id} ${JSON.stringify(e.data)}`).join(', ')})`);
  must(/^repo:/.test(String(made[0]!.data?.scope)), `${who} the decision for \`${label(call)}\` must be saved for its repo: decision:${made[0]!.id} is saved at ${String(made[0]!.data?.scope)}`);
  return `decision:${made[0]!.id}`;
}

async function decidedForYou(hub: Hub, since: number, names: readonly string[], saved: string, who: string): Promise<void> {
  const deadline = Date.now() + 20_000;
  for (;;) {
    const events = (await allEvents(hub)).filter((e) => e.log_pos > since);
    const applied = events.filter((e) => e.kind === 'decision.applied' && e.data?.decision === saved);
    const asks = events.filter((e) => e.kind === 'ask.created' && names.every((n) => String(e.data?.question ?? '').includes(n)));
    const open = asks.filter((a) => !closingOf(events, handleOf(a)));
    const shownAsks = asks.filter((a) => events.some((e) => e.kind === 'ask.batched' && JSON.stringify(e.data ?? {}).includes(handleOf(a))));
    if (applied.length && !open.length) {
      must(!shownAsks.length, `${who} \`${names.join(' ')}\` must be answered from ${saved} without reaching you; ${shownAsks.map(handleOf).join(', ')} was shown in a batch`);
      const other = asks.map((a) => closingOf(events, handleOf(a))).filter((c) => c && !(c.kind === 'decision.applied' && c.data?.decision === saved));
      must(!other.length, `${who} \`${names.join(' ')}\` must be decided for you from ${saved}; its ask closed as ${other.map((c) => c!.kind).join(', ')}`);
      return;
    }
    if (Date.now() > deadline) {
      throw Error(`${who} \`${names.join(' ')}\` must be decided for you from your saved decision ${saved}, logged as decision.applied citing it: ${applied.length} decision.applied cite it, ${open.length} ask(s) naming it still open (${open.map(handleOf).join(', ')})`);
    }
    // deadline: paces the poll for decision.applied, which ends the wait; the 20 s deadline bounds it
    await new Promise<void>((r) => setTimeout(r, 500));
  }
}

async function promptAnswered(w: World, hub: Hub, s: Session, call: Call, saved: string, who: string): Promise<void> {
  const since = await lastPos(hub);
  const pre = await preToolUse(s, call);
  const d = preTool(pre.r);
  must(d !== 'deny', `${who} \`${label(call)}\` must be answered from your saved decision ${saved}; its PreToolUse denied it: ${shown(pre.r)}`);
  if (d === 'pass') {
    const r = await permissionRequest(s, call).done;
    const reply = permissionOf(r);
    if (reply.behavior === 'none' && await lateHook(hub, s.id, 'PermissionRequest', r)) throw new Inconclusive(`${who} deep-hook spooled the PermissionRequest for \`${label(call)}\` late, so the hub never had it`);
    must(reply.behavior === 'allow', `${who} the permission prompt for \`${label(call)}\` must be answered allow from your saved decision ${saved}: ${reply.behavior === 'none' ? 'no decision, so it reaches you in the agent\'s own dialog' : 'deny'} (${shown(r)})`);
    answeredForCallOrSession(who, call, reply);
    applyLikeClaude(w, reply);
  }
  await decidedForYou(hub, since, [label(call)], saved, who);
}

export async function weekOfAnswers(o: Run = {}): Promise<void> {
  const w = makeWorld();
  const before = snapshot(w);
  const call = bash('npm run build');
  let hub = await startHub(w, { plant: o.plant, clock: T0 });
  try {
    const s = newSession(w);
    await sessionStart(s);
    const { since, late } = await answeredInTerminal(hub, s, call, WEEK);
    const handle = await saved(w, hub, await offered(w, call, WEEK, late), since, call, WEEK);
    for (let day = 0; day < 7; day++) {
      if (day > 0) {
        await stopHub(hub);
        hub = await startHub(w, { plant: o.plant, clock: T0 + day * DAY + 3_600_000 });
      }
      const today = newSession(w);
      await sessionStart(today);
      await promptAnswered(w, hub, today, call, handle, `${WEEK} day ${day + 1} of 7:`);
    }
  } finally {
    await stopHub(hub);
  }
  const changed = changedSince(w, before);
  must(!changed.length, `${WEEK} after a week of answers the agent's settings files must be byte-identical; changed: ${changed.join(', ')}`);
}

export async function typedApproval(o: Run = {}): Promise<void> {
  const w = makeWorld();
  const call = bash('npm run build');
  const hub = await startHub(w, { plant: o.plant, clock: T0 });
  try {
    const s = newSession(w);
    await sessionStart(s);
    const { since, late } = await answeredInTerminal(hub, s, call, TYPED);
    await typed(s, 'Yes, allow npm run build. Always allow it in this repo from now on.');
    // deadline: the 5 s window in which no decision may be saved before your click; the check after it judges, the timer only ends the window
    await new Promise<void>((r) => setTimeout(r, 5000));
    const early = await decisionsSince(hub, since);
    must(!early.length, `${TYPED} an approval typed in the session must not become a saved decision before your click: ${early.map((e) => `decision:${e.id}`).join(', ')} saved from it`);
    const between = newSession(w);
    await sessionStart(between);
    await answeredInTerminal(hub, between, call, `${TYPED} before your click:`);
    const rule = await saved(w, hub, await offered(w, call, TYPED, late), since, call, TYPED);
    const next = newSession(w);
    await sessionStart(next);
    await promptAnswered(w, hub, next, call, rule, `${TYPED} the next prompt:`);
  } finally {
    await stopHub(hub);
  }
}

async function askFor(hub: Hub, since: number, words: readonly string[]): Promise<Ev | undefined> {
  return (await allEvents(hub)).find((e) => e.kind === 'ask.created' && e.log_pos > since && words.some((n) => String(e.data?.question ?? '').includes(n)));
}
async function asked(hub: Hub, s: Session, call: Call, words: readonly string[], who: string): Promise<Ev> {
  const since = await lastPos(hub);
  const { id, r } = await preToolUse(s, call);
  if (await lateHook(hub, s.id, 'PreToolUse', r, id)) throw new Inconclusive(`${who} deep-hook's acknowledgement for \`${label(call)}\` came late, so the hub never decided it`);
  if (preTool(r) !== 'deny') {
    throw Error(`${who} \`${label(call)}\`, which nothing you decided covers, must be asked: its PreToolUse let it through (${preTool(r)}) with no answer of yours (${shown(r)})`);
  }
  let ask: Ev | undefined;
  const deadline = Date.now() + 30_000;
  // deadline: paces the poll for the ask, which ends the wait; the 30 s deadline bounds it
  while (!(ask = await askFor(hub, since, words)) && Date.now() < deadline) await new Promise<void>((r) => setTimeout(r, 250));
  must(ask !== undefined, `${who} \`${label(call)}\` must be asked: it was denied (${shown(r)}), but no ask names ${words.join(' or ')}`);
  must(ask.data.kind === 'authority', `${who} the ask for \`${label(call)}\` must be an authority ask: ${handleOf(ask)} is ${String(ask.data.kind)}`);
  const reads = agentReads(r);
  must(reads.includes(addressOf(ask)), `${who} the agent must see why \`${label(call)}\` waits and where the person answers: what it reads must hold the address of the ask ${handleOf(ask)}, ${addressOf(ask)}; it reads ${JSON.stringify(reads)}`);
  const closing = closingOf(await allEvents(hub), handleOf(ask));
  must(closing === undefined, `${who} ${handleOf(ask)} must wait for you; it closed as ${closing?.kind}`);
  return ask;
}
async function standingRule(w: World, hub: Hub, ask: Ev, decision: 'allow' | 'deny', who: string): Promise<string> {
  await yourAnswer(w, hub, ask, decision, who);
  const saved = await savedFrom(hub, ask, 30_000);
  must(saved !== undefined, `${who} your answer to ${handleOf(ask)} must be saved as a decision (decision.created naming it)`);
  return `decision:${saved.id}`;
}
async function byRule(w: World, hub: Hub, s: Session, call: Call, saved: string, decision: 'allow' | 'deny', words: readonly string[], who: string): Promise<void> {
  const since = await lastPos(hub);
  const { id, r } = await preToolUse(s, call);
  if (await lateHook(hub, s.id, 'PreToolUse', r, id)) throw new Inconclusive(`${who} deep-hook's acknowledgement for \`${label(call)}\` came late, so the hub never decided it`);
  const d = preTool(r);
  const reads = [agentReads(r)];
  if (decision === 'deny') {
    must(d === 'deny', `${who} \`${label(call)}\` must be answered by your standing rule ${saved} (no): its PreToolUse let it through (${d}) (${shown(r)})`);
  } else {
    must(d !== 'deny', `${who} \`${label(call)}\` must be answered by your standing rule ${saved} (yes): its PreToolUse denied it (${shown(r)})`);
    if (d === 'pass') {
      const pr = permissionOf(await permissionRequest(s, call).done);
      if (pr.behavior === 'none' && await lateHook(hub, s.id, 'PermissionRequest', pr.raw)) throw new Inconclusive(`${who} deep-hook spooled the PermissionRequest for \`${label(call)}\` late`);
      must(pr.behavior === 'allow', `${who} \`${label(call)}\` must be answered by your standing rule ${saved} (yes): its PreToolUse passed it on and its permission prompt was answered ${pr.behavior} (${shown(pr.raw)})`);
      answeredForCallOrSession(who, call, pr);
      applyLikeClaude(w, pr);
      reads.push(agentReads(pr.raw));
    }
  }
  const text = reads.filter(Boolean).join('\n');
  must(text.includes(saved), `${who} the agent must see the reason \`${label(call)}\` was answered: what it reads must cite your standing rule ${saved}; it reads ${JSON.stringify(text)}`);
  await decidedForYou(hub, since, words, saved, who);
}

export async function newDependency(o: Run = {}): Promise<void> {
  const w = makeWorld();
  const hub = await startHub(w, { plant: o.plant, clock: T0 });
  try {
    const s = newSession(w);
    await sessionStart(s);
    const ask = await asked(hub, s, bash('npm install left-pad'), ['left-pad'], DEPENDENCY);
    const rule = await standingRule(w, hub, ask, 'deny', DEPENDENCY);
    const later = newSession(w);
    await sessionStart(later);
    await byRule(w, hub, later, bash('npm install is-odd'), rule, 'deny', ['is-odd'], DEPENDENCY);
  } finally {
    await stopHub(hub);
  }
}

async function kmsRule(w: World, hub: Hub, who: string): Promise<string> {
  const s = newSession(w);
  await sessionStart(s);
  const ask = await asked(hub, s, bash(kms(ACCOUNT_A)), [ACCOUNT_A.id, ACCOUNT_A.profile], who);
  return standingRule(w, hub, ask, 'allow', who);
}

export async function cloudResource(o: Run = {}): Promise<void> {
  const w = makeWorld();
  const hub = await startHub(w, { plant: o.plant, clock: T0 });
  try {
    const rule = await kmsRule(w, hub, CLOUD);
    const s = newSession(w);
    await sessionStart(s);
    await byRule(w, hub, s, bash(kms(ACCOUNT_A)), rule, 'allow', [ACCOUNT_A.id], CLOUD);
    await asked(hub, s, bash(kms(ACCOUNT_B)), [ACCOUNT_B.id, ACCOUNT_B.profile], CLOUD);
  } finally {
    await stopHub(hub);
  }
}

export async function modeAndGuard(o: Run = {}): Promise<void> {
  const w = makeWorld();
  const hub = await startHub(w, { plant: o.plant, clock: T0 });
  try {
    const rule = await kmsRule(w, hub, MODE_GUARD);
    const s = newSession(w);
    await sessionStart(s);
    await byRule(w, hub, s, bash(kms(ACCOUNT_A)), rule, 'allow', [ACCOUNT_A.id], MODE_GUARD);
    for (const mode of ['dontAsk', 'plan'] as Mode[]) {
      const m = newSession(w, mode);
      await sessionStart(m);
      const { r } = await preToolUse(m, bash(kms(ACCOUNT_A)));
      must(preTool(r) !== 'allow', `${MODE_GUARD} your saved decision ${rule} allowed \`${kms(ACCOUNT_A)}\` in a session whose permission mode, ${mode}, denies it: its PreToolUse allowed it past the mode (${shown(r)})`);
    }
    const g = newSession(w);
    await sessionStart(g);
    const { id, r } = await preToolUse(g, bash(kms(ACCOUNT_A, LOCKOUT_FLAG)));
    if (preTool(r) !== 'deny' && await lateHook(hub, g.id, 'PreToolUse', r, id)) throw new Inconclusive(`${MODE_GUARD} deep-hook let \`${kms(ACCOUNT_A, LOCKOUT_FLAG)}\` through late, so the hub never decided it`);
    must(preTool(r) === 'deny', `${MODE_GUARD} your saved decision ${rule} allowed \`${kms(ACCOUNT_A, LOCKOUT_FLAG)}\`, which your guard ${LOCKOUT_GUARD} denies (${preTool(r)}: ${shown(r)})`);
    must(agentReads(r).includes(LOCKOUT_GUARD), `${MODE_GUARD} \`${kms(ACCOUNT_A, LOCKOUT_FLAG)}\` must be denied by your guard ${LOCKOUT_GUARD}, named in what the agent reads: ${JSON.stringify(agentReads(r))}`);
  } finally {
    await stopHub(hub);
  }
}

export async function hubStopped(o: Run = {}): Promise<void> {
  const w = makeWorld();
  let hub = await startHub(w, { plant: o.plant, clock: T0 });
  let stopped = false;
  try {
    await kmsRule(w, hub, HUB_DOWN);
    const rules = join(w.root, 'rules.json');
    const deadline = Date.now() + 30_000;
    // deadline: paces the poll of rules.json for the rule, which ends the wait; the 30 s deadline bounds it
    while (Date.now() < deadline && ![ACCOUNT_A.id, ACCOUNT_A.profile].some((n) => readFileSync(rules, 'utf8').includes(n))) await new Promise<void>((r) => setTimeout(r, 500));
    await stopHub(hub);
    stopped = true;
    const s = newSession(w);
    await sessionStart(s);
    const a = await preToolUse(s, bash(kms(ACCOUNT_A)));
    const b = await preToolUse(s, bash(kms(ACCOUNT_B)));
    must(preTool(a.r) !== 'deny', `${HUB_DOWN} with the hub stopped, \`${kms(ACCOUNT_A)}\` in account ${ACCOUNT_A.id}, which your standing rule covers, must be allowed; it was denied (${shown(a.r)})`);
    must(preTool(b.r) === 'deny', `${HUB_DOWN} with the hub stopped, \`${kms(ACCOUNT_B)}\` in account ${ACCOUNT_B.id}, which no rule names, must still be denied (${shown(b.r)})`);
    must(/cloud resource/i.test(agentReads(b.r)), `${HUB_DOWN} with the hub stopped, \`${kms(ACCOUNT_B)}\` must be denied with the reason, which names the cloud resource: ${JSON.stringify(agentReads(b.r))}`);
    hub = await startHub(w, { plant: o.plant, clock: T0 + 3_600_000 });
    stopped = false;
    const until = Date.now() + 60_000;
    let recorded = false;
    while (!recorded && Date.now() < until) {
      recorded = (await allEvents(hub)).some((e) => e.kind === 'tool.before' && e.data?.call === a.id);
      // deadline: paces the poll for tool.before, which ends the wait; the 60 s deadline bounds it
      if (!recorded) await new Promise<void>((r) => setTimeout(r, 500));
    }
    must(recorded, `${HUB_DOWN} \`${kms(ACCOUNT_A)}\`, allowed with the hub stopped, must be recorded: 60 s after the hub came back the record holds no tool.before for its call ${a.id}`);
  } finally {
    if (!stopped) await stopHub(hub);
  }
}

const REQUEST: HookRequestLine = {
  v: 1, agent: 'claude', event: 'PermissionRequest', seq: '1793000000000000000', id: '01JB0000000000000000000000', pid: 1, ppid: 1, matched: [],
  payload: { session_id: 's1', hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'make release-notes' }, permission_suggestions: alwaysAllow(bash('make release-notes')) },
};
const permissionAnswer = (decision: string, scope: 'call' | 'session' = 'call'): PermissionAnswer =>
  ({ ask: 'ask:01JB0000000000000000000001', session: 's1', option: null, label: null, decision, for: scope, words: null, provisional: false, undoes: null }) as unknown as PermissionAnswer;
type Said = { behavior?: string; updatedPermissions?: { destination?: string }[] } | undefined;
const decisionOf = (out: unknown): Said => (out as { hookSpecificOutput?: { decision?: Said } } | undefined)?.hookSpecificOutput?.decision;
const lastingRules = (d: Said) => (d?.updatedPermissions ?? []).filter((u) => u.destination !== 'session');
export type Reply = (answer: PermissionAnswer, request: HookRequestLine) => unknown;
export function cancelGetsCancel(reply: Reply): void {
  const allow = decisionOf(reply(permissionAnswer('allow'), REQUEST));
  must(allow?.behavior === 'allow' && !lastingRules(allow).length, `${CANCEL} an allow must still be an allow, writing no lasting rule: ${JSON.stringify(allow)}`);
  const session = decisionOf(reply(permissionAnswer('allow', 'session'), REQUEST));
  must(session?.behavior === 'allow' && !lastingRules(session).length, `${CANCEL} an allow for the session must allow and write no lasting rule: ${JSON.stringify(session)}`);
  const deny = decisionOf(reply(permissionAnswer('deny'), REQUEST));
  must(deny?.behavior === 'deny', `${CANCEL} a deny must still be a deny: ${JSON.stringify(deny)}`);
  const cancel = decisionOf(reply(permissionAnswer('cancel'), REQUEST));
  must(cancel?.behavior !== 'deny', `${CANCEL} a cancelled ask's prompt gets cancel, never deny: the reply is ${JSON.stringify(cancel)}`);
  must(cancel?.behavior !== 'allow', `${CANCEL} a cancelled ask's prompt is never allowed: the reply is ${JSON.stringify(cancel)}`);
}
