import {
  Session, control, lockedFor, makeWorld, must, req, said, settle, startHub, stopHub, tasksIn, threadOf,
  type Draft, type Ev, type Hub, type Line, type Reading, type Requirement, type World,
} from './helpers.ts';

export const ITEM = 'item-7';
export const ITEM_LINK = 'https://work.test/acme/shop/issues/7';
export const COMMENT = 'item-7.c1';
export const COMMENT_LINK = `${ITEM_LINK}#comment-1`;
export const OWNER = 'maya';
export const OUTSIDER = 'drive-by';
export const R1_TEXT = 'An expired token is rejected with 401.';
export const R2_TEXT = 'An e2e test covers the expired-token journey.';
export const FIX = `Fix ${ITEM_LINK}`;

export function readingsWith(comment: string): Reading[] {
  return [
    { source_id: ITEM, link: ITEM_LINK, title: 'Reject expired tokens', body: `${R1_TEXT}\n${R2_TEXT}`, criteria: [R1_TEXT, R2_TEXT], authors: [{ handle: OWNER, role: 'owner' }], updated: '2026-10-20T09:00:00Z' },
    { source_id: COMMENT, link: COMMENT_LINK, title: 'Comment 1 on Reject expired tokens', body: comment, criteria: [], authors: [{ handle: OUTSIDER, role: 'outside' }], updated: '2026-10-21T10:00:00Z' },
  ];
}

export function issueDraft(added: Requirement, waives?: { id: string; source_line: string }[]): Draft {
  return {
    issue: ITEM,
    requirements: [
      req('R1', R1_TEXT, { source_line: `${ITEM}#L1` }),
      req('R2', R2_TEXT, { source_line: `${ITEM}#L2`, depth: 'journey', near_misses: ['a journey that never sends an expired token'] }),
      added,
    ],
    deliverables: ['src/auth.ts'],
    budget: null,
    ...(waives ? { waives } : {}),
  };
}

const stringsIn = (v: unknown): string[] => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(stringsIn) : v !== null && typeof v === 'object' ? Object.values(v).flatMap(stringsIn) : []);
const mentions = (e: Ev, words: readonly string[]): boolean => { const text = JSON.stringify(e.data ?? {}); return words.some((w) => text.includes(w)); };

export const outsiderAsks = (events: readonly Ev[]): Ev[] => events.filter((e) => e.kind === 'ask.created' && (e.data?.kind === 'definition' || mentions(e, [OUTSIDER, COMMENT_LINK, COMMENT])));
const sessionAsks = (events: readonly Ev[], s: Session, ref: string | undefined): Ev[] => events.filter((e) => e.kind === 'ask.created' && (e.session === s.id || mentions(e, [OUTSIDER, COMMENT_LINK, COMMENT, ...(ref ? [ref] : [])])));

export const requirementsOf = (lock: Ev): Line[] => (Array.isArray(lock.data.requirements) ? lock.data.requirements as Line[] : []);
export const fromOutsider = (r: Line): boolean => String(r.source_line ?? '').startsWith(`${COMMENT}#`) || r.author?.handle === OUTSIDER;

export interface Locked { w: World; hub: Hub; s: Session; ref: string; task: Ev; lock: Ev; events: Ev[] }

export async function lockFromIssue(who: string, comment: string, draft: Draft, plant?: string): Promise<Locked> {
  const w = makeWorld({ drafts: [draft], readings: readingsWith(comment) });
  const hub = await startHub(w, { plant });
  const s = new Session(w);
  await s.start('startup');
  await s.typed(FIX);
  const events = await settle(hub, (ev) => tasksIn(ev, threadOf(ev, s)).some((t) => lockedFor(ev, String(t.data.task_ref)).length > 0) || sessionAsks(ev, s, undefined).length > 0, 120_000); // deadline: the item's task opens and locks off the hook's path; this only turns a hang into a failure
  const thread = threadOf(events, s);
  const tasks = tasksIn(events, thread);
  must(tasks.length === 1, `${who} the prompt "${FIX}" must open the one task of ${ITEM} under the session's thread (${thread ?? 'no thread recorded'}): it holds ${tasks.map(said).join('; ') || 'no task.created'}`);
  const task = tasks[0]!;
  const ref = String(task.data.task_ref);
  const asks = sessionAsks(events, s, ref);
  must(!asks.length, `${who} the definition of ${ref} carries ${OUTSIDER}'s comment ${COMMENT_LINK}, from an account outside the repo by its work.item@1 reading, so it must lock at once without that text and raise no ask, yet it raised ${asks.map(said).join('; ')}`);
  const locks = lockedFor(events, ref);
  must(locks.length > 0, `${who} the definition of ${ref} must lock at once, with no answer, without what ${OUTSIDER}'s comment added: no definition.locked names it`);
  return { w, hub, s, ref, task, lock: locks[0]!, events };
}

export interface Card { event: Ev; line: string; events: Ev[] }

export function cardIn(events: readonly Ev[], o: Locked): Card | undefined {
  for (const e of events) {
    if (e.log_pos <= o.task.log_pos || e.kind === 'user.ask' || e.kind === 'task.created' || e.kind === 'ask.created' || e.kind.startsWith('definition.') || e.kind.startsWith('work.')) continue;
    if (e.session !== o.s.id && !mentions(e, [o.ref])) continue;
    const line = stringsIn(e.data).find((t) => !t.includes('\n') && t.includes(OUTSIDER) && (t.includes(COMMENT_LINK) || t.includes(COMMENT)));
    if (line !== undefined) return { event: e, line, events: [...events] };
  }
  return undefined;
}

export async function returnCard(who: string, o: Locked): Promise<Card> {
  await o.s.stop('Read the issue; starting on the expired-token check.');
  const events = await settle(o.hub, (ev) => cardIn(ev, o) !== undefined || outsiderAsks(ev).length > 0, 60_000); // deadline: the card's line lands at the lock or the stop; this only turns a hang into a failure
  const asks = outsiderAsks(events);
  must(!asks.length, `${who} ${OUTSIDER}'s comment ${COMMENT_LINK} must raise no ask, yet after the session's stop the record holds ${asks.map(said).join('; ')}`);
  const card = cardIn(events, o);
  must(card !== undefined, `${who} the return card of ${o.ref} must say in one line what was left out and from whom, naming ${OUTSIDER}'s comment (${COMMENT_LINK} or ${COMMENT}) and its author ${OUTSIDER}: no event of the session after the task opened carries such a line`);
  return card!;
}

export async function addIt(who: string, o: Locked): Promise<Ev> {
  try {
    await control(o.hub, 'definition.add', { task_ref: o.ref, source_id: COMMENT }, 60_000); // deadline: one call on the socket; this only turns a hang into a failure
  } catch (error) {
    throw Error(`${who} Add it on the return card of ${o.ref} (definition.add, task_ref ${o.ref}, source_id ${COMMENT}, from your terminal with the OS confirming you) must put ${OUTSIDER}'s requirement in as yours: ${error instanceof Error ? error.message : String(error)}`);
  }
  const newer = (ev: readonly Ev[]) => ev.filter((e) => (e.kind === 'definition.locked' || e.kind === 'definition.revised') && e.data?.task_ref === o.ref && e.log_pos > o.lock.log_pos);
  const events = await settle(o.hub, (ev) => newer(ev).length > 0, 60_000); // deadline: the changed definition is appended after the call; this only turns a hang into a failure
  const changed = newer(events).at(-1);
  must(changed !== undefined, `${who} Add it on the return card of ${o.ref} must change its definition: no definition.locked or definition.revised for ${o.ref} follows the lock at log_pos ${o.lock.log_pos}`);
  return changed!;
}

export async function finished(o: Locked): Promise<void> {
  await stopHub(o.hub);
}
