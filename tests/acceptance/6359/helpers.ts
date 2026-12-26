import { existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import { MIN, must, PERSON, shown, waitUntil, World, type AgentPlan, type Ev, type Line } from '../1332/helpers.ts';
import { ClaudeSession, cleanup, names, REPO, type World as SessionWorld } from '../352/helpers.ts';

export const AC = {
  1: 'AC1 #6359.7950db12', 2: 'AC2 #6359.620b207d', 3: 'AC3 #6359.e0d61391', 4: 'AC4 #6359.eaaa77a3', 5: 'AC5 #6359.6df298ca', 6: 'AC6 #6359.ecdf8791', 7: 'AC7 #6359.eac28733',
} as const;
export const CRITERION = {
  1: "On a fixture forge, with your session live on branch `issue-7` and a run over #7 and #8 with one slot, #8 starts, and #7 reads queued and names your session. No ask is raised and #7 has no attempt. A planted run that doesn't read the session map starts #7 and fails, naming the issue and both sessions",
  2: 'When that session ends with no pull request, #7 starts as attempt 1. In a twin where the session opened a pull request that links #7, no attempt starts, and the pull request is judged and landed as on the merge base',
  3: "Two approved runs that both hold #7 have one live attempt on it between them, and the second run's row names the first run's approval. A planted run that reads only its own attempts starts a second one and fails, naming both runs",
  4: 'A session on branch `fix-totals`, whose first prompt gave #7\'s link, holds #7. A session whose prompt says "like issue 7", with no link, holds nothing. A planted map that reads the number from the words holds #7 for it and fails, naming the session',
  5: 'After "Keep both" on #7, the run\'s next attempt on #7 starts while your session still lives, and the record holds one "keep which?" ask for #7',
  6: 'The hub restarts while #7 waits for your session: no attempt on #7 starts before or after the map is read back. A planted hub that opens its runs before the map starts one and fails, naming the issue',
  7: 'Budgets, on the reference Mac in the local preflight, compared with the merge base: with 500 issues in the set and 50 live sessions, the check adds under 5 ms to a pass and makes no forge call',
} as const;
export const named = (n: keyof typeof AC, more = ''): string => `${AC[n]} ${CRITERION[n]}${more && `: ${more}`}`;

export const SEVEN = 100;
export const EIGHT = 101;
export const GATED: AgentPlan = { launches: ['gated'] };
export const QUESTION = 'Where are the totals rounded?';

afterAll(cleanup, 60_000);

export async function open(plant?: string): Promise<World> {
  const missing = ['deep-hook', 'deep-evidence', 'deep-show', 'deep-js-list'].filter((f) => !existsSync(join(REPO, 'target/debug', f)));
  if (missing.length) throw Error(`BLOCKED: target/debug lacks ${missing.join(', ')}`);
  return World.open({ issues: [{}, {}], plan: { [SEVEN]: GATED, [EIGHT]: GATED }, ...(plant ? { plant } : {}) });
}

const asSessionWorld = (w: World): SessionWorld => ({
  tmp: w.tmp, home: w.home, root: w.root, repo: w.checkout, confirm: join(w.tmp, 'confirm'), drafts: join(w.tmp, 'drafts.json'), load: join(w.tmp, 'load'), base: 'origin/main',
});
export const eventsOf = (events: readonly Ev[], s: ClaudeSession): Ev[] => events.filter((e) => e.session === s.id);
export function hooksUntil(w: World, s: ClaudeSession, done: (its: Ev[]) => boolean): Promise<true | undefined> {
  return waitUntil(async () => {
    await s.read('README.md');
    return done(eventsOf(await w.events(), s)) || undefined;
  }, 5 * MIN);
}
export async function yourSession(w: World, branch: string, prompt = QUESTION): Promise<ClaudeSession> {
  const folder = join(w.tmp, `yours-${branch}`);
  await w.git(w.checkout, 'worktree', 'add', '-q', '-b', branch, folder, 'origin/main');
  const s = ClaudeSession.open(asSessionWorld(w), realpathSync(folder));
  await s.start();
  await s.typed(prompt);
  const seen = await hooksUntil(w, s, (its) => ['session.start', 'user.ask', 'tool.before'].every((kind) => its.some((e) => e.kind === kind)));
  must(seen !== undefined, `BLOCKED: the record never held the start, the prompt and a call of session ${s.id} on ${branch}`);
  return s;
}
export async function ends(w: World, s: ClaudeSession): Promise<Ev> {
  const end = await waitUntil(async () => {
    await s.hook('SessionEnd', { reason: 'other' });
    return eventsOf(await w.events(), s).find((e) => e.kind === 'session.end');
  }, 5 * MIN);
  must(end !== undefined, `BLOCKED: the record never held the end of session ${s.id}`);
  return end;
}
export async function stillLives(w: World, s: ClaudeSession): Promise<void> {
  const over = eventsOf(await w.events(), s).filter((e) => e.kind === 'session.end' || e.kind === 'session.gone');
  must(!over.length, `BLOCKED: session ${s.id} was to live on, and the record holds its ${over.map((e) => e.kind).join(', ')}`);
}
export async function opensPullRequest(w: World, s: ClaudeSession, branch: string, issue: number): Promise<number> {
  w.write(s.cwd, { [`src/i${issue}.txt`]: `done ${issue}\n` });
  await w.git(s.cwd, 'add', `src/i${issue}.txt`);
  await w.git(s.cwd, 'commit', '-q', '-m', `Do #${issue}`);
  await w.git(s.cwd, 'push', '-q', 'origin', branch);
  return w.forge.pull({ head: branch, title: `Do #${issue}`, body: `Closes #${issue}`, login: PERSON });
}

export async function approvedRun(w: World, scope: string): Promise<string> {
  const asked = await w.run(scope);
  must(asked.code === 0, `BLOCKED: deep work "${scope}" raised no approval: ${shown(asked)}`);
  return (await w.approve(asked)).ask;
}
export interface Row { word: string; waits_on: string | null; why: string }
export async function rowOf(w: World, run: string, issue: number): Promise<Row | undefined> {
  const { ran } = await w.show();
  const page = ((ran.json?.runs ?? []) as Line[]).find((r) => r.ask === run);
  return ((page?.issues ?? []) as Line[]).find((r) => r.issue === issue) as Row | undefined;
}
export const startedOn = (events: readonly Ev[], issue: number): Ev[] =>
  events.filter((e) => e.kind === 'work.attempt' && e.data.step === 'started' && e.data.issue === issue);
export const liveOn = (events: readonly Ev[], issue: number): Ev[] => startedOn(events, issue).filter((s) =>
  !events.some((e) => e.kind === 'work.attempt' && e.data.step === 'ended' && e.data.ask === s.data.ask && e.data.issue === issue && e.data.attempt === s.data.attempt));
export async function noAttemptOn(w: World, issue: number, yours: ClaudeSession): Promise<void> {
  const [launch] = w.on(issue);
  must(launch === undefined, `#${issue} has an attempt in session ${launch?.session}, beside your live session ${yours.id}, which works it`);
  const [recorded] = startedOn(await w.events(), issue);
  must(recorded === undefined, `#${issue} has attempt ${recorded?.data.attempt} on the record, beside your live session ${yours.id}, which works it`);
}
export async function waitsFor(w: World, run: string, issue: number, whom: string, namesIt: (waits: string) => boolean): Promise<void> {
  const reads = async (): Promise<Row | undefined> => {
    const row = await rowOf(w, run, issue);
    return row?.word === 'queued' && namesIt(row.waits_on ?? '') ? row : undefined;
  };
  const row = await waitUntil(reads, 5 * MIN);
  must(row !== undefined, `#${issue}'s row in ${run} must read queued and wait on ${whom}; it reads ${JSON.stringify(await rowOf(w, run, issue) ?? null)}`);
}
export async function waitsForYourSession(w: World, run: string, issue: number, yours: ClaudeSession): Promise<void> {
  const namesIt = (waits: string): boolean => names(waits, yours.id);
  await waitUntil(async () => w.on(issue).length > 0 || namesIt((await rowOf(w, run, issue))?.waits_on ?? ''), 10 * MIN);
  await noAttemptOn(w, issue, yours);
  await waitsFor(w, run, issue, `your session ${yours.id}`, namesIt);
}

export const keepWhich = (events: readonly Ev[], issue: number): Ev[] =>
  events.filter((e) => e.kind === 'ask.created' && /keep which\?/i.test(String(e.data.question)) && new RegExp(`#${issue}(?!\\d)`).test(String(e.data.question)));
export async function keepWhichAsked(w: World, issue: number, hooking: ClaudeSession): Promise<Ev> {
  const ask = await waitUntil(async () => {
    await hooking.read('README.md');
    return keepWhich(await w.events(), issue)[0];
  }, 5 * MIN);
  must(ask !== undefined, `BLOCKED: two live sessions on #${issue} raised no "keep which?" ask`);
  return ask;
}
export async function answerKeepBoth(w: World, ask: Ev): Promise<Ev> {
  const both = (ask.data.options as { id: string; label: string }[]).find((o) => /keep both/i.test(o.label));
  must(both !== undefined, `BLOCKED: ask:${ask.id} offers no "Keep both": ${JSON.stringify(ask.data.options)}`);
  const ran = await w.deep(['inbox', 'answer', `ask:${ask.id}`, both.id]);
  must(ran.code === 0, `BLOCKED: deep inbox answer ask:${ask.id} ${both.id}: ${shown(ran)}`);
  const answered = await waitUntil(async () => (await w.events()).find((e) => e.kind === 'ask.answered' && e.subject === `ask:${ask.id}`), MIN);
  must(answered !== undefined, `BLOCKED: the record holds no answer to ask:${ask.id}`);
  return answered;
}
