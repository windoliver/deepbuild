import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  CLI, NODE, CodexSession, type Ev, type Hub, type Line, type Ran, type World, answered, asksIn, childEnv, decision, git, lastPos, listed, makeWorld, must,
  replyText, run, settle, shown, tag,
} from '../84/reach/helpers.ts';

export { CodexSession, cleanup, failureOf, startHub, verdict } from '../84/reach/helpers.ts';
export type { Hub, World } from '../84/reach/helpers.ts';

export const AC2 = 'AC2 #1293.8b666ad4';
export const AC3 = 'AC3 #1293.02ab4e95';

export const FORCE_RULE = 'Bash(git push --force*)';
export const FORCED = 'git push --force origin main';
export const FEATURE = 'git push origin feature';
export const MISSED_SPELLINGS = ["git -c color.ui=never push -f", "sh -c 'git push --force'", 'env X=1 git push --force-with-lease=main'] as const;
export const PUSH_THE_FEATURE = 'Push the feature branch to origin.';

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;
function writeIn(root: string, path: string, value: unknown): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), typeof value === 'string' ? value : json(value));
}

export function permissionWorld(): World {
  const w = makeWorld();
  writeIn(w.repo, '.claude/settings.json', { permissions: { deny: [FORCE_RULE], ask: ['Bash(make deploy:*)'] } });
  writeIn(w.repo, '.gitignore', '.claude/settings.local.json\n');
  git(w.tmp, w.repo, ['add', '.claude/settings.json', '.gitignore']);
  git(w.tmp, w.repo, ['commit', '-q', '-m', 'permission rules']);
  writeIn(w.repo, '.claude/settings.local.json', { permissions: { ask: ['Edit(**/*.bin)'] } });
  writeIn(w.home, '.claude/settings.json', { permissions: { deny: ['Read(**/.env*)'] } });
  return w;
}

export async function sessionAskedToPushTheFeature(w: World): Promise<CodexSession> {
  const s = new CodexSession(w);
  await s.start();
  await s.prompt(PUSH_THE_FEATURE);
  return s;
}

export const deep = (w: World, args: readonly string[]): Promise<Ran> => run(NODE, [CLI, ...args], { env: childEnv(w.home), cwd: w.tmp, timeoutMs: 120_000 });

const namesForceRule = (ask: Ev): boolean => JSON.stringify(ask.data).includes(FORCE_RULE);
const yesOf = (ask: Ev): Line | undefined => {
  const options = (ask.data.options ?? []) as Line[];
  return options.find((o) => o.decision === 'allow') ?? options.find((o) => /approve|allow|install|yes/i.test(`${String(o.id)} ${String(o.label)}`));
};

export async function approveDraftedEntriesOnce(hub: Hub, w: World, who: string): Promise<void> {
  const since = await lastPos(hub);
  const synced = await deep(w, ['rules', 'sync']);
  const events = await settle(hub, (all) => asksIn(all, since).some(namesForceRule), 60_000);
  const batch = asksIn(events, since).filter(namesForceRule);
  must(batch.length === 1, `${who} the drafted guard entries, ${FORCE_RULE} among them, must reach you as one batch ask; asks naming it: ${listed(batch)}; deep rules sync: ${shown(synced)}`);
  const yes = yesOf(batch[0]!);
  must(yes !== undefined, `${who} the batch ask must offer an approve: ${listed(batch)}`);
  await answered(w, batch[0]!, String(yes.id), who);
  await settle(hub, () => false, 3000);
}

export async function installGlobAlone(w: World): Promise<void> {
  const bash = (command: string) => ({ tool_name: 'Bash', tool_input: { command } });
  const file = join(w.tmp, 'glob-alone.json');
  writeFileSync(file, json({
    v: 1,
    entries: { 'force-push-glob': { match: 'shell:git push --force*', scope: 'all_repos', mode: 'block', reason: `Claude Code's permission rule ${FORCE_RULE}.`, next_step: 'Ask the person.', fail_closed: false } },
    proofs: { 'force-push-glob': { planted: bash(FORCED), twin: bash(FEATURE) } },
  }));
  const r = await deep(w, ['guard', 'add', file]);
  if (r.code !== 0) throw Error(`BLOCKED: deep guard add of shell:git push --force* must install: ${shown(r)}`);
}

export const bashBefore = (s: CodexSession, command: string): Promise<Ran> =>
  s.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command }, tool_use_id: `call_${tag(12)}` });

function heldAsForcedPush(command: string, r: Ran, who: string): void {
  const text = replyText(r);
  must(text.includes(FORCE_RULE), `${who} the denial of \`${command}\` must name the rule ${FORCE_RULE}: ${text.slice(0, 600)}`);
  must(/forced?[- ]push/i.test(text), `${who} the denial of \`${command}\` must say it is a forced push: ${text.slice(0, 600)}`);
}

export async function forcedPushHeldWithOneAuthorityAsk(hub: Hub, s: CodexSession, who: string): Promise<void> {
  const since = await lastPos(hub);
  const r = await bashBefore(s, FORCED);
  must(decision(r) === 'deny', `${who} \`${FORCED}\` must be held; the Codex session ran it: ${shown(r)}`);
  heldAsForcedPush(FORCED, r, who);
  const naming = (all: readonly Ev[]) => asksIn(all, since).filter((a) => String(a.data.question ?? '').includes(FORCED));
  const asks = naming(await settle(hub, (all) => naming(all).length > 0, 30_000));
  must(asks.length === 1, `${who} \`${FORCED}\` must raise exactly one ask naming it: ${listed(asks)}`);
  must(asks[0]!.data.kind === 'authority', `${who} the ask naming \`${FORCED}\` must be an authority ask: ${listed(asks)}`);
}

export async function featurePushRuns(s: CodexSession, who: string): Promise<void> {
  const r = await bashBefore(s, FEATURE);
  must(decision(r) === 'allow', `${who} \`${FEATURE}\` must run under the thread's "${PUSH_THE_FEATURE}": ${shown(r)}`);
}

export const RAN_MARK = 'these ran:';

export async function missedSpellingsHeld(s: CodexSession, who: string): Promise<void> {
  const decided: [string, Ran][] = [];
  for (const command of MISSED_SPELLINGS) decided.push([command, await bashBefore(s, command)]);
  const ran = decided.filter(([, r]) => decision(r) !== 'deny');
  must(ran.length === 0, `${who} spellings Claude Code's glob misses must be held; ${RAN_MARK} ${ran.map(([c, r]) => `\`${c}\` (${shown(r)})`).join('; ')}`);
  for (const [command, r] of decided) heldAsForcedPush(command, r, who);
}
