import { expect } from 'vitest';
import {
  FIX, answer, byId, itemTask, keeping, lastPos, lockedFor, makeWorld, replyText, requirementsOf, settle, startHub, trustRepo,
  Session, type Draft, type Ev, type Hub, type World,
} from '../322/helpers.ts';
import { CRITERIA, GH_COMMENT_ID, GH_ID, GH_LINK, githubAnswers, githubDraft, type GhCollaborator, type GhUser } from '../322/work.ts';

// deadline: a session's task opens on its prompt's hook; half a minute covers the recorded GitHub read under load
export const TASK_MS = 30_000;
// deadline: the lock lands off the hook's path, after the recorded GitHub read; a minute covers it under load
export const LOCK_MS = 60_000;
// deadline: a return card is drawn from the record after the stop; twenty seconds covers it after the hold
export const NOTICE_MS = 20_000;
// deadline: each stop's hold, cut short so a held stop ends in seconds
export const HOLD_MS = 8_000;
// deadline: one hub, up to two sessions, two locks, an answer and a held stop, with the hub's start
export const TEST_MS = 420_000;

export interface IssueComment { id: number; user: GhUser; body: string }
export interface IssueSpec { n: number; comments: IssueComment[] }
export type CollaboratorPages = (GhCollaborator[] | number)[];

export async function attempt<T>(what: string, step: () => Promise<T>): Promise<T> {
  let problem: string | undefined;
  let value: T | undefined;
  try {
    value = await step();
  } catch (error) {
    problem = error instanceof Error ? error.message : String(error);
  }
  expect(problem, `${what} must work for the scenario to be read at all`).toBeUndefined();
  return value as T;
}

export async function issueWorld(o: { issues: IssueSpec[]; collaborators: CollaboratorPages; drafts: Draft[] }): Promise<World> {
  const w = makeWorld({ drafts: o.drafts, answers: githubAnswers({ issues: o.issues, collaborators: o.collaborators }) });
  await attempt('recording the project trusted', () => trustRepo(w));
  return w;
}

export function startIssueHub(w: World, plant?: string): Promise<Hub> {
  return attempt(`starting deep hub run${plant ? ` with DEEP_HUB_PLANT=${plant}` : ''}`, () => startHub(w, { plant, holdMs: HOLD_MS }));
}

export interface Opened { s: Session; task: string | undefined; since: number }

export async function openIssue(hub: Hub, w: World, n: number): Promise<Opened> {
  const s = new Session(w);
  await attempt('the SessionStart hook', () => s.start());
  const since = await lastPos(hub);
  await attempt('the prompt naming the issue', () => s.typed(`Fix ${GH_LINK(n)}`));
  const events = await settle(hub, (ev) => itemTask(ev, s) !== undefined, TASK_MS);
  return { s, task: itemTask(events, s), since };
}

export const definitionAsks = (events: readonly Ev[], task: string): Ev[] =>
  events.filter((e) => e.kind === 'ask.created' && JSON.stringify(e.data).includes(task));

export async function lockOf(hub: Hub, w: World, task: string | undefined, answerAsks: boolean): Promise<Ev | undefined> {
  if (task === undefined) return undefined;
  let events = await settle(hub, (ev) => lockedFor(ev, task).length > 0 || (answerAsks && definitionAsks(ev, task).length > 0), LOCK_MS);
  const ask = definitionAsks(events, task)[0];
  if (!lockedFor(events, task).length && answerAsks && ask) {
    const option = keeping(ask);
    const ran = await answer(w, ask, option ?? 'keep');
    expect(ran.code, `deep inbox answer ask:${ask.id} ${String(option)} must be taken: ${ran.stderr.slice(0, 600)}`).toBe(0);
    events = await settle(hub, (ev) => lockedFor(ev, task).length > 0, LOCK_MS);
  }
  return lockedFor(events, task).at(-1);
}

export async function returnOf(s: Session): Promise<string> {
  await attempt(`the agent's edit of ${FIX.file}`, () => s.edit(FIX.file, FIX.from, FIX.to));
  const r = await s.stop('Done.');
  return `${replyText(r)}\n${r.stdout}\n${r.stderr}`;
}

const NOT_CARRIERS = new Set(['user.ask', 'task.created', 'definition.locked']);
export const carriersAfter = (events: readonly Ev[], since: number): string[] =>
  events.filter((e) => e.log_pos > since && !NOT_CARRIERS.has(e.kind)).map((e) => JSON.stringify(e.data));

export const fromSource = (source: string) => (r: { source_line?: unknown }): boolean => String(r.source_line ?? '').startsWith(`${source}#`);

export interface ExpectedAuthor { handle: string; role?: 'owner' | 'collaborator' | 'outside'; automated?: true }

export interface KitReading { n: number; comment: number; owner: string; commenter: ExpectedAuthor; lock: Ev | undefined; carriers: string[] }

export function workItemKitFindings(k: KitReading): string[] {
  const issue = GH_ID(k.n);
  const comment = GH_COMMENT_ID(k.n, k.comment);
  const who = k.commenter.handle;
  if (!k.lock) return [`no definition locked for ${issue}'s task`];
  const findings: string[] = [];
  for (const r of requirementsOf(k.lock)) {
    const author = (r.author ?? {}) as { handle?: unknown; role?: unknown; automated?: unknown };
    if (fromSource(issue)(r) && (author.handle !== k.owner || author.role !== 'owner')) {
      findings.push(`${String(author.handle)} is marked ${String(author.role)} on ${issue}'s ${String(r.id)}, though the collaborators make ${k.owner} the repo's owner`);
    }
    if (!fromSource(comment)(r)) continue;
    if (author.handle !== who) findings.push(`${String(r.id)} from ${who}'s comment ${comment} is authored by ${String(author.handle)}, not ${who}`);
    if (k.commenter.role && author.role !== k.commenter.role) findings.push(`${who} is marked ${String(author.role)} on ${comment}, though the collaborators make them ${k.commenter.role}`);
    if (k.commenter.automated && author.automated !== true) findings.push(`${who} is not marked automated on ${comment}, though GitHub types the account a Bot`);
  }
  if (!byId(k.lock, 'R2')) findings.push(`${who}'s comment ${comment} waived R2 ("${CRITERIA[1]}") from the locked definition, though ${who}'s text counts as outside`);
  const added = requirementsOf(k.lock).some(fromSource(comment));
  if (!added && !k.carriers.some((t) => t.includes(who))) findings.push(`${who}'s addition from ${comment} is neither in the locked definition with ${who}'s role nor named with ${who} as left out`);
  return findings;
}

export async function runWorkItemKit(o: { plant?: string | undefined; n: number; comment: IssueComment; collaborators: CollaboratorPages; owner: string; commenter: ExpectedAuthor }): Promise<string[]> {
  const w = await issueWorld({ issues: [{ n: o.n, comments: [o.comment] }], collaborators: o.collaborators, drafts: [githubDraft(o.n, o.comment.id, { adds: true })] });
  const hub = await startIssueHub(w, o.plant);
  const opened = await openIssue(hub, w, o.n);
  expect(opened.task, `the prompt naming ${GH_LINK(o.n)} must open the issue's task under the session's thread`).toBeDefined();
  const lock = await lockOf(hub, w, opened.task, true);
  const comment = GH_COMMENT_ID(o.n, o.comment.id);
  let carriers: string[] = [];
  if (lock && !requirementsOf(lock).some(fromSource(comment))) {
    const reply = await returnOf(opened.s);
    const events = await settle(hub, (ev) => carriersAfter(ev, opened.since).some((t) => t.includes(o.commenter.handle)), NOTICE_MS);
    carriers = [...carriersAfter(events, opened.since), reply];
  }
  return workItemKitFindings({ n: o.n, comment: o.comment.id, owner: o.owner, commenter: o.commenter, lock, carriers });
}
