import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { control } from '../29/h-d.ts';
import { must, names, SHOP, shown, waitUntil, World, type Ev, type IssueSpec, type Line } from '../1332/helpers.ts';

export { MIN, must, shown, waitUntil, World, type Ev, type Line } from '../1332/helpers.ts';

export const SECOND = 1000;
export const HOUR = 3_600_000;

const AC = { 5: '#6364.2cf6f3f4', 6: '#6364.1b9ee033' } as const;
const CRITERION = {
  5: '"Pause the run" pauses it as `deep work pause` does',
  6: 'A run that waits only for its plan window, for a blocker or for the check queue raises nothing in 8 hours',
} as const;
export const named = (n: keyof typeof AC): string => `${AC[n]} ${CRITERION[n]}`;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

export async function steppedWorld(issues: IssueSpec[]): Promise<World> {
  const w = await World.open({ issues }).catch((error: unknown) => blocked(`the shop did not open: ${error instanceof Error ? error.message : String(error)}`));
  const env = w.env.bind(w);
  w.env = () => ({ ...env(), DEEP_HUB_TEST_CLOCK_STEPS: '1' });
  await w.restartHub();
  return w;
}

export async function hubNow(w: World): Promise<number> {
  return Number((await control(w.hub, 'test.clock', { advance_ms: 0 })).now);
}
async function step(w: World, ms: number): Promise<void> {
  await control(w.hub, 'test.clock', { advance_ms: ms }).catch((error: unknown) => blocked(`the hub's clock did not step: ${String(error)}`));
}

export async function approved(w: World, scope: string): Promise<{ ask: string; from: number }> {
  const asked = await w.run(scope);
  if (asked.code !== 0) blocked(`deep work "${scope}" raised no approval: ${shown(asked)}`);
  const { ask } = await w.approve(asked);
  const from = Math.max(0, ...(await w.events()).map((e) => e.log_pos));
  return { ask, from };
}

export async function rowText(w: World, ask: string, issue: number): Promise<string> {
  const row = (await w.events()).filter((e) => e.kind === 'work.state' && e.data.ask === ask && e.data.issue === issue).at(-1)?.data;
  return row ? `${String(row.word)}, waiting on ${String(row.waits_on)} (${String(row.why)})` : 'no row';
}
export async function rowReads(w: World, ask: string, issue: number, says: RegExp, ms = 3 * 60_000): Promise<boolean> {
  return (await waitUntil(async () => says.test(await rowText(w, ask, issue)), ms, SECOND)) === true;
}

const textOf = (e: Ev): string => JSON.stringify(e.data);
export async function asksRaisedAbout(w: World, ask: string, issues: number[], from: number): Promise<Ev[]> {
  return (await w.events()).filter((e) => e.kind === 'ask.created' && e.log_pos > from && `ask:${e.id}` !== ask
    && (textOf(e).includes(ask) || issues.some((n) => names(String(e.data.question ?? ''), n) || names(textOf(e), n))));
}

const shopReads = (w: World): number => w.forge.calls.filter((c) => c.method === 'GET' && c.path.startsWith(`/repos/${SHOP}/`)).length;
async function nextForgeRead(w: World): Promise<void> {
  const before = shopReads(w);
  if (!(await waitUntil(() => shopReads(w) > before, 5 * 60_000, 250))) blocked(`no pass of the run read ${SHOP} from the forge within 5 minutes of a step of the hub's clock`);
}
export async function passAfterStep(w: World, ms: number, between: () => Promise<void> = async () => undefined): Promise<void> {
  await step(w, ms);
  await between();
  await nextForgeRead(w);
  await step(w, 31 * SECOND);
  await nextForgeRead(w);
}

export async function eightHours(w: World, between: () => Promise<void> = async () => undefined): Promise<void> {
  for (let half = 0; half < 16; half++) await passAfterStep(w, HOUR / 2, between);
}

export async function judgeNothingRaised(w: World, ask: string, issues: number[], from: number, waits: string): Promise<void> {
  const raised = await asksRaisedAbout(w, ask, issues, from);
  must(raised.length === 0, `the run ${ask}, waiting only for ${waits}, raised ${raised.length} ask(s) in 8 hours: ${raised.map((e) => `ask:${e.id} "${String(e.data.question ?? '').slice(0, 300)}"`).join('; ')}`);
}

const ACCOUNT = '63646364-6364-4364-8364-636463646364';
export function signIn(w: World): void {
  for (const f of ['.claude.json', '.claude/.claude.json']) writeFileSync(join(w.home, f), `${JSON.stringify({ oauthAccount: { accountUuid: ACCOUNT, emailAddress: 'dh6364@example.invalid' }, projects: {} })}\n`, { mode: 0o600 });
}
export async function windowUsed(w: World, used: number): Promise<void> {
  const resets = (await hubNow(w)) + 3 * HOUR;
  await control(w.hub, 'windows.report', { agent: 'claude-code', account: ACCOUNT, rate_limits: { five_hour: { used_percentage: used, resets_at: Math.floor(resets / 1000) } } } as Line)
    .catch((error: unknown) => blocked(`windows.report took no plan window: ${String(error)}`));
}
