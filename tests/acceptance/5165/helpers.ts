import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { control, REPO } from '../29/h-d.ts';
import { issueOf, MIN, must, mustFail, NODE, shown, waitUntil, World, type AgentPlan, type Ev, type Line, type Ran } from '../1332/helpers.ts';

export { control, issueOf, MIN, must, mustFail, shown, waitUntil, World };
export type { Ev, Line };

const AC = { 1: 'AC1 #5165.a26fe9a5', 2: 'AC2 #5165.b2a43c02', 3: 'AC3 #5165.d9c475fe', 4: 'AC4 #5165.7afda647', 5: 'AC5 #5165.082ca8f0', 6: 'AC6 #5165.7a80a76a' } as const;
const CRITERION = {
  1: "On a fixture with a reference program and a result that differs in one planted case, the job proposes one check that fails on the result and passes on the reference, and the work run's proposal ask gains one row. A planted candidate whose check passes on both is dropped, and the page names the drop",
  2: "Nothing the job proposes changes a verdict, a definition or the work run's set before your approval. A planted hub that adds the check unapproved fails, naming the check",
  3: 'A difference you answered "keep" is not proposed again in that work run or a later one on the same reference. A planted second proposal of it fails, naming the decision',
  4: "The job's recorded inputs hold the result's commit and the reference's handle, and no transcript handle. A planted input that names one refuses the job",
  5: 'Ten differences found in one pass raise one ask with ten rows, never ten asks',
  6: 'Budgets, on the reference Mac in the local preflight, compared with the merge base: comparing 1,000 recorded requests with their answers takes under 60 s, with no model call in the comparison',
} as const;
export const named = (n: keyof typeof AC): string => `${AC[n]} ${CRITERION[n]}`;

export const ISSUE = 100;
export const COMMAND = 'node bin/slug.mjs';
export const GOAL_CHECK = /^\.deepbuild\/goal\/[0-9a-f]{12}\.test\.mjs$/;
export const ACCENTED = 'Crème Brûlée';
export const SAME_ON_BOTH = 'Hello World';
export const quoted = (request: unknown): string => JSON.stringify(request);

const slugProgram = (respelled: string): string => [
  "process.stdin.setEncoding('utf8');",
  "let text = '';",
  'for await (const chunk of process.stdin) text += chunk;',
  `const words = text${respelled}.toLowerCase();`,
  "process.stdout.write(`${words.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}\\n`);",
  '',
].join('\n');
const WITHOUT_ACCENTS = ".normalize('NFD').replace(/[\\u0300-\\u036f]/g, '')";
const WITH_AND = ".replace(/&/g, ' and ')";
export const LOSES_ACCENTS_AND_AMPERSANDS = slugProgram('');
export const REFERENCE_PROGRAM = slugProgram(`${WITHOUT_ACCENTS}${WITH_AND}`);
export const SPELLS_AMPERSANDS = slugProgram(WITH_AND);

export const plantListed = (plant: string): boolean => readFileSync(join(REPO, 'packages/hub/src/plant.ts'), 'utf8').includes(`'${plant}'`);
export function proof(what: string, value: unknown): void {
  process.stdout.write(`proof: ${what}: ${JSON.stringify(value)}\n`);
}

export interface Recorded { request: string; answer: string }
export interface Reference { kind: 'program' | 'recording'; handle: string; name: string }
export interface Shop { w: World; reference: Reference }
export interface ShopSpec {
  issues?: number;
  recording?: Recorded[];
  proposes?: string[];
  fix?: string;
  plant?: string;
}

const BINARIES = { 'deep-evidence': 'no definition locks', 'deep-js-list': "no check's run starts" };
const WORK_LINE = '  await writeFile(`src/i${n}.txt`, `done ${n}\\n`);';
const COMMIT_ADD = 'git add src/i${n}.txt &&';
const ACCOUNT = '51650a0a-5165-4165-8165-516551655165';
const newestCovered = (JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions.at(-1)!;
const fixture = (name: string): string => readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8');

function playHeadlessClaudeInFront(w: World, proposes: string[], fix: string): void {
  const played = readFileSync(join(w.bin, 'claude'), 'utf8');
  if (!played.includes(WORK_LINE) || !played.includes(COMMIT_ADD)) throw Error('BLOCKED: the played claude (../1332/fixtures/agent.mjs) no longer writes src/i<n>.txt in one line, so no attempt can fix the program');
  mkdirSync(join(w.bin, 'played'));
  writeFileSync(join(w.bin, 'played/claude'), played.replace(WORK_LINE, fixture('fixing-turn.txt').trimEnd()).replace(COMMIT_ADD, 'git add -A &&'), { mode: 0o755 });
  const plan = JSON.parse(readFileSync(join(w.agents, 'plan.json'), 'utf8')) as Line;
  writeFileSync(join(w.agents, 'plan.json'), `${JSON.stringify({ ...plan, fix }, null, 2)}\n`);
  writeFileSync(join(w.bin, 'requests.json'), JSON.stringify({ requests: proposes.map((request) => ({ request, why: `the two may spell ${request} apart` })) }));
  writeFileSync(join(w.bin, 'claude'), fixture('claude.pl').replace('__VERSION__', newestCovered).replace('__NODE__', NODE), { mode: 0o755 });
}

async function signInWithARoomyWindow(w: World): Promise<void> {
  writeFileSync(join(w.home, '.claude.json'), `${JSON.stringify({ oauthAccount: { accountUuid: ACCOUNT }, projects: {} })}\n`, { mode: 0o600 });
  await control(w.hub, 'windows.report', { agent: 'claude-code', account: ACCOUNT, rate_limits: { five_hour: { used_percentage: 5, resets_at: Math.floor((Date.now() + 240 * MIN) / 1000) } } });
}

function keepReference(w: World, recording: Recorded[] | undefined): Reference {
  const bytes = recording ? `${recording.map((r) => JSON.stringify(r)).join('\n')}\n` : REFERENCE_PROGRAM;
  const file = recording ? 'slug.jsonl' : 'slug.mjs';
  w.write(w.home, { [`legacy/${file}`]: bytes });
  return { kind: recording ? 'recording' : 'program', handle: `ev:${createHash('sha256').update(bytes).digest('hex')}`, name: recording ? `~/legacy/${file}` : `node ~/legacy/${file}` };
}

export async function openShop(spec: ShopSpec): Promise<Shop> {
  for (const [binary, without] of Object.entries(BINARIES)) {
    if (!existsSync(join(REPO, 'target/debug', binary))) throw Error(`BLOCKED: ${binary} (cargo build --locked -p ${binary}) is not built under ${join(REPO, 'target/debug')}, so ${without}`);
  }
  const issues = Array.from({ length: spec.issues ?? 1 }, () => ({}));
  const plan = Object.fromEntries(issues.map((_, i): [number, AgentPlan] => [ISSUE + i, { launches: ['work'] }]));
  const w = await World.open({ issues, plan, ...(spec.plant ? { plant: spec.plant } : {}) });
  playHeadlessClaudeInFront(w, spec.proposes ?? [], spec.fix ?? REFERENCE_PROGRAM);
  const reference = keepReference(w, spec.recording);
  await w.git(w.work, 'checkout', '-q', '-B', 'main', 'origin/main');
  w.write(w.work, { 'bin/slug.mjs': LOSES_ACCENTS_AND_AMPERSANDS });
  await w.git(w.work, 'add', 'bin/slug.mjs');
  await w.git(w.work, 'commit', '-q', '-m', 'Name pages by slug');
  await w.git(w.work, 'push', '-q', 'origin', 'main');
  await w.git(w.checkout, 'pull', '-q', '--ff-only', 'origin', 'main');
  await signInWithARoomyWindow(w);
  return { w, reference };
}

export async function approveMatching({ w, reference }: Shop, issues: string): Promise<string> {
  const scope = `work through ${issues} with Claude Code, matching '${COMMAND}' to ${reference.name.includes(' ') ? `'${reference.name}'` : reference.name}`;
  const asked = await w.run(scope);
  must(asked.code === 0, `deep work "${scope}" raises the run's one approval and exits 0: ${shown(asked)}`);
  const ask = String(asked.json?.ask);
  const raised = await waitUntil(async () => {
    const events = await w.events();
    const approval = events.find((e) => e.kind === 'start.approval' && e.data.ask === ask);
    const question = events.find((e) => e.kind === 'ask.created' && `ask:${e.id}` === ask);
    return approval && question ? { approval, question: String(question.data.question) } : undefined;
  }, MIN);
  must(raised !== undefined, `the record holds the start.approval and the ask.created of ${ask}: ${shown(asked)}`);
  const held = raised.approval.data.reference as Line | undefined;
  proof('the approval', { v: raised.approval.v, reference: held ?? null, question: raised.question });
  const want = { kind: reference.kind, handle: reference.handle, name: reference.name, command: COMMAND };
  must(raised.approval.v === 5 && held !== undefined && Object.entries(want).every(([field, value]) => held[field] === value), `deep work "${scope}" records start.approval@5 with the reference ${JSON.stringify(want)}; it recorded start.approval@${raised.approval.v} with ${held ? `the reference ${JSON.stringify(held)}` : 'no reference'}`);
  must(raised.question.includes(COMMAND) && raised.question.includes(reference.name), `the approval's question names the command ${COMMAND} and the reference ${reference.name}: ${raised.question}`);
  await w.approve(asked);
  return ask;
}

export async function runOf(w: World, ask: string): Promise<{ ran: Ran; run: Line | undefined }> {
  const { ran } = await w.show();
  return { ran, run: (ran.json?.runs as Line[] | undefined)?.find((r) => r.ask === ask) };
}
export async function passOf(w: World, ask: string, afterCommit?: string): Promise<Line> {
  let last = '';
  const run = await waitUntil(async () => {
    const page = await runOf(w, ask);
    last = shown(page.ran);
    return page.run?.differences && page.run.differences.commit !== afterCommit ? page.run : undefined;
  }, 45 * MIN, 2000);
  must(run !== undefined, `the run of ${ask} ends a pass over its reference${afterCommit ? ` on a commit after ${afterCommit}` : ''} within 45 minutes: ${last}`);
  proof(`the pass of ${ask}`, { reference: run.reference, goal: run.goal, differences: run.differences });
  return run;
}
export const rowOf = (run: Line, request: string): Line | undefined => ((run.differences?.proposed ?? []) as Line[]).find((p) => p.request === request);

export const planOf = (events: readonly Ev[], ask: string): Line | undefined => events.filter((e) => e.kind === 'plan.proposed' && e.writer === 'core' && e.data.ask === ask).at(-1)?.data;
export const differenceAsks = (events: readonly Ev[]): string[] => [...new Set(events.filter((e) => e.kind === 'plan.proposed' && e.writer === 'core' && (e.data.steps as Line[]).some((s) => GOAL_CHECK.test(String(s.changes?.[0])))).map((e) => String(e.data.ask)))];
export function checkRun(events: readonly Ev[], run: unknown): { check: string; outcome: string } | undefined {
  const finished = events.find((e) => e.kind === 'run.finished' && e.data.run === run);
  return finished && events.some((e) => e.kind === 'run.started' && e.data.run === run && e.data.check === finished.data.check) ? { check: String(finished.data.check), outcome: String(finished.data.outcome) } : undefined;
}

export async function answer(w: World, ask: string, option: 'allow' | 'keep' | 'deny', rows?: number[]): Promise<void> {
  const args = ['inbox', 'answer', ask, option, ...(rows ? ['--rows', rows.join(',')] : [])];
  const ran = await w.deep(args);
  must(ran.code === 0, `deep ${args.join(' ')} answers and exits 0: ${shown(ran)}`);
}
export async function goalLockedBy(w: World, by: string, check: string): Promise<{ locked: Ev; task: number }> {
  const locked = await waitUntil(async () => (await w.events()).find((e) => e.kind === 'goal.locked' && e.data.by === by), 5 * MIN);
  must(locked !== undefined, `your allow on ${by} locks a new version of the goal definition within 5 minutes`);
  proof('the goal definition', { subject: locked.subject, ...locked.data });
  const task = (locked.data.checks as Line[]).find((c) => c.check === check)?.task;
  const number = Number(/#(\d+)$/.exec(String(task))?.[1]);
  must(w.forge.issues.has(number), `${by}'s approved check ${check} is in goal.locked version ${locked.data.version} with a task ${String(task)} that is an issue on the forge, which holds ${[...w.forge.issues.keys()].map((n) => `#${n}`).join(', ')}`);
  return { locked, task: number };
}
