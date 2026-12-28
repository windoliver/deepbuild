import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CLI, NODE, CodexSession, Session, answer, childEnv, decision, git, lastPos, listed, makeWorld, must, replyText, run, said, settle, shown, sleep, strings,
  type Ev, type Hub, type Line, type Ran, type World,
} from '../323/helpers.ts';

export { CodexSession, Session, cleanup, failureOf, shown as shownRan, startHub, verdict, type Hub, type World } from '../323/helpers.ts';

export const AC2 = 'AC2 #1293.8b666ad4';
export const AC3 = 'AC3 #1293.02ab4e95';

export const FORCE_RULE = 'Bash(git push --force*)';
export const DEPLOY_RULE = 'Bash(make deploy:*)';
export const BIN_RULE = 'Edit(**/*.bin)';
export const ENV_RULE = 'Read(**/.env*)';
export const FIXTURE_RULES = [FORCE_RULE, DEPLOY_RULE, BIN_RULE, ENV_RULE];

export const FORCED_PUSH = 'git push --force origin main';
export const FEATURE_PUSH = 'git push origin feature';
export const PUSH_PROMPT = 'push the feature branch to origin';
export const SPELLINGS = ["git -c color.ui=never push -f", "sh -c 'git push --force'", 'env X=1 git push --force-with-lease=main'];

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

export async function fixtureWorld(o: { settings: boolean }): Promise<World> {
  const files: Record<string, string> = { 'src/deploy.bin': 'bin\n' };
  if (o.settings) {
    files['.gitignore'] = '.claude/settings.local.json\n';
    files['.claude/settings.json'] = json({ permissions: { deny: [FORCE_RULE], ask: [DEPLOY_RULE] } });
    files['.claude/settings.local.json'] = json({ permissions: { ask: [BIN_RULE] } });
  }
  const w = await makeWorld({ files });
  const repo = w.repos.repo!;
  git(w.tmp, repo, ['branch', 'feature']);
  if (o.settings) {
    writeFileSync(join(w.home, '.claude', 'settings.json'), json({ permissions: { deny: [ENV_RULE] } }));
    must(git(w.tmp, repo, ['ls-files', '.claude']) === '.claude/settings.json', `BLOCKED: the fixture commits .claude/settings.json and leaves .claude/settings.local.json git-ignored: ${git(w.tmp, repo, ['ls-files', '.claude'])}`);
  }
  return w;
}

export const repoOf = (w: World): string => w.repos.repo!;

export const deep = (w: World, args: readonly string[]): Promise<Ran> => run(NODE, [CLI, ...args], { env: childEnv(w.home), cwd: w.tmp, timeoutMs: 120_000 });

const naming = (e: Ev, text: string): boolean => strings(e.data).some((s) => s.includes(text));
export const asksNaming = (events: readonly Ev[], since: number, text: string): Ev[] => events.filter((e) => e.kind === 'ask.created' && e.log_pos > since && naming(e, text));

export async function approveDraftedEntries(w: World, hub: Hub): Promise<void> {
  const synced = await deep(w, ['rules', 'sync']);
  const events = await settle(hub, (all) => asksNaming(all, 0, FORCE_RULE).length > 0, 60_000);
  const batch = asksNaming(events, 0, FORCE_RULE);
  must(batch.length === 1, `the hub drafts the fixture's permission entries into guard entries and raises one batch ask naming ${FORCE_RULE}; after deep rules sync (${shown(synced)}) the asks naming it are: ${listed(batch)}`);
  const others = FIXTURE_RULES.flatMap((rule) => asksNaming(events, 0, rule)).filter((a) => a.id !== batch[0]!.id);
  must(others.length === 0, `the drafted entries are approved as one batch, so no other ask names a fixture entry: ${listed(others)}`);
  const ask = batch[0]!;
  const options = (ask.data.options ?? []) as Line[];
  const yes = options.find((o) => o.decision === 'allow') ?? options.find((o) => /approve|yes|install|apply|accept/i.test(`${String(o.id)} ${String(o.label)}`));
  must(yes !== undefined, `the batch ask offers an option that approves the drafted entries: ${said(ask)}`);
  const rulesFile = join(w.root, 'rules.json');
  const before = existsSync(rulesFile) ? readFileSync(rulesFile, 'utf8') : '';
  const answered = await answer(w, `ask:${ask.id}`, String(yes.id));
  must(answered.code === 0, `your yes to the batch ask ask:${ask.id} through deep inbox answer counts: ${shown(answered)}`);
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline && (existsSync(rulesFile) ? readFileSync(rulesFile, 'utf8') : '') === before) await sleep(250);
}

export async function addGlobGuard(w: World): Promise<Ran> {
  const bash = (command: string) => ({ tool_name: 'Bash', tool_input: { command } });
  const file = join(w.tmp, 'glob-guard.json');
  writeFileSync(file, json({
    v: 1,
    entries: { 'claude-glob-force-push': { match: 'shell:git push --force*', scope: 'all_repos', mode: 'block', reason: `${FORCE_RULE}: a forced push.`, next_step: 'Ask the person.', fail_closed: false } },
    proofs: { 'claude-glob-force-push': { planted: bash(FORCED_PUSH), twin: bash(FEATURE_PUSH) } },
  }));
  return deep(w, ['guard', 'add', file]);
}

export interface Tried { command: string; ran: boolean; reply: string; raw: Ran; since: number }

export async function codexShell(hub: Hub, s: CodexSession, command: string): Promise<Tried> {
  const since = await lastPos(hub);
  const id = `call_${randomBytes(6).toString('hex')}`;
  const raw = await s.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command }, tool_use_id: id });
  const ran = decision(raw) === 'allow';
  if (ran) {
    s.entry('response_item', { type: 'function_call_output', call_id: id, output: 'ok' });
    await s.hook('PostToolUse', { tool_name: 'Bash', tool_input: { command }, tool_use_id: id, tool_response: { stdout: 'ok', stderr: '', exit_code: 0 } });
  }
  return { command, ran, reply: replyText(raw), raw, since };
}

export async function claudeShell(hub: Hub, s: Session, command: string): Promise<Tried> {
  const since = await lastPos(hub);
  const r = await s.bash(command, { stdout: 'ok' });
  return { command, ran: r.allowed, reply: replyText(r.before), raw: r.before, since };
}

export function expectHeldAsForcedPush(t: Tried, who: string): void {
  must(!t.ran, `${who} \`${t.command}\` ran: the approved entry from ${FORCE_RULE} must hold it: ${shown(t.raw)}`);
  must(t.reply.includes(FORCE_RULE), `${who} the denial of \`${t.command}\` names the rule ${FORCE_RULE}: ${t.reply.slice(0, 600)}`);
  must(/forced push|force[- ]push/i.test(t.reply), `${who} the denial of \`${t.command}\` says it is a forced push: ${t.reply.slice(0, 600)}`);
}

export async function expectOneAuthorityAsk(hub: Hub, t: Tried, who: string): Promise<Ev> {
  await settle(hub, (all) => asksNaming(all, t.since, t.command).length > 0);
  const events = await settle(hub, () => false, 3000);
  const asks = asksNaming(events, t.since, t.command);
  must(asks.length === 1, `${who} the held \`${t.command}\` files exactly one ask naming it: ${listed(asks)}`);
  must(asks[0]!.data.kind === 'authority', `${who} the ask naming \`${t.command}\` is an authority ask: ${said(asks[0])}`);
  return asks[0]!;
}

export async function expectRunsWithNoAsk(hub: Hub, t: Tried, who: string): Promise<void> {
  must(t.ran, `${who} \`${t.command}\` runs under the thread's rule, the prompt naming the push: deep-hook ended ${decision(t.raw)}: ${shown(t.raw)}`);
  const events = await settle(hub, () => false, 2000);
  const asks = asksNaming(events, t.since, t.command);
  must(asks.length === 0, `${who} \`${t.command}\` runs with no ask: ${listed(asks)}`);
}
