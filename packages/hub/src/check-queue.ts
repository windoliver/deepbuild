import { SLOT_WAIT } from '@deepbuild/readings';
import { letters } from './hub-shared.js';

type Raw = (query: string, params?: readonly (string | number | bigint | null)[]) => Promise<unknown[]>;
interface Place { claim: string; check: string; snapshot: string; held_at: number; reason: string; started_at: number | null; replaced_by: string | null }
interface Waiting { claim: string; waited_ms: number; since: number }
interface Turn { session_id: string; id: string; kind: string; ts: number }
interface AttemptTime { issue: number; attempt: number; held_ms: number; worked_ms: number }

export const CHECK_WAIT_MS = 5 * 60_000;
export const minutes = (ms: number): string => `${Number((ms / 60_000).toFixed(1))} min`;

export class CheckQueue {
  constructor(private readonly o: { raw: Raw; now(): number; mustRun(claim: string, check: string): Promise<boolean | undefined> }) {}

  async *waiting(): AsyncGenerator<Waiting> {
    const now = this.o.now();
    const waited = (p: Place): number => (p.started_at ?? now) - p.held_at;
    const places = (await this.places()).sort((a, b) => waited(b) - waited(a));
    const ended = await this.ended([...new Set(places.map((p) => p.claim))]);
    const told = new Set<string>();
    for (const p of places) {
      if (told.has(p.claim)) continue;
      if (!(await this.o.mustRun(p.claim, p.check) ?? (p.started_at === null && !ended.has(`${p.claim} ${p.check}`)))) continue;
      told.add(p.claim);
      yield { claim: p.claim, waited_ms: waited(p), since: p.held_at };
    }
  }
  async oldest(): Promise<Waiting | undefined> {
    for await (const w of this.waiting()) return w;
    return undefined;
  }
  async reading(): Promise<{ claims: number; oldest_ms: number | null; claim: string | null }> {
    const waiting = [];
    for await (const w of this.waiting()) waiting.push(w);
    return { claims: waiting.length, oldest_ms: waiting[0]?.waited_ms ?? null, claim: waiting[0]?.claim ?? null };
  }

  private async places(): Promise<Place[]> {
    const rows = (await this.o.raw(`SELECT data FROM events WHERE kind = 'check.held'
      AND log_pos > coalesce((SELECT max(log_pos) FROM events WHERE kind = 'hub.stopped'), 0) ORDER BY log_pos`)) as { data: string }[];
    const newest = new Map<string, Place>();
    for (const row of rows) {
      const p = JSON.parse(row.data) as Place;
      newest.set(`${p.claim} ${p.check} ${p.snapshot}`, p);
    }
    return [...newest.values()].filter((p) => p.reason === SLOT_WAIT && p.replaced_by === null);
  }
  private async ended(claims: string[]): Promise<Set<string>> {
    if (!claims.length) return new Set();
    const rows = (await this.o.raw(`SELECT claim_id, check_id FROM runs WHERE ended IS NOT NULL AND claim_id IN (SELECT value FROM json_each(?))`,
      [JSON.stringify(claims.map((c) => c.replace(/^claim:/, '')))])) as { claim_id: string; check_id: string }[];
    return new Set(rows.map((r) => `claim:${r.claim_id} ${r.check_id}`));
  }
}

export async function attemptTimes(raw: Raw, ask: string, now: number): Promise<AttemptTime[]> {
  const rows = (await raw(`SELECT ts, data FROM events WHERE kind = 'work.attempt' AND subject = ? ORDER BY log_pos`, [ask])) as { ts: number; data: string }[];
  const steps = rows.map((r) => ({ ts: r.ts, ...JSON.parse(r.data) as { step: string; issue: number; attempt: number; run: string } }));
  const started = steps.filter((s) => s.step === 'started');
  const ends = new Map(steps.filter((s) => s.step !== 'started').map((s) => [`${s.issue} ${s.attempt}`, s.ts]));
  const links = (await raw(`SELECT subject, json_extract(data, '$.session') AS session FROM events WHERE kind = 'start.session' AND subject IN (SELECT value FROM json_each(?))`,
    [JSON.stringify(started.map((s) => s.run))])) as { subject: string; session: string }[];
  const sessions = new Map(links.map((l) => [l.subject, l.session]));
  const holds = (await raw(`SELECT json_extract(data, '$.stop') AS stop, json_extract(data, '$.total') AS total FROM events WHERE kind = 'stop.held' AND json_extract(data, '$.session') IN (SELECT value FROM json_each(?))`,
    [JSON.stringify(links.map((l) => `session:${letters(l.session)}`))])) as { stop: string; total: number }[];
  const held = new Map(holds.map((h) => [h.stop, h.total]));
  const turns = (await raw(`SELECT session_id, id, kind, ts FROM events WHERE session_id IN (SELECT value FROM json_each(?)) AND kind IN ('user.ask', 'tool.before', 'tool.after', 'agent.stop', 'session.continued')
    AND (kind <> 'agent.stop' OR json_extract(data, '$.child') IS NULL) ORDER BY log_pos`, [JSON.stringify(links.map((l) => l.session))])) as Turn[];
  const bySession = new Map<string, Turn[]>(links.map((l) => [l.session, []]));
  for (const t of turns) bySession.get(t.session_id)?.push(t);
  return started.map(({ issue, attempt, run }) => ({ issue, attempt, ...sessionTimes(bySession.get(sessions.get(run) ?? '') ?? [], held, ends.get(`${issue} ${attempt}`) ?? now) }));
}

function sessionTimes(turns: readonly Turn[], held: ReadonlyMap<string, number>, end: number): { held_ms: number; worked_ms: number } {
  let held_ms = 0;
  let worked_ms = 0;
  let from: number | null = null;
  let stopped = true;
  for (const { id, kind, ts } of turns) {
    if (kind === 'agent.stop') {
      const hold = held.get(id) ?? 0;
      worked_ms += Math.max(0, ts - (from ?? ts));
      held_ms += hold;
      from = ts + hold;
      stopped = true;
    } else {
      if (from === null || (stopped && !kind.startsWith('tool.'))) from = ts;
      stopped = false;
    }
  }
  return { held_ms, worked_ms: worked_ms + (stopped ? 0 : Math.max(0, end - from!)) };
}
