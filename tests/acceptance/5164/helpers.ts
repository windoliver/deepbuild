import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { control, REPO } from '../29/h-d.ts';
import { checkFile, iso, issueOf, MIN, must, mustFail, requirement, shown, SHOP, waitUntil, World, type AgentPlan, type Ev, type Line, type Ran } from '../1332/helpers.ts';

export { iso, MIN, must, mustFail, shown, waitUntil, World };

const AC = { 1: 'AC1 #5164.a94994cf', 2: 'AC2 #5164.221fabb2', 3: 'AC3 #5164.cfe1fbc4', 4: 'AC4 #5164.70109d73', 5: 'AC5 #5164.a0e95d06', 6: 'AC6 #5164.184303e6' } as const;
const CRITERION = {
  1: 'On a fixture task whose score check reads lower as better, three planted attempts PASS with 9, 7 and 8. The 7 lands and the other two read replaced. A planted hub that lands the first PASS fails, naming the scores',
  2: "A planted attempt whose score passes the requirement's honest bound reads INVALID, naming the bound and the reading. It never lands, though its number is the best",
  3: 'A planted start with the same agent, model and brief as another attempt of the race is refused, naming what must differ',
  4: 'A race starts no attempt past its attempt bound, its plan share or its end time, whichever comes first. A planted race that starts one more fails, naming the bound',
  5: 'An attempt that edits the score check is judged on the locked bytes, and the difference becomes a proposal naming the files',
  6: 'Budgets, on the reference Mac in the local preflight, compared with the merge base: ranking 50 PASSes takes under 10 ms with no model call',
} as const;
export const named = (n: keyof typeof AC): string => `${AC[n]} ${CRITERION[n]}`;

export const ISSUE = 100;
export const CHECK = checkFile(ISSUE);
export const BASE_SCORE = 12;
export const UNIT = 'ms';
const SUITE = `tests/acceptance/${ISSUE}/i${ISSUE}.test.mjs`;
const SCORE_SUITE = [
  "import { readFileSync } from 'node:fs';",
  "import { test } from 'node:test';",
  "test('the shop scores', (t) => {",
  `  const text = readFileSync(new URL('../../../src/i${ISSUE}.txt', import.meta.url), 'utf8');`,
  '  const m = /score (\\d+)/.exec(text);',
  '  if (m) t.diagnostic(`score ${m[1]}`);',
  '});', '',
].join('\n');
const BINARIES = { 'deep-evidence': 'no definition locks', 'deep-js-list': "no check's run starts" };
const WORK_LINE = '  await writeFile(`src/i${n}.txt`, `done ${n}\\n`);';
const COMMIT_ADD = 'git add src/i${n}.txt &&';

export const plantListed = (plant: string): boolean => readFileSync(join(REPO, 'packages/hub/src/plant.ts'), 'utf8').includes(`'${plant}'`);
export function proof(what: string, value: unknown): void {
  process.stdout.write(`proof: ${what}: ${JSON.stringify(value)}\n`);
}

export interface RaceSpec { launches: string[]; scores: number[]; honestBound?: number | null; plant?: string }

function playScoredAgents(w: World): void {
  const turn = readFileSync(fileURLToPath(new URL('./fixtures/scored-turn.txt', import.meta.url)), 'utf8').trimEnd();
  for (const agent of ['claude', 'codex']) {
    const program = readFileSync(join(w.bin, agent), 'utf8');
    if (!program.includes(WORK_LINE) || !program.includes(COMMIT_ADD)) throw Error(`BLOCKED: the played ${agent} (../1332/fixtures/agent.mjs) no longer writes src/i<n>.txt in one line, so no attempt can carry a score`);
    writeFileSync(join(w.bin, agent), program.replace(WORK_LINE, turn).replace(COMMIT_ADD, 'git add -A &&'), { mode: 0o755 });
  }
}

export async function openRace(spec: RaceSpec): Promise<World> {
  for (const [binary, without] of Object.entries(BINARIES)) {
    if (!existsSync(join(REPO, 'target/debug', binary))) throw Error(`BLOCKED: ${binary} (cargo build --locked -p ${binary}) is not built under ${join(REPO, 'target/debug')}, so ${without}`);
  }
  const score = { unit: UNIT, better: 'lower', honest_bound: spec.honestBound ?? null };
  const plan = { [ISSUE]: { launches: spec.launches, scores: spec.scores } as unknown as AgentPlan };
  const w = await World.open({ issues: [{ requirements: [requirement('R1', 'the shop scores', CHECK, { score })] }], plan, ...(spec.plant ? { plant: spec.plant } : {}) });
  playScoredAgents(w);
  await w.git(w.work, 'checkout', '-q', '-B', 'main', 'origin/main');
  w.write(w.work, { [SUITE]: SCORE_SUITE, [`src/i${ISSUE}.txt`]: `score ${BASE_SCORE}\n` });
  await w.git(w.work, 'commit', '-qam', 'Score the shop');
  await w.git(w.work, 'push', '-q', 'origin', 'main');
  await w.git(w.checkout, 'pull', '-q', '--ff-only', 'origin', 'main');
  return w;
}

export async function approveRace(w: World, scope: string, attempts: number): Promise<{ ask: string; approval: Ev }> {
  const asked = await w.run(scope);
  must(asked.code === 0, `deep work "${scope}" raises the run's one approval and exits 0: ${shown(asked)}`);
  const { ask, approval } = await w.approve(asked);
  proof('the approval', approval.data);
  must(approval.v === 4 && approval.data.attempts === attempts, `deep work "${scope}" records start.approval@4 with attempts: ${attempts}; it recorded v${String(approval.v)} ${JSON.stringify(approval.data)}`);
  const created = (await w.events()).find((e) => e.kind === 'ask.created' && `ask:${e.id}` === ask);
  must(JSON.stringify(created?.data ?? null).includes(`tried up to ${attempts} times`), `${ask}'s question says "tried up to ${attempts} times": ${JSON.stringify(created?.data ?? null)}`);
  return { ask, approval };
}

export interface Tried { launch: number; agent: string; branch: string; score: number; pr: number | undefined }
export async function triesOf(w: World, scores: number[]): Promise<Tried[]> {
  const heads = new Map<string, number>();
  for (const pr of w.forge.pullsLinking(ISSUE)) {
    const got = (await (await fetch(`${w.forge.url}/repos/${SHOP}/pulls/${pr}`, { headers: { authorization: `Bearer ${w.token}` } })).json()) as Line;
    if (typeof got.head?.ref === 'string') heads.set(got.head.ref, pr);
  }
  return w.on(ISSUE).map((l) => ({ launch: l.launch, agent: l.agent, branch: l.branch, score: scores[Math.min(l.launch, scores.length) - 1]!, pr: heads.get(l.branch) }));
}
export const landedPrs = (w: World): Set<number> => new Set(w.forge.merges.map((m) => m.pr));
const told = (t: Tried): string => `attempt ${t.launch} (${t.agent}, ${t.branch}, PR ${t.pr === undefined ? 'none' : `#${t.pr}`}) scoring ${t.score} ${UNIT}`;
export const toldAll = (tried: Tried[]): string => tried.map(told).join('; ') || 'no attempt';

export const attemptEvents = (events: readonly Ev[], step: 'started' | 'ended'): Ev[] => events.filter((e) => e.kind === 'work.attempt' && issueOf(e.data) === ISSUE && e.data.step === step);

export async function raceOf(w: World, ask: string): Promise<{ ran: Ran; race: Line | undefined }> {
  const ran = (await w.show()).ran;
  const run = (ran.json?.runs as Line[] | undefined)?.find((r) => r.ask === ask);
  return { ran, race: (run?.races as Line[] | undefined)?.find((r) => issueOf(r) === ISSUE) };
}

export async function judgeBestLanded(w: World, scores: number[], best: number, why: string, ms: number): Promise<Tried[]> {
  await waitUntil(() => w.merged(ISSUE), ms, 2000);
  const tried = await triesOf(w, scores);
  const landed = tried.filter((t) => t.pr !== undefined && landedPrs(w).has(t.pr));
  proof('the attempts and what landed', { tried, landed });
  must(landed.length === 1 && landed[0]!.score === best, `the race on #${ISSUE} landed ${landed.length ? toldAll(landed) : 'nothing'}, while its attempts were ${toldAll(tried)} and scores ${scores.join(', ')} were planted: the one to land is the PASS scoring ${best} ${UNIT} (${why})`);
  return tried;
}

export async function hubNow(w: World): Promise<number> {
  return Number((await control(w.hub, 'test.clock', { advance_ms: 0 })).now);
}
export async function moveHubClockPast(w: World, at: number): Promise<void> {
  await control(w.hub, 'test.clock', { advance_ms: Math.max(0, at - (await hubNow(w)) + 1000) });
}
