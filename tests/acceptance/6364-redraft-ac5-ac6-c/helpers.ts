import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { control, REPO } from '../29/h-d.ts';
import { MIN, shown, sleep, World, type AgentPlan, type Ev, type IssueSpec, type Line } from '../1332/helpers.ts';

export { MIN, must, shown, sleep, waitUntil, World, type Ev, type Line } from '../1332/helpers.ts';

export const CRITERION = {
  pause: '#6364.2cf6f3f4 "Pause the run" pauses it as `deep work pause` does',
  quiet: '#6364.1b9ee033 A run that waits only for its plan window, for a blocker or for the check queue raises nothing in 8 hours',
} as const;

export const SECOND = 1000;
export const HOUR = 60 * MIN;
export const COVERED = (JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions.at(-1)!;
export const UNCOVERED = '99.0.0';
export const ACCOUNT = '63646364-6364-4364-8364-636463646364';

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

const VERSION_BRANCH = "if (argv.includes('--version') || argv.includes('-V') || (claude && argv.includes('-v'))) {";
const ANSWER_FROM_THE_FILE = `
  const version = readFileSync(join(DIR, 'version.txt'), 'utf8').trim();
  appendFileSync(join(DIR, 'version-calls.jsonl'), JSON.stringify({ at: Date.now(), version }) + '\\n');
  process.stdout.write(version + ' (Claude Code)\\n');
  process.exit(0);`;

function replaceFile(path: string, text: string, mode = 0o644): void {
  writeFileSync(`${path}.next`, text, { mode });
  renameSync(`${path}.next`, path);
}

export function claudeAnswers(w: World, version: string): void {
  replaceFile(join(w.agents, 'version.txt'), `${version}\n`);
}

export function versionCalls(w: World): { at: number; version: string }[] {
  const file = join(w.agents, 'version-calls.jsonl');
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').slice(0, -1).map((line) => JSON.parse(line) as { at: number; version: string }) : [];
}

const stepped = new WeakMap<World, number>();
export const hubNow = (w: World): number => Date.now() + (stepped.get(w) ?? 0);

export function withSteppedClock(w: World): void {
  stepped.set(w, 0);
  const env = w.env.bind(w);
  w.env = () => ({ ...env(), DEEP_HUB_TEST_CLOCK_STEPS: '1' });
}

export async function openShop(issues: IssueSpec[], plan: Record<number, AgentPlan>): Promise<World> {
  const w = await World.open({ issues, plan }).catch((error: unknown) => blocked(`the shop did not open: ${error instanceof Error ? error.message : String(error)}`));
  const claude = join(w.bin, 'claude');
  const program = readFileSync(claude, 'utf8');
  if (!program.includes(VERSION_BRANCH)) blocked(`#1332's played agent no longer answers --version at "${VERSION_BRANCH}"`);
  claudeAnswers(w, COVERED);
  replaceFile(claude, program.replace(VERSION_BRANCH, () => VERSION_BRANCH + ANSWER_FROM_THE_FILE), 0o755);
  withSteppedClock(w);
  await w.restartHub();
  return w;
}

export async function approveRun(w: World, scope: string): Promise<string> {
  const asked = await w.run(scope);
  if (asked.code !== 0) blocked(`deep work "${scope}" raised no approval: ${shown(asked)}`);
  try {
    return (await w.approve(asked)).ask;
  } catch (error) {
    return blocked(`the run "${scope}" was not approved: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export async function stepClock(w: World, ms: number): Promise<void> {
  await control(w.hub, 'test.clock', { advance_ms: ms }).catch((error: unknown) => blocked(`the hub's clock did not step: ${String(error)}`));
  stepped.set(w, (stepped.get(w) ?? 0) + ms);
}

export async function stepThrough<T>(w: World, total: number, step: number, each: () => Promise<T | undefined>): Promise<T | undefined> {
  for (let gone = 0; gone < total; gone += step) {
    await stepClock(w, step);
    const end = Date.now() + 3 * SECOND;
    while (Date.now() < end) {
      const found = await each();
      if (found !== undefined) return found;
      await sleep(SECOND); // deadline: paces a poll of the record that the 3 s after each clock step bounds
    }
  }
  return undefined;
}

export function signIn(w: World): void {
  for (const f of ['.claude.json', '.claude/.claude.json']) writeFileSync(join(w.home, f), `${JSON.stringify({ oauthAccount: { accountUuid: ACCOUNT, emailAddress: 'dh6364@example.invalid' }, projects: {} })}\n`, { mode: 0o600 });
}

export async function reportWindow(w: World, used: number, resets: number): Promise<void> {
  await control(w.hub, 'windows.report', { agent: 'claude-code', account: ACCOUNT, rate_limits: { five_hour: { used_percentage: used, resets_at: Math.floor(resets / 1000) } } })
    .catch((error: unknown) => blocked(`the hub took no plan window reading: ${String(error)}`));
}

export async function asksAfter(w: World, approval: string): Promise<Ev[]> {
  const events = await w.events();
  const raised = events.find((e) => e.kind === 'ask.created' && `ask:${e.id}` === approval);
  return events.filter((e) => e.kind === 'ask.created' && `ask:${e.id}` !== approval && e.log_pos > (raised?.log_pos ?? -1));
}

export const asked = (asks: readonly Ev[]): string => (asks.length ? asks.map((e) => `ask:${e.id} "${String(e.data.question ?? '').slice(0, 300)}"`).join('; ') : 'none');

export function optionOf(ask: Ev, label: RegExp): Line | undefined {
  return ((ask.data.options ?? []) as Line[]).find((o) => typeof o.label === 'string' && label.test(o.label));
}

export function attemptsStarted(events: readonly Ev[], ask: string): Ev[] {
  return events.filter((e) => (e.kind === 'work.attempt' && e.data.ask === ask && e.data.step === 'started') || (e.kind === 'start.started' && e.data.ask === ask));
}

export function newestRow(events: readonly Ev[], ask: string, issue: number): Line | undefined {
  return events.filter((e) => e.kind === 'work.state' && e.data.ask === ask && e.data.issue === issue).at(-1)?.data;
}

export const rowWords = (row: Line | undefined): string => (row ? `${String(row.word)}, waiting on ${String(row.waits_on)} (${String(row.why)})` : 'no row');

export function runOf(shownJson: Line | null, ask: string): Line | undefined {
  const runs: unknown = shownJson?.runs;
  return Array.isArray(runs) ? (runs as Line[]).find((r) => r?.ask === ask) : undefined;
}
