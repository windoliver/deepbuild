// The verdict in the chat and status from the record (#83; design: The verdict in the chat). A claim's line is read
// from the record's claims, verdicts and runs tables, never from the agent's words; a status question typed into a
// session is answered from the same tables and the session's row, with no model call.
import { SLOT_WAIT, WENT_ON } from '@deepbuild/readings';
import { LINE_WIDTH, verdictLine, type LineRequirement, type LineState, type Outcome, type Result, type Unproven } from '@deepbuild/verdicts';
import { activePlant } from './plant.js';
import { resumeCommand } from './socket-adapters.js';
import { elapsed } from './promises.js';
import { watched, watchWords } from './watch.js';

type Obj = Record<string, unknown>;
type Query = (sql: string) => Promise<unknown[]>;
const sql = (s: string) => s.replace(/'/g, "''");

/**
 * The four status questions the issue names, exactly, question mark included: a person's words that ask only for
 * status, with at most a one-word tag in parentheses after. Anything more (a statement, a clause, an instruction in
 * the parentheses) is for the model.
 */
const STATUS = ['still going', 'all done', "what'?s next", 'anything for me']
  .map((phrase) => new RegExp(`^\\s*${phrase.replaceAll(' ', '\\s+')}\\s*\\?\\s*(\\(\\w+\\))?\\s*$`, 'i'));
/** Whether a prompt asks only for status. */
export const isStatusQuestion = (prompt: string): boolean => STATUS.some((re) => re.test(prompt));
export const isNextQuestion = (prompt: string): boolean => STATUS[2]!.test(prompt);

/** What the record shows of a claim: its line's state and the checks that ran, each paid one with what it spent. */
export interface ClaimState { task: string; session: string | null; created: number; state: LineState; checks: { check: string; outcome: string; stand_in?: true; spend_usd?: number }[]; verdictAt: number | null }
/** The verdict's own pointer, kept as JSON, as the line shows a requirement's: its frames, `file:line`. */
const framesOf = (points: string | null): string | null => {
  try { const p = JSON.parse(points ?? 'null') as { frames?: unknown } | null; return Array.isArray(p?.frames) && p.frames.length ? p.frames.join(', ') : null; } catch { return null; }
};
/**
 * A claim's state from the record: its newest verdict in force, with its requirements; with no verdict, what its
 * runs show (each check that passed counts once, each with any run counts once); the runs still going, each with
 * the time `expected` or its run.started gives it. `starting` are its checks the gate has taken off the queue whose run isn't
 * in the record yet, each with the time the gate gives it: a stop's reply no longer waits for that start (#3562), so each reads as running.
 */
export async function claimState(query: Query, id: string, expected: ReadonlyMap<string, number>, starting: readonly { check: string; about_s: number | null }[] = []): Promise<ClaimState | undefined> {
  const [claim] = (await query(`SELECT id, session_id, subject_ref, commit_sha, created, round FROM claims WHERE id = '${sql(id)}'`)) as { id: string; session_id: string | null; subject_ref: string; commit_sha: string | null; created: number; round: number | null }[];
  if (!claim) return undefined;
  const [definition] = (await query(`SELECT requirements, base_commit FROM definitions WHERE task_ref = '${sql(claim.subject_ref)}'`)) as { requirements: string | null; base_commit: string | null }[];
  const requirements = JSON.parse(definition?.requirements ?? '[]') as Obj[];
  const fixes = requirements.filter((r) => typeof r.check === 'string' && r.on_base !== 'passes').map((r) => String(r.check));
  // A check proven on a stand-in (#874) says so on the receipt.
  const stoodIn = new Set(requirements.filter((r) => typeof r.check === 'string' && r.stand_in).map((r) => String(r.check)));
  const runs = (await query(`SELECT id, check_id, commit_sha, ended, outcome, tests_run, json_extract(needs, '$.expected_ms') AS expected_ms FROM runs WHERE claim_id = '${sql(id)}' ORDER BY started`)) as { id: string; check_id: string; commit_sha: string | null; ended: number | null; outcome: string | null; tests_run: number | null; expected_ms: number | null }[];
  const [verdict] = (await query(`SELECT outcome, requirements, smallest, points_to, reasons, created, (SELECT json_extract(e.data, '$.unproven') FROM events e WHERE e.id = verdicts.id) AS unproven FROM verdicts WHERE claim_id = '${sql(id)}' AND stale = 0 ORDER BY created DESC LIMIT 1`)) as { outcome: string; requirements: string; smallest: string | null; points_to: string | null; reasons: string | null; created: number; unproven: string | null }[];
  const going = runs.filter((r) => r.ended === null).map((r) => ({ check: r.check_id, about_s: expected.get(`run:${r.id}`) ?? (r.expected_ms === null ? null : r.expected_ms / 1000) }));
  const running = [...going, ...starting.filter((s) => !going.some((r) => r.check === s.check))];
  // Its checks held in their places (#965): the newest record of each place, while it neither started nor gave way.
  const places = new Map<string, Obj>();
  for (const row of (await query(`SELECT data FROM events WHERE kind = 'check.held' AND subject = 'claim:${sql(id)}' ORDER BY log_pos`)) as { data: string | Obj }[]) {
    const d = (typeof row.data === 'string' ? JSON.parse(row.data) : row.data) as Obj;
    places.set(`${String(d.check)}\0${String(d.snapshot)}`, d);
  }
  const waiting = [...places.values()].filter((d) => d.started_at === null && d.replaced_by === null);
  const held = waiting.filter((d) => d.reason !== SLOT_WAIT && d.reason !== WENT_ON).map((d) => ({ check: String(d.check), reason: String(d.reason) }));
  // Those that wait for a slot are queued (#3562), each with the time its requirement says it took when drafted.
  const queued = waiting.filter((d) => d.reason === SLOT_WAIT).map((d) => {
    const ms = requirements.find((r) => r.check === d.check)?.expected_ms;
    return { check: String(d.check), about_s: typeof ms === 'number' ? ms / 1000 : null };
  });
  // A fix check's run on the merge base (#31), its definition's base commit, beside its run on the claim's snapshot, is
  // its proof, not its result: a fix check with none that finished stays unproved. The snapshot of a worktree with
  // changes is another commit than the claim's, and its runs are the claim's own (#325).
  const base = definition?.base_commit ?? null;
  const isBase = (r: { check_id: string; commit_sha: string | null }): boolean => base !== null && r.commit_sha === base && fixes.includes(r.check_id)
    && runs.some((o) => o.check_id === r.check_id && o.commit_sha !== base);
  const onBase = runs.filter((r) => isBase(r) && ['passed', 'failed', 'overran'].includes(r.outcome ?? '')).map((r) => r.check_id);
  const unproved = new Set(fixes.filter((check) => !onBase.includes(check)));
  const own = runs.filter((r) => !isBase(r));
  // What each paid run spent, as the ledger charged it (#325).
  const charged = new Map(((await query(`SELECT json_extract(data, '$.run') AS run, json_extract(data, '$.usd') AS usd FROM events WHERE kind = 'spend.charged' AND json_extract(data, '$.run') IN (${own.map((r) => `'run:${sql(r.id)}'`).join(', ') || "''"})`)) as { run: string; usd: number }[]).map((c) => [c.run, Number(c.usd)]));
  const checks = own.filter((r) => r.ended !== null).map((r) => ({ check: r.check_id, outcome: r.outcome ?? 'unknown', ...(stoodIn.has(r.check_id) ? { stand_in: true as const } : {}), ...(charged.has(`run:${r.id}`) ? { spend_usd: charged.get(`run:${r.id}`)! } : {}) }));
  // The tests the claim's checks ran on its commit (#669): each check's newest ended run, as its report counted them.
  const newest = new Map(own.filter((r) => r.ended !== null).map((r) => [r.check_id, Number(r.tests_run ?? 0)]));
  const tests = [...newest.values()].reduce((a, b) => a + b, 0);
  let state: LineState;
  if (verdict) {
    const reqs = (JSON.parse(verdict.requirements) as Obj[]).map((r): LineRequirement => ({ req: String(r.req), outcome: r.outcome as Result, smallest: typeof r.smallest === 'string' ? r.smallest : null, points_to: typeof r.points_to === 'string' ? r.points_to : null }));
    // A check that covers no requirement gives the verdict's own cause (#1537), a BLOCKED one its first settled reason.
    const why = verdict.outcome === 'BLOCKED' ? (JSON.parse(verdict.reasons ?? '[]') as string[]).find((reason) => !reason.endsWith(': runs still to come')) : undefined;
    const smallest = verdict.smallest ?? why?.replace(': inherited: also', ' also').replace(/: \(run\)$/, '') ?? null;
    const cause = smallest || verdict.points_to ? { cause: { smallest, points_to: framesOf(verdict.points_to) } } : {};
    state = { outcome: verdict.outcome as Outcome, requirements: reqs, round: claim.round ?? 1, running, ...(queued.length ? { queued } : {}), ...(held.length ? { held } : {}), ...(waiting.some((d) => d.reason === WENT_ON) ? { unchecked: WENT_ON } : {}), ...(tests ? { tests } : {}), ...cause };
  } else {
    const seen = new Set(own.map((r) => r.check_id));
    const passed = new Set(checks.filter((c) => c.outcome === 'passed' && !unproved.has(c.check)).map((c) => c.check));
    state = { outcome: null, requirements: [...seen].map((check, i) => ({ req: `req:${claim.id}#R${i + 1}`, outcome: passed.has(check) ? 'PASS' : 'pending', smallest: null, points_to: null })), running, ...(queued.length ? { queued } : {}), ...(held.length ? { held } : {}), ...(waiting.some((d) => d.reason === WENT_ON) ? { unchecked: WENT_ON } : {}), ...(tests ? { tests } : {}) };
  }
  // A person's call answered where none of the pictures it judges was drawn reads so beside it (#3234).
  if (verdict) state.unseen = await unseenCalls(query, JSON.parse(verdict.requirements) as Obj[]);
  // A call that spent one of its definition's held-out variants (#3229) is named on the line, whatever the verdict.
  if (verdict) state.spent = await spentBy(query, claim.subject_ref, requirements);
  if (verdict?.unproven) state.unproven = JSON.parse(verdict.unproven) as Unproven[];
  // The receipt is the address of the claim's page, its session's page at the claim, the session's ID cut to its first
  // 8 as the app shortens it, so it fits the line (#1460); deep open takes it.
  if (claim.session_id) state.receipt = `session/${claim.session_id.slice(0, 8)}/${claim.id.replace(/^claim:/, '')}`;
  // Its session's holds only watch (#2019): the line says why, with the fix, and a FAIL no send-back reached reads FAIL.
  if (claim.session_id) {
    const w = await watched(query, ` AND w.session_id = '${sql(claim.session_id)}'`);
    const held = w.off ?? w.sessions.get(claim.session_id);
    if (held) {
      const [s] = (await query(`SELECT agent FROM sessions WHERE id = '${sql(claim.session_id)}'`)) as { agent: string | null }[];
      const sent = verdict?.outcome === 'FAIL' ? (await query(`SELECT 1 FROM events WHERE kind = 'claim.sent_back' AND subject = 'claim:${sql(claim.id.replace(/^claim:/, ''))}' LIMIT 1`)).length > 0 : true;
      state.watch = { why: watchWords(held, s?.agent ?? null).short, unsent: !sent };
    }
  }
  return { task: claim.subject_ref, session: claim.session_id, created: claim.created, state, checks, verdictAt: verdict?.created ?? null };
}

/**
 * The requirements whose call was answered unseen (#3234): its answer's record lists the pictures the call judges, and
 * none of them was shown. The planted line reads as an answer from the card does.
 */
async function unseenCalls(query: Query, requirements: Obj[]): Promise<string[]> {
  if (activePlant() === 'unseen-reads-as-card') return [];
  const unseen: string[] = [];
  for (const r of requirements) {
    if (typeof r.ask !== 'string') continue;
    const [answered] = (await query(`SELECT json_extract(data, '$.pictures') AS pictures FROM events WHERE kind = 'ask.answered' AND subject = '${sql(r.ask)}' ORDER BY log_pos DESC LIMIT 1`)) as { pictures: string | null }[];
    const pictures = JSON.parse(answered?.pictures ?? '[]') as { shown?: unknown }[];
    if (pictures.length && pictures.every((p) => p.shown !== true)) unseen.push(String(r.req));
  }
  return unseen;
}

/** The calls that spent the held-out variants a task's definition names (#3229), each once, oldest first. */
async function spentBy(query: Query, task: string, requirements: Obj[]): Promise<string[]> {
  const kept = new Set(requirements.flatMap((r) => ((r.held_out ?? []) as { files: Record<string, string> }[]).flatMap((v) => Object.values(v.files))));
  if (!kept.size) return [];
  const rows = (await query(`SELECT data FROM events WHERE kind = 'variant.spent' AND json_extract(data, '$.task_ref') = '${sql(task)}' ORDER BY log_pos`)) as { data: string | Obj }[];
  const marks = rows.map((r) => (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) as { call: string; digests: string[] });
  return [...new Set(marks.filter((m) => m.digests.some((d) => kept.has(d))).map((m) => m.call))];
}

/** The ID of a session's newest claim, or undefined. */
export async function newestClaim(query: Query, session: string): Promise<string | undefined> {
  const [row] = (await query(`SELECT id FROM claims WHERE session_id = '${sql(session)}' ORDER BY created DESC, id DESC LIMIT 1`)) as { id: string }[];
  return row?.id;
}

/**
 * What a status answer reads beside the claim: the session's row and your inbox. `state` is the session's own when
 * no claim stands for its turn: working, waiting, stuck, finished, failed or unknown.
 */
interface StatusFacts { session: string; agent: string; worktree: string; needsYou: number; now: number; lastStop: number | null; state?: string | undefined }
/**
 * The answer to a status question, from the record alone: the state (the claim's line, or the session's own, with
 * the next step on you when it waits, is stuck or has finished with nothing claimed), how long it has been in it, the next step and the Needs-you
 * count; then where the work is, which session holds it, how to resume it and its link.
 */
export function statusAnswer(claim: ClaimState | undefined, f: StatusFacts): string {
  const at = claim ? (claim.verdictAt ?? Math.max(claim.created, f.lastStop ?? 0)) : (f.lastStop ?? f.now);
  const state = f.state ?? 'working';
  // The time in the state and the count are part of the line #83's width fits (#1810), so the line gives way, never them.
  const tail = ` (for ${elapsed(f.now - at)}) · needs you: ${f.needsYou}`;
  const room = LINE_WIDTH - [...tail].length;
  let first = claim ? verdictLine(claim.state, room) : `${state} · next: ${state === 'working' || state === 'unknown' || state === 'failed' ? 'agent' : 'you'}`;
  // Still too wide once the verdict line gave what it gives: the held checks' and the watch's reasons give way to
  // their counts, if that fits. What wasn't verified and the outcome never do (#83).
  if (claim && [...first].length > room) {
    const s = claim.state;
    const short = verdictLine({ ...s, ...(s.held ? { held: s.held.map((h) => ({ ...h, reason: '' })) } : {}), ...(s.watch ? { watch: { ...s.watch, why: '' } } : {}) }, room);
    if ([...short].length <= room) first = short;
  }
  const resume = resumeCommand(f.agent, f.session);
  return [
    `${first}${tail}`,
    `work: ${f.worktree} · session ${f.session.slice(0, 8)} (${f.agent})${resume === undefined ? '' : ` · resume: ${resume}`} · deep://sessions/${f.session}`,
  ].join('\n');
}
