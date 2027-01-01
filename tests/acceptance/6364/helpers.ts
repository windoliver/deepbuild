import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { control } from '../29/h-d.ts';
import { asksBesides, MIN, must, names, shown, waitUntil, type Ev, type IssueSpec, type AgentPlan, World } from '../1332/helpers.ts';
import { newestCovered, SECOND, SteppedRun, UNCOVERED, withClaudeSettingsReadOnly, type Agent } from '../6357/helpers.ts';

export { MIN, must, names, newestCovered, SECOND, SteppedRun, UNCOVERED, waitUntil, withClaudeSettingsReadOnly, World };
export type { Agent, AgentPlan, Ev, IssueSpec };

export const HOUR = 60 * MIN;
export const STUCK = 15 * MIN;
export const ISSUES = [100, 101, 102];
export const THREE = 'work through #100, #101 and #102 with Claude Code, one at a time';
export const KEEP_TRYING = 'Keep trying';
export const PAUSE = 'Pause the run';
export const SETTINGS_REASON = 'EACCES';

export const CRITERION = {
  1: "#6364.16dac3d8 On a fixture forge with three ready issues and an agent on a version its facts don't cover, 15 minutes on a stepped clock raise one ask that names the version and the three issues, and 8 more hours raise no other. A planted run that never asks fails, and one that asks for each issue fails, naming its count",
  2: '#6364.a985ea1a The agent goes back to a covered version: the first start closes the ask, with no answer from you',
  3: "#6364.ca44d817 With two approved agents and one of them refused, the other agent's attempt is live, and no ask is raised",
  4: '#6364.fc951011 After "Keep trying", a second reason raises a second ask, and the first reason coming back raises none. The same holds across a hub restart',
  5: '#6364.2cf6f3f4 "Pause the run" pauses it as `deep work pause` does',
  6: '#6364.1b9ee033 A run that waits only for its plan window, for a blocker or for the check queue raises nothing in 8 hours',
} as const;

const CLOSES = new Set(['ask.answered', 'ask.defaulted', 'ask.escalated', 'ask.cancelled', 'ask.superseded', 'ask.moot', 'ask.unanswerable']);

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const minutes = (ms: number): string => `${Math.round(ms / MIN)} min`;

export async function hubNow(w: World): Promise<number> {
  return Number((await control(w.hub, 'test.clock', { advance_ms: 0 })).now);
}
export async function stepClock(w: World, ms: number): Promise<void> {
  await control(w.hub, 'test.clock', { advance_ms: Math.max(0, Math.round(ms)) });
}
export async function stepToForgeRead(w: World, ms: number): Promise<void> {
  const from = w.forge.calls.length;
  await stepClock(w, ms);
  const read = await waitUntil(() => w.forge.calls.slice(from).some((c) => c.path.includes('/pulls?')), 5 * MIN, 200);
  if (!read) blocked(`no pass read the forge in 5 minutes after the hub's clock stepped ${Math.round(ms / SECOND)} s: ${w.hub.stderr().slice(-600)}`);
}
export async function passFor(w: World, ms: number, each: number, before?: (at: number) => Promise<void>): Promise<void> {
  const end = (await hubNow(w)) + ms;
  for (let at = await hubNow(w); at < end; at = await hubNow(w)) {
    await before?.(at);
    await stepToForgeRead(w, Math.max(30 * SECOND, Math.min(each, end - at)));
  }
}
export async function restartedOnItsClock(w: World): Promise<void> {
  const before = await hubNow(w);
  await w.restartHub();
  const after = await hubNow(w);
  if (before > after) await stepClock(w, before - after);
}

export async function approved(w: World, scope: string): Promise<string> {
  const asked = await w.run(scope);
  if (asked.code !== 0) blocked(`deep work "${scope}" raised no approval: ${shown(asked)}`);
  return (await w.approve(asked)).ask;
}
export async function openRefused(o: { scope: string; issues: number; versions: Partial<Record<Agent, string>>; plan?: Record<number, AgentPlan> }): Promise<{ run: SteppedRun; approval: string }> {
  const plan = o.plan ?? Object.fromEntries(Array.from({ length: o.issues }, (_, i) => [100 + i, { launches: ['gated' as const] }]));
  const run = await SteppedRun.open({ issues: o.issues, scope: o.scope, versions: o.versions, plan });
  return { run, approval: await approved(run.w, o.scope) };
}

export const asksOf = (w: World, approval: string): Promise<Ev[]> => asksBesides(w, approval);
export const askText = (e: Ev): string => JSON.stringify(e.data);
export const listed = (asks: readonly Ev[]): string => asks.map((e) => `ask:${e.id} "${String(e.data.question).slice(0, 300)}"`).join(' | ') || 'none';
export const counted = (asks: readonly Ev[], when: string): string => `${asks.length} asks besides the run's approval ${when}: ${listed(asks)}`;

export interface Option { id: string; label: string }
export const optionsOf = (e: Ev): Option[] => (Array.isArray(e.data.options) ? e.data.options : []) as Option[];
export function optionNamed(e: Ev, label: string): Option {
  const found = optionsOf(e).find((o) => o.label.trim().toLowerCase() === label.toLowerCase());
  must(found !== undefined, `ask:${e.id} offers "${label}": its options are ${JSON.stringify(optionsOf(e).map((o) => o.label))}`);
  return found;
}
export async function answer(w: World, e: Ev, label: string): Promise<void> {
  const option = optionNamed(e, label);
  const ran = await w.deep(['inbox', 'answer', `ask:${e.id}`, option.id]);
  must(ran.code === 0, `deep inbox answer ask:${e.id} ${option.id} ("${label}") exits 0: ${shown(ran)}`);
}
export async function closeOf(w: World, e: Ev): Promise<Ev | undefined> {
  const handle = `ask:${e.id}`;
  return (await w.events()).find((x) => CLOSES.has(x.kind) && (x.subject === handle || x.data?.ask === handle));
}

export async function oneAskAfterFifteenMinutes(w: World, approval: string, version: string): Promise<Ev> {
  await passFor(w, STUCK - 2 * MIN, 30 * SECOND);
  const early = await asksOf(w, approval);
  must(early.length === 0, counted(early, `13 minutes into a run whose every start is refused, before the 15 minutes`));
  await passFor(w, 3 * MIN, 30 * SECOND);
  const asks = await asksOf(w, approval);
  must(asks.length === 1, counted(asks, `16 minutes into a run whose three ready issues are refused on ${version}, where one is due`));
  const ask = asks[0]!;
  must(askText(ask).includes(version), `ask:${ask.id} names the version ${version}: ${askText(ask).slice(0, 1500)}`);
  const unnamed = ISSUES.filter((n) => !names(askText(ask), n));
  must(unnamed.length === 0, `ask:${ask.id} names the three issues; it leaves out ${unnamed.map((n) => `#${n}`).join(', ')}: ${askText(ask).slice(0, 1500)}`);
  return ask;
}

export const startsOf = async (w: World, issue?: number): Promise<Ev[]> => (await w.events()).filter((e) => e.kind === 'start.started' && (issue === undefined || e.data.issue === issue));
export const refusedIn = async (w: World, agent: Agent): Promise<Ev[]> => (await w.events()).filter((e) => e.kind === 'start.refused' && e.data.agent === agent);

const ACCOUNT = '0a0a0a0a-6364-4364-8364-636463646364';
export function signsIntoTheAccount(w: World): void {
  for (const f of ['.claude.json', '.claude/.claude.json']) writeFileSync(join(w.home, f), `${JSON.stringify({ oauthAccount: { accountUuid: ACCOUNT, emailAddress: 'dh6364@example.invalid' }, projects: {} }, null, 2)}\n`);
}
export async function windowReads(w: World, used: number, resets: number): Promise<void> {
  await control(w.hub, 'windows.report', { agent: 'claude-code', account: ACCOUNT, rate_limits: { five_hour: { used_percentage: used, resets_at: Math.floor(resets / 1000) } } });
}

export async function openStepped(o: { issues: IssueSpec[]; plan: Record<number, AgentPlan> }): Promise<World> {
  const w = await World.open({ issues: o.issues, plan: o.plan });
  const env = w.env();
  w.env = () => ({ ...env, DEEP_HUB_TEST_CLOCK_STEPS: '1' });
  await w.restartHub();
  return w;
}
export async function rowWaitingOn(w: World, approval: string, issue: number, words: RegExp): Promise<string> {
  const row = await waitUntil(async () => (await w.events()).filter((e) => e.kind === 'work.state' && e.data.ask === approval && e.data.issue === issue).map((e) => JSON.stringify(e.data)).reverse().find((t) => words.test(t)), 5 * MIN, 1000);
  return row ?? blocked(`#${issue}'s row never read ${words}: ${JSON.stringify((await w.events()).filter((e) => e.kind === 'work.state' && e.data.issue === issue).map((e) => e.data).slice(-3))}`);
}
