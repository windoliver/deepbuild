import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { control, REPO } from '../29/h-d.ts';
import { MIN, shown, waitUntil, World, type AgentPlan, type Ev, type Launch, type Line } from '../1332/helpers.ts';

export { MIN, must, waitUntil, World, type Ev, type Launch } from '../1332/helpers.ts';

export const SECOND = 1000;
export const FIRST = 100;
export const SECOND_ISSUE = 101;
export const COVERED = (JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions.at(-1)!;
export const UNCOVERED = '99.0.0';

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const waitAfterRefusal = (inARow: number): number => Math.min(10 * SECOND * 2 ** (inARow - 1), 5 * MIN);

const VERSION_BRANCH = "if (argv.includes('--version') || argv.includes('-V') || (claude && argv.includes('-v'))) {";
const ANSWER_FROM_THE_LIST = `
  const list = JSON.parse(readFileSync(join(DIR, 'versions.json'), 'utf8'));
  const version = list[0];
  if (list.length > 1) writeFileSync(join(DIR, 'versions.json'), JSON.stringify(list.slice(1)));
  appendFileSync(join(DIR, 'version-calls.jsonl'), JSON.stringify({ at: Date.now(), version }) + '\\n');
  process.stdout.write(version + ' (Claude Code)\\n');
  process.exit(0);`;

function replaceFile(path: string, text: string, mode = 0o644): void {
  writeFileSync(`${path}.next`, text, { mode });
  renameSync(`${path}.next`, path);
}

export function claudeAnswers(w: World, ...versions: string[]): void {
  replaceFile(join(w.agents, 'versions.json'), JSON.stringify(versions));
}

interface VersionCall { at: number; version: string }
export function versionCalls(w: World): VersionCall[] {
  const file = join(w.agents, 'version-calls.jsonl');
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').slice(0, -1).map((line) => JSON.parse(line) as VersionCall) : [];
}
export const refusedCalls = (w: World): VersionCall[] => versionCalls(w).filter((c) => c.version === UNCOVERED);

export async function openShop(plan: Record<number, AgentPlan>): Promise<World> {
  const w = await World.open({ issues: [{}, {}], plan }).catch((error: unknown) => blocked(`the shop did not open: ${error instanceof Error ? error.message : String(error)}`));
  const claude = join(w.bin, 'claude');
  const program = readFileSync(claude, 'utf8');
  if (!program.includes(VERSION_BRANCH)) blocked(`#1332's played agent no longer answers --version at "${VERSION_BRANCH}"`);
  claudeAnswers(w, COVERED);
  replaceFile(claude, program.replace(VERSION_BRANCH, () => VERSION_BRANCH + ANSWER_FROM_THE_LIST), 0o755);
  const env = w.env.bind(w);
  w.env = () => ({ ...env(), DEEP_HUB_TEST_CLOCK_STEPS: '1' });
  await w.restartHub();
  return w;
}

export async function approveRunWhereClaudeAnswers(w: World, scope: string, ...versions: string[]): Promise<string> {
  const asked = await w.run(scope);
  if (asked.code !== 0) blocked(`deep work "${scope}" raised no approval: ${shown(asked)}`);
  claudeAnswers(w, ...versions);
  try {
    return (await w.approve(asked)).ask;
  } catch (error) {
    return blocked(`the run "${scope}" was not approved: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export async function stepClock(w: World, ms: number): Promise<void> {
  await control(w.hub, 'test.clock', { advance_ms: ms }).catch((error: unknown) => blocked(`the hub's clock did not step: ${String(error)}`));
}

export async function refusedInARow(w: World, times: number): Promise<void> {
  let seen = 0;
  for (let refusal = 1; refusal <= times; refusal++) {
    const tried = await waitUntil(() => refusedCalls(w).length > seen, 6 * MIN, 250);
    if (!tried) blocked(`Claude Code was asked for its version ${seen} times while uncovered, and try ${refusal} never came`);
    seen = refusedCalls(w).length;
    if (refusal < times) await stepClock(w, waitAfterRefusal(refusal));
  }
}

export async function hangingAttempt(w: World, issue: number): Promise<Launch> {
  return await waitUntil(() => w.on(issue).find((l) => l.hanging !== undefined), 10 * MIN)
    ?? blocked(`no agent on #${issue} got to the middle of a turn`);
}

export async function attemptsStarted(w: World, ask: string): Promise<Line[]> {
  return (await w.events()).filter((e) => e.kind === 'work.attempt' && e.data.ask === ask && e.data.step === 'started').map((e) => e.data as Line);
}

export async function rowOf(w: World, ask: string, issue: number): Promise<string> {
  const rows: Ev[] = (await w.events()).filter((e) => e.kind === 'work.state' && e.data.ask === ask && e.data.issue === issue);
  const row = rows.at(-1)?.data;
  return row ? `${String(row.word)}, waiting on ${String(row.waits_on)}` : 'no row';
}
