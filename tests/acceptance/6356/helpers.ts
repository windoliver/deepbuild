import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO } from '../29/h-d.ts';
import { asksBesides, iso, MIN, must, mustFail, names, waitUntil, World, type AgentPlan, type Ev, type Launch, type Line } from '../1332/helpers.ts';

export { asksBesides, iso, MIN, must, mustFail, waitUntil, World };
export type { Ev, Launch, Line };

export const AC = {
  1: 'AC1 #6356.dbcd702d', 2: 'AC2 #6356.5ab71ee6', 3: 'AC3 #6356.02a79b52', 4: 'AC4 #6356.68c1fde1', 5: 'AC5 #6356.6467f647', 6: 'AC6 #6356.89e41f30',
} as const;
export const CRITERION = {
  1: "On a fixture forge with three free slots, #7 plans `src/cart/**`, #8 plans `src/cart/total.ts` and #9 plans `docs/**`. #7 and #9 start. #8 reads queued and names #7 and `src/cart/total.ts`. It starts once #7 lands, from a base that holds #7's change, and needs no conflict round. A planted run that reads no paths starts all three and fails, naming #7, #8 and the path",
  2: '#7 plans `src/api/**`, and its session has also changed `src/cart/total.ts`. #8, which plans that file, waits. A planted run that compares only the two lines starts #8 and fails, naming the file',
  3: "When #7's attempt gives up its slot for an ask to you, #8 starts within 10 s. A planted run that keeps holding #8 fails, naming the ask",
  4: "#8 plans `src/api/*.ts` against #7's `src/**`, and waits. #9 plans `src/*.md` against #7's `src/*.ts`, and starts. A planted run that compares the globs as plain text gets the first pair wrong and fails, naming the pair",
  5: "Two issues with no `Planned paths:` line start side by side as on the merge base, and the order of starts of #1332's fixture set is unchanged",
  6: "Budgets, on the reference Mac in the local preflight, compared with the merge base: with 500 issues of 10 globs each and 10 live attempts, picking the next issue takes under 50 ms, #1011's bound",
} as const;
export const named = (n: keyof typeof AC): string => `${AC[n]} ${CRITERION[n]}`;

export const PLANTS = {
  readsNoPaths: 'planned-paths-unread',
  linesOnly: 'planned-lines-only',
  heldThroughAsk: 'planned-paths-held-through-ask',
  globsAsText: 'planned-globs-as-text',
} as const;

export const TOTAL = 'src/cart/total.ts';

export interface Turn { holds?: boolean; asks?: boolean; first?: Record<string, string>; files?: Record<string, string> }
export interface Planned { paths: string; turn?: Turn }

const FIRST_ISSUE = 100;
const swapped = (program: string, from: string, to: string): string => {
  if (program.split(from).length !== 2) throw Error(`BLOCKED: #1332's played agent holds this line other than once: ${from}`);
  return program.replace(from, () => to);
};
const TURN_BEGINS = "step('turn', { behavior: log.behavior });";
const WRITES_ITS_FILE = 'await writeFile(`src/i${n}.txt`, `done ${n}\\n`);';
const ADDS_ITS_FILE = 'git add src/i${n}.txt && ';
const writesPlannedFiles = (program: string): string => swapped(swapped(swapped(program,
  TURN_BEGINS, `${TURN_BEGINS}
for (const [path, content] of Object.entries(mine.first ?? {})) await writeFile(path, content);
while (mine.holds && !existsSync(join(DIR, \`go-\${log.issue}\`))) await new Promise((r) => setTimeout(r, 200));`),
WRITES_ITS_FILE, 'for (const [path, content] of Object.entries(mine.files ?? { [`src/i${n}.txt`]: `done ${n}\\n` })) await writeFile(path, content);'),
ADDS_ITS_FILE, 'git add ${Object.keys(mine.files ?? { [`src/i${n}.txt`]: "" }).map(q).join(" ")} && ');

export async function openWorld(issues: Planned[], plant?: string): Promise<World> {
  const unbuilt = ['deep-evidence', 'deep-js-list', 'deep-show'].filter((b) => !['release', 'debug'].some((p) => existsSync(join(REPO, 'target', p, b))));
  if (unbuilt.length) throw Error(`BLOCKED: not built under this checkout's target folder: ${unbuilt.join(', ')}`);
  const plan: Record<number, AgentPlan & Turn> = Object.fromEntries(issues.map(({ turn = {} }, i) => [FIRST_ISSUE + i, { launches: [turn.asks ? 'taste' as const : 'work' as const], ...turn }]));
  const w = await World.open({ issues: issues.map(() => ({})), plan, ...(plant ? { plant } : {}) });
  issues.forEach(({ paths }, i) => {
    const issue = w.forge.issues.get(FIRST_ISSUE + i)!;
    issue.body = issue.body.replace('\n\n', () => `\n\nPlanned paths: ${paths}\n\n`);
  });
  const claude = join(w.bin, 'claude');
  writeFileSync(claude, writesPlannedFiles(readFileSync(claude, 'utf8')), { mode: 0o755 });
  return w;
}
export async function startRun(w: World, scope: string): Promise<string> {
  const asked = await w.run(scope);
  expect(asked.code, `deep work "${scope}" raises the run's one approval and exits 0: ${asked.stderr.slice(-600)}`).toBe(0);
  return (await w.approve(asked)).ask;
}

export async function started(w: World, issue: number): Promise<Launch> {
  const l = await waitUntil(() => w.on(issue)[0], 10 * MIN, 500);
  must(l !== undefined, `#${issue} never started`);
  return l;
}
export async function wrote(w: World, issue: number, path: string): Promise<void> {
  const done = await waitUntil(() => {
    const steps = (w.on(issue)[0]?.steps ?? []) as Line[];
    const at = steps.findIndex((s) => s.what === 'wrote' && s.path === path);
    return at >= 0 && steps.slice(at).some((s) => s.what === 'hook PostToolUse');
  }, 5 * MIN, 500);
  if (!done) throw Error(`BLOCKED: #${issue}'s played session never changed ${path}: ${JSON.stringify(w.on(issue)[0]?.steps.map((s) => s.what))}`);
}
export async function tasteAsk(w: World, approval: string): Promise<Ev> {
  const ask = await waitUntil(async () => (await asksBesides(w, approval)).find((e) => e.data.kind === 'taste'), 10 * MIN, 500);
  if (!ask) throw Error('BLOCKED: the played session raised no taste ask');
  return ask;
}

export async function waitsFor(w: World, waiting: number, other: number, shared: { row: string; pair: string }): Promise<void> {
  let row: { word: string; text: string } | undefined;
  const seen = await waitUntil(async () => {
    if (w.on(waiting).length) return 'started';
    row = (await w.show()).rows.get(waiting);
    return row !== undefined && names(row.text, other) && row.text.includes(shared.row) && 'waits';
  }, 5 * MIN, 1000);
  const start = w.on(waiting)[0];
  must(start === undefined, start ? `#${waiting} started at ${iso(start.started)} beside #${other}, whose attempt is still live, though both cover ${shared.pair}` : '');
  must(seen === 'waits', `deep work show never said that #${waiting} waits for #${other} on ${shared.row}; its row reads ${row?.text ?? 'nothing'}`);
  must(row!.word === 'queued', `#${waiting} waits for #${other} and must read queued; its row reads ${row!.text}`);
}

export const history = (events: readonly Ev[]): string => events.flatMap((e) => {
  const d = e.data as Line;
  if (e.kind === 'start.started') return [`${iso(e.ts)} #${d.issue} starts from ${d.base}`];
  if (e.kind === 'work.state') return [`${iso(e.ts)} #${d.issue} reads ${d.word}, waits on ${d.waits_on ?? 'nothing'}: ${d.why}`];
  if (e.kind === 'work.attempt' && d.step === 'ended') return [`${iso(e.ts)} #${d.issue}'s attempt ${d.attempt} ended: ${d.cause}`];
  if (e.kind === 'landing.made') return [`${iso(e.ts)} #${d.issue} ${d.step} ${d.outcome ?? ''} at ${d.commit ?? 'no commit'}`];
  return [];
}).join('\n');

export const load = (): number => loadavg()[0]!;
export const CORES = availableParallelism();
export const under = (ms: number, budget: number, at: number): 'PASS' | 'FAIL' | 'INCONCLUSIVE' => (ms < budget ? 'PASS' : at >= CORES ? 'INCONCLUSIVE' : 'FAIL');
