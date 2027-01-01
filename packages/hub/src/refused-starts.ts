import type { Asks } from '@deepbuild/asks';
import { canonicalize, clockTime, sha256Hex, type JsonValue } from '@deepbuild/contracts';
import type { Plant } from './plant.js';

const FIRST_WAIT_MS = 10_000;
const LONGEST_WAIT_MS = 5 * 60_000;
const STUCK_MS = 15 * 60_000;
const DAY = 86_400_000;
const PAUSE_RUN = 'pause';
const CLOSES = "'ask.answered', 'ask.defaulted', 'ask.cancelled', 'ask.moot', 'ask.superseded', 'ask.unanswerable'";

interface Refusal { reason: string; at: number; wait: number; next: number; busy: boolean }
export interface Unstarted { started: false; why: string; busy: boolean }

const REFUSED = 'its start was refused: ';
const refusedFor = (reason: string): string => `${REFUSED}${reason}`;
export const reasonOf = (words: string): string => words.slice(0, 8000).replace(/[\uD800-\uDBFF]$/, '');
export const ownKey = (ask: string, issue: number): string => `${ask} #${issue}`;

export class RefusedStarts {
  private readonly refusals = new Map<string, Refusal>();
  constructor(private readonly o: { now(): number; plant: Plant | undefined }) {}

  refuse(key: string, reason: string, busy: boolean): Unstarted {
    const wait = Math.min(2 * (this.refusals.get(key)?.wait ?? FIRST_WAIT_MS / 2), LONGEST_WAIT_MS);
    const at = this.o.now();
    this.refusals.set(key, { reason, at, wait, next: at + wait, busy });
    return { started: false, why: refusedFor(reason), busy };
  }
  waiting(keys: string[]): Unstarted | undefined {
    if (this.o.plant === 'refused-start-no-wait') return undefined;
    const holding = this.o.plant === 'refused-agent-holds-run' ? [...this.refusals.keys()] : keys;
    const r = holding.map((k) => this.refusals.get(k)).find((x) => x && this.o.now() < x.next);
    return r && { started: false, why: refusedFor(r.reason), busy: r.busy };
  }
  told(...keys: string[]): string[] {
    return keys.flatMap((k) => this.refusals.get(k)?.reason ?? []);
  }
  forget(...keys: string[]): void {
    for (const k of keys) this.refusals.delete(k);
  }
  forgetBefore(began: number, ...keys: string[]): void {
    this.forget(...keys.filter((k) => (this.refusals.get(k)?.at ?? began) < began));
  }
  withNextTry<R extends { issue: number; waits_on: string | null }>(ask: string, row: R): R {
    const r = [this.refusals.get(ownKey(ask, row.issue)), ...this.refusals.values()].find((x) => x && refusedFor(x.reason) === row.waits_on);
    return r ? { ...row, waits_on: `its next try at ${clockTime(r.next)}; ${row.waits_on}` } : row;
  }
}

interface StuckAsk { handle: string; question: string; closed: string | null; answer: string | null; since_start: number }
const stuckOpening = (ask: string): string => `The work run ${ask} has started nothing`;
const inQuestion = (reason: string): string => reason.slice(0, 200).replace(/[\uD800-\uDBFF]$/, '');
const ANSWERS = "'ask.answered', 'ask.defaulted'";
const lastOf = (what: string, kinds: string): string => `(SELECT CASE y.kind WHEN 'default.undone' THEN NULL ELSE ${what} END FROM events y WHERE y.subject = 'ask:' || c.id AND y.kind IN (${kinds}, 'default.undone') ORDER BY y.log_pos DESC LIMIT 1)`;

export class StuckRuns {
  private readonly since = new Map<string, Map<number, number>>();
  private readonly told = new Map<string, Set<string>>();
  constructor(
    private readonly o: { now(): number; asks(): Asks; raw(query: string, params?: readonly (string | number | bigint | null)[]): Promise<unknown[]>; appendCore(kind: string, data: Record<string, unknown>, extra?: { subject?: string }): Promise<void> },
    private readonly pause: (ask: string) => Promise<void>,
  ) {}

  async paused(run: { ask: string; paused: boolean }): Promise<boolean> {
    if (run.paused) return true;
    if (!(await this.asked(run.ask)).some((a) => a.answer === PAUSE_RUN)) return false;
    await this.pause(run.ask);
    return true;
  }

  async look(ask: string, waits: (string | null)[], ready: number[], going: boolean, began: boolean): Promise<void> {
    const asked = await this.asked(ask);
    if (began) {
      this.told.delete(ask);
      for (const a of asked.filter((x) => x.closed === null)) await this.o.appendCore('ask.cancelled', { answer: 'cancel', plan_hash: null, decision: 'none' }, { subject: a.handle });
    }
    const since = this.since.get(ask) ?? new Map<number, number>();
    this.since.set(ask, since);
    const reasons = new Map(ready.flatMap((n, i) => { const w = waits[i]; return w?.startsWith(REFUSED) ? [[n, w.slice(REFUSED.length)] as const] : []; }));
    for (const n of [...since.keys()]) if (!reasons.has(n)) since.delete(n);
    for (const n of reasons.keys()) if (!since.has(n)) since.set(n, this.o.now());
    if (going || !ready.length || reasons.size < ready.length || this.o.now() - Math.max(...since.values()) < STUCK_MS) return;
    if (asked.some((a) => a.closed === null)) return;
    const words = [...new Set([...reasons.values()].map(inQuestion))];
    const told = this.told.get(ask) ?? new Set<string>();
    this.told.set(ask, told);
    const held = asked.filter((a) => a.since_start === 1 && a.answer !== null);
    if (words.every((w) => told.has(w) || held.some((a) => a.question.includes(w)))) return;
    const pin = sha256Hex(canonicalize({ kind: 'work.stuck', ask, reasons: [...words].sort() } as JsonValue));
    const waiting = `${ready.length} ready ${ready.length === 1 ? 'issue' : 'issues'} (${ready.map((n) => `#${n}`).join(', ')})`;
    await this.o.asks().raise({ writer: 'core', actor: 'you', scope: 'you' }, 'work.stuck', {
      kind: 'exception', may_answer: 'trusted_path', question: `${stuckOpening(ask)} since ${clockTime(Math.min(...since.values()))}: every start is refused (${words.join('; ')}); ${waiting} wait. Keep trying, or pause the run?`.slice(0, 2000),
      options: [{ id: 'keep', label: 'Keep trying', decision: 'none' }, { id: PAUSE_RUN, label: 'Pause the run', decision: 'none' }],
      recommended: 'keep', deadline: this.o.now() + DAY, fallback: 'you', default: 'keep', provisional: false, owner: 'you', key: pin, pinned_to: { kind: 'evidence', ref: pin },
    });
    for (const w of words) told.add(w);
  }

  private async asked(ask: string): Promise<StuckAsk[]> {
    return (await this.o.raw(`SELECT 'ask:' || c.id AS handle, json_extract(c.data, '$.question') AS question, ${lastOf('y.kind', CLOSES)} AS closed, ${lastOf("json_extract(y.data, '$.answer')", ANSWERS)} AS answer,
      c.log_pos > (SELECT COALESCE(MAX(s.log_pos), 0) FROM events s WHERE s.kind = 'work.attempt' AND s.subject = ? AND json_extract(s.data, '$.step') = 'started') AS since_start
      FROM events c WHERE c.kind = 'ask.created' AND c.writer = 'core' AND json_extract(c.data, '$.question') LIKE ? ORDER BY c.log_pos`, [ask, `${stuckOpening(ask)}%`])) as StuckAsk[];
  }
}
