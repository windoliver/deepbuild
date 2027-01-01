// Readings from the record: held time, what the budget costs, stale runs, loops, usage and billing, a session at a time so
// an update refolds only the sessions it touches.
import { isItDone, isRework } from './classify.js';
import type { Cost, HeldBy, Reading, RecordEvent } from './types.js';

const RECORD = 'record';
const WINDOW_30S = 30_000;
/** The fast-lane budget the hub's gate runs under, the band of held time. */
const BUDGET_MS = 10_000;
/** A turn's context from this many tokens up is read for its cache hits; under this share of hits, most of it was billed again. */
const CACHE_FLOOR = 50_000;
const CACHE_LOW_SHARE = 0.2;
/** Kinds whose meaning isn't a session's: a reading, an ask and a verdict are read across the record. */
const ACROSS = new Set(['reading.recorded', 'ask.created', 'ask.answered', 'verdict.made']);

/** How a recorded reading's id ends when a classifier counted it. */
export const CLASSIFIED = 'classified';
const num = (v: unknown): number => (typeof v === 'number' ? v : 0);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
/** Handles drop what a session's id may hold besides letters and digits, so an event from either side joins. */
const canon = (session: string): string => session.replace(/^session:/, '').replace(/[^0-9A-Za-z]/g, '');
const sessionOf = (e: RecordEvent): string | null => {
  const named = e.session ?? str(e.data.session) ?? (e.subject?.startsWith('session:') ? e.subject : null);
  return named ? canon(named) : null;
};
const inOrder = (events: readonly RecordEvent[]): RecordEvent[] => events.toSorted((a, b) => a.ts - b.ts);
const noHold = (): HeldBy => ({ question: 0, slow: 0, fast: 0, snapshot_start: 0, queue_wait: 0 });
const addBy = (to: HeldBy, e: RecordEvent): void => { for (const k of Object.keys(to) as (keyof HeldBy)[]) to[k] += num(e.data[k]); };
const nearestRank = (sorted: readonly number[], p: number): number | null => (sorted.length ? sorted[Math.ceil(p * sorted.length) - 1]! : null);
type SessionEvents = ReadonlyMap<string, RecordEvent[]>;
function bySession(events: readonly RecordEvent[]): SessionEvents {
  const out = new Map<string, RecordEvent[]>();
  for (const e of inOrder(events)) {
    const s = sessionOf(e);
    if (s) (out.get(s) ?? (out.set(s, []), out.get(s)!)).push(e);
  }
  return out;
}

function promptAt(asks: readonly RecordEvent[], at: number): string | undefined {
  let lo = 0, hi = asks.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (asks[mid]!.ts <= at) lo = mid + 1;
    else hi = mid;
  }
  return asks[lo - 1]?.id;
}

export function heldTime(events: RecordEvent[], options: { budget_ms: number }) {
  return heldIn(bySession(events), options);
}

function heldIn(groups: SessionEvents, options: { budget_ms: number }) {
  const stops: { stop: string; session: string; turn: string; total_ms: number; by: HeldBy; code_changing: boolean; at: number }[] = [];
  const turns = new Map<string, { turn: string; session: string; total_ms: number; by: HeldBy }>();
  const sessions: { session: string; total_ms: number; by: HeldBy; code_changing: { stops: number; p50_ms: number | null; p95_ms: number | null; budget_ms: number; band: 'inside' | 'over'; slow_hold_ms: number } }[] = [];
  for (const [session, list] of groups) {
    const asks = list.filter((e) => e.kind === 'user.ask' && e.data.no_model !== true);
    const by = noHold();
    let total = 0;
    let holds = 0;
    const changing: number[] = [];
    let slowHold = 0;
    for (const e of list) {
      if (e.kind !== 'stop.held') continue;
      holds++;
      const hold = num(e.data.total);
      const began = e.ts - hold;
      const turn = promptAt(asks, began) ?? `none:${session}`;
      const own = noHold();
      addBy(own, e);
      const code_changing = e.data.code_changing === true;
      stops.push({ stop: String(e.data.stop), session, turn, total_ms: hold, by: own, code_changing, at: e.ts });
      const t = turns.get(turn) ?? { turn, session, total_ms: 0, by: noHold() };
      t.total_ms += hold;
      addBy(t.by, e);
      turns.set(turn, t);
      total += hold;
      addBy(by, e);
      slowHold += own.slow;
      // Measured against the fast-lane budget: a slow hold, or your time answering, isn't the lane's.
      if (code_changing) changing.push(hold - own.slow - own.question);
    }
    if (!holds) continue;
    changing.sort((a, b) => a - b);
    const p95 = nearestRank(changing, 0.95);
    sessions.push({ session, total_ms: total, by, code_changing: { stops: changing.length, p50_ms: nearestRank(changing, 0.5), p95_ms: p95, budget_ms: options.budget_ms, band: p95 !== null && p95 > options.budget_ms ? 'over' : 'inside', slow_hold_ms: slowHold } });
  }
  return { stops, turns: [...turns.values()], sessions };
}

export function budgetCost(events: RecordEvent[]) {
  return budgetCostIn(bySession(events));
}

function budgetCostIn(groups: SessionEvents) {
  const items: { check: string; claim: string; turn_started: string | null }[] = [];
  let left = 0;
  let failed_after_reply = 0;
  for (const list of groups.values()) {
    const started = new Map(list.filter((e) => e.kind === 'run.started').map((e) => [String(e.data.run), e]));
    for (const stop of list) {
      if (stop.kind !== 'stop.held' || !Array.isArray(stop.data.budget_cost)) continue;
      const claim = String(stop.data.claim);
      for (const check of stop.data.budget_cost as string[]) {
        left++;
        const failed = list.find((e) => e.kind === 'run.finished' && e.data.outcome === 'failed' && e.ts >= stop.ts && e.data.check === check && started.get(String(e.data.run))?.data.claim === claim);
        if (!failed) continue;
        failed_after_reply++;
        items.push({ check, claim, turn_started: list.find((e) => e.kind === 'user.ask' && e.data.no_model !== true && e.ts > failed.ts)?.id ?? null });
      }
    }
  }
  return { left, failed_after_reply, items };
}

export function staleRuns(events: RecordEvent[]) {
  return staleRunsIn(bySession(events));
}

function staleRunsIn(groups: SessionEvents) {
  const sessions: { session: string; count: number; within_30s: number; runs: { run: string; check: string; outdated_by: string; after_ms: number | null }[] }[] = [];
  for (const [session, list] of groups) {
    const stale = list.filter((e) => e.kind === 'run.stale');
    if (!stale.length) continue;
    const runs = stale.map((e) => {
      // A claim can span stops; the run started at its last.
      const reply = list.filter((x) => x.kind === 'stop.held' && x.data.claim === e.data.claim).at(-1);
      // The turn that made the newer claim outdated it; a claim the record doesn't hold falls to the first ask after the reply.
      const newer = list.find((x) => x.kind === 'claim.made' && `claim:${x.id}` === e.data.newer_claim);
      const after = reply ? list.filter((x) => x.kind === 'user.ask' && x.data.no_model !== true && x.ts > reply.ts) : [];
      const last = newer ? after.filter((x) => x.ts <= newer.ts).at(-1) : undefined;
      // A message typed mid-turn didn't start it: its turn began at the first ask since the last turn ended.
      const ended = last ? list.filter((x) => (x.kind === 'turn.usage' || x.kind === 'agent.stop' || x.kind === 'stop.held') && x.ts < last.ts).at(-1)?.ts ?? 0 : 0;
      const ask = last ? after.find((x) => x.ts > ended) ?? last : after[0];
      return { run: String(e.data.run), check: String(e.data.check), outdated_by: ask ? String(ask.data.from) : 'unknown', after_ms: ask && reply ? ask.ts - reply.ts : null };
    });
    sessions.push({ session, count: runs.length, within_30s: runs.filter((r) => r.after_ms !== null && r.after_ms <= WINDOW_30S).length, runs });
  }
  return { sessions };
}

/** The `reason` of a check.held place that waits in the queue for a slot (#3562): held for no loop, so no loop reading counts it. */
export const SLOT_WAIT = 'a check slot';
export const WENT_ON = 'not checked: the agent went on before this work was saved';
/**
 * A looping session's held places (#965's check.held@1): each is appended again, whole, each time it changes, so the
 * newest record for a check and snapshot stands. A place a newer snapshot took before it started is a run the loop saved.
 */
export function loopHolds(events: RecordEvent[]) {
  return loopHoldsIn(bySession(events));
}

function loopHoldsIn(groups: SessionEvents) {
  const sessions: { session: string; places_taken: number; runs_saved: number; runs_started: number; starts: { check: string; claim: string; by: string; waited_ms: number | null }[] }[] = [];
  for (const [session, list] of groups) {
    const places = new Map<string, Record<string, unknown>>();
    for (const e of list) if (e.kind === 'check.held' && e.data.reason !== SLOT_WAIT && e.data.reason !== WENT_ON) places.set(`${str(e.data.check)}\0${str(e.data.snapshot)}`, e.data);
    if (!places.size) continue;
    const taken = [...places.values()].filter((p) => p.replaced_by !== null && p.replaced_by !== undefined).length;
    const starts = [...places.values()].filter((p) => typeof p.started_at === 'number').map((p) => ({
      check: String(p.check), claim: String(p.claim), by: String(p.started_by), waited_ms: typeof p.held_at === 'number' ? (p.started_at as number) - p.held_at : null,
    }));
    sessions.push({ session, places_taken: taken, runs_saved: taken, runs_started: starts.length, starts });
  }
  return { sessions };
}

const PERSON_PROMPTS = new Set(['person', 'app']);
function slotWaits(groups: SessionEvents) {
  const waits: { person: boolean; ms: number; at: number }[] = [];
  for (const list of groups.values()) {
    const places = new Map<string, Record<string, unknown>>();
    const openedBy = new Map<string, unknown>();
    let from: unknown;
    for (const e of list) {
      if (e.kind === 'user.ask' && e.data.no_model !== true) from = e.data.from;
      const claim = str(e.data.claim) ?? (e.subject?.startsWith('claim:') ? e.subject : null);
      if (claim !== null && !openedBy.has(claim)) openedBy.set(claim, from);
      if (e.kind === 'check.held' && e.data.reason === SLOT_WAIT) places.set(`${str(e.data.check)}\0${str(e.data.snapshot)}`, e.data);
    }
    for (const data of places.values()) {
      if (typeof data.started_at !== 'number' || typeof data.held_at !== 'number') continue;
      waits.push({ person: PERSON_PROMPTS.has(String(openedBy.get(String(data.claim)))), ms: data.started_at - data.held_at, at: data.started_at });
    }
  }
  return { waits };
}

/** The keys deep-hook reports that only another agent bills by: it reports one list for every agent. */
const NOT_ITS: Record<string, RegExp> = { 'claude-code': /^OPENAI_/, codex: /^(ANTHROPIC_|CLAUDE_CODE_)/ };
export function billingMode(sessionStart: RecordEvent): 'api_key' | 'plan' | 'unknown' {
  const { billing, agent } = sessionStart.data;
  if (typeof billing !== 'object' || billing === null) return 'unknown';
  const others = NOT_ITS[String(agent)];
  const set = Object.entries(billing).filter(([key]) => !others?.test(key)).map(([, value]) => value as unknown);
  return set.includes(true) ? 'api_key' : set.length ? 'plan' : 'unknown';
}
/** A session's spend as turn.usage records it: per turn as it stands, a running total as the difference from the one before. */
interface Used { id: string; turn: string; tokens: number; input: number; cached: number; cost: Cost; ts: number; tasks: string[]; mode: ReturnType<typeof billingMode> }
const tasksOf = (ask: RecordEvent): string[] => (Array.isArray(ask.data.tasks) ? (ask.data.tasks as string[]) : []);
function usedIn(list: readonly RecordEvent[]): Used[] {
  const out: Used[] = [];
  let tasks: string[] = [];
  let last = { tokens: 0, input: 0, cached: 0, usd: 0 };
  // The mode in force when the tokens were spent: a resume can change it.
  let mode: ReturnType<typeof billingMode> = 'unknown';
  for (const e of list) {
    if (e.kind === 'session.start') mode = billingMode(e);
    // An ask naming no task, a "thanks" or a goal's next turn, works on for the one before, as the hub's claims do.
    if (e.kind === 'user.ask' && tasksOf(e).length) tasks = tasksOf(e);
    if (e.kind !== 'turn.usage') continue;
    const t = e.data.tokens as { input?: unknown; cached?: unknown; output?: unknown } | undefined;
    const input = num(t?.input);
    const cached = num(t?.cached);
    const tokens = input + cached + num(t?.output);
    // No cost at all is unpriced, never $0.
    const cost = (typeof e.data.cost === 'object' && e.data.cost !== null ? e.data.cost : { basis: 'unpriced' }) as Cost;
    if (e.data.covers === 'session') {
      const usd = 'usd' in cost ? cost.usd : 0;
      // A running total is a baseline, never new use: what a resumed thread starts from was counted already. One that
      // hasn't grown says nothing about the turn, which stays unknown rather than reading zero.
      if (tokens <= last.tokens) continue;
      out.push({ id: e.id, turn: String(e.data.turn), tokens: tokens - last.tokens, input: Math.max(0, input - last.input), cached: Math.max(0, cached - last.cached), cost: 'usd' in cost ? { ...cost, usd: Math.max(0, usd - last.usd) } : cost, ts: e.ts, tasks, mode });
      last = { tokens, input: Math.max(input, last.input), cached: Math.max(cached, last.cached), usd: Math.max(usd, last.usd) };
    } else out.push({ id: e.id, turn: String(e.data.turn), tokens, input, cached, cost, ts: e.ts, tasks, mode });
  }
  return out;
}
export function planWindowTokens(events: RecordEvent[]) {
  const sessions: { session: string; mode: 'api_key' | 'plan' | 'unknown'; tokens: number; counted: boolean }[] = [];
  let counted_tokens = 0;
  for (const [session, list] of bySession(events)) {
    const start = list.filter((e) => e.kind === 'session.start').at(-1);
    const mode = start ? billingMode(start) : 'unknown';
    const used = usedIn(list);
    const tokens = used.reduce((sum, u) => sum + u.tokens, 0);
    // Only tokens known to be on a plan count; an unknown session's are never read as using its window.
    counted_tokens += used.reduce((sum, u) => sum + (u.mode === 'plan' ? u.tokens : 0), 0);
    sessions.push({ session, mode, tokens, counted: mode === 'plan' });
  }
  return { counted_tokens, sessions };
}

/**
 * `card` is the rate card behind any estimated part: a sum with any estimate in it is an estimate, and one with any
 * lower bound in it is "at least" (#3250).
 */
interface Spend { usd: number; priced: boolean; card: string | null; complete: boolean; as_of: number; at_least?: true }
const atLeast = (cost: Cost): { at_least?: true } => (cost.basis === 'estimated' && cost.at_least === true ? { at_least: true } : {});
const addSpend = (to: Map<string, Spend>, key: string, s: Spend): void => {
  const o = to.get(key) ?? { usd: 0, priced: false, card: null, complete: true, as_of: 0 };
  to.set(key, { usd: o.usd + s.usd, priced: o.priced || s.priced, card: o.card ?? s.card, complete: o.complete && s.complete, as_of: Math.max(o.as_of, s.as_of), ...(o.at_least || s.at_least ? { at_least: true } : {}) });
};
const spendCost = (s: Spend): Cost => (!s.priced ? { basis: 'unpriced' } : s.card ? { basis: 'estimated', usd: s.usd, rate_card: s.card, ...(s.at_least ? { at_least: true } : {}) } : { basis: 'reported', usd: s.usd });
const spendReading = (subject: string, s: Spend): Reading => ({ id: 'spend.usd', subject, value: s.priced ? s.usd : null, unit: 'usd', source: RECORD, as_of: s.as_of, basis: s.priced && !s.card ? 'observed' : 'modeled', complete: s.complete, cost: spendCost(s) });

/** What one session gives: its own readings, and what is summed across sessions. */
interface Part { readings: Reading[]; slotWaits: ReturnType<typeof slotWaits>['waits']; tasks: Map<string, Spend>; plan: number; planKnown: boolean; failed: Map<string, { n: number; as_of: number }> }
function foldSession(session: string, list: RecordEvent[]): Part {
  const subject = `session:${session}`;
  const readings: Reading[] = [];
  const count = (id: string, value: number, as_of: number, unit = 'count', detail?: Record<string, unknown>[]) => readings.push({ id, subject, value, unit, source: RECORD, as_of, basis: 'observed', ...(detail?.length ? { detail } : {}) });

  const groups = new Map([[session, list]]);
  const held = heldIn(groups, { budget_ms: BUDGET_MS });
  const lastByStop = new Map<string, number>();
  const lastByTurn = new Map<string, number>();
  for (const s of held.stops) lastByStop.set(s.stop, s.at);
  for (const s of held.stops) lastByTurn.set(s.turn, Math.max(lastByTurn.get(s.turn) ?? s.at, lastByStop.get(s.stop)!));
  for (const t of held.turns) {
    const as_of = lastByTurn.get(t.turn)!;
    readings.push({ id: 'held.turn', subject: t.turn, value: t.total_ms, unit: 'ms', source: RECORD, as_of, basis: 'observed', by: t.by });
  }
  for (const s of held.stops) readings.push({ id: 'held.stop', subject: s.stop, value: s.total_ms, unit: 'ms', source: RECORD, as_of: s.at, basis: 'observed', by: s.by });
  for (const s of held.sessions) {
    const as_of = held.stops.at(-1)!.at;
    readings.push({ id: 'held.session', subject, value: s.total_ms, unit: 'ms', source: RECORD, as_of, basis: 'observed', by: s.by });
    if (s.code_changing.stops) {
      readings.push({ id: 'held.p50', subject, value: s.code_changing.p50_ms, unit: 'ms', source: RECORD, as_of, basis: 'observed' });
      readings.push({ id: 'held.p95', subject, value: s.code_changing.p95_ms, unit: 'ms', source: RECORD, as_of, basis: 'observed', band: s.code_changing.band });
    }
    if (s.code_changing.slow_hold_ms) count('held.slow', s.code_changing.slow_hold_ms, as_of, 'ms');
  }
  const cost = budgetCostIn(groups);
  const newest = list.at(-1)?.ts ?? 0;
  if (cost.left) { count('budget.left', cost.left, newest); count('budget.failed_after_reply', cost.failed_after_reply, newest, 'count', cost.items); }
  for (const s of staleRunsIn(groups).sessions) { count('stale.count', s.count, newest, 'count', s.runs); count('stale.within_30s', s.within_30s, newest); }
  for (const s of loopHoldsIn(groups).sessions) { count('loop.places_taken', s.places_taken, newest); count('loop.runs_started', s.runs_started, newest, 'count', s.starts); }

  const tasks = new Map<string, Spend>();
  const own = new Map<string, Spend>();
  const used = usedIn(list);
  const byTurn = new Map<string, { usd: number | null; cost: Cost; as_of: number; input: number; cached: number }>();
  let tokens = 0;
  let plan = 0;
  for (const u of used) {
    tokens += u.tokens;
    if (u.mode === 'plan') plan += u.tokens;
    const usd = 'usd' in u.cost ? u.cost.usd : null;
    // Two stops of one turn are one row: what the turn spent.
    const turn = byTurn.get(u.turn);
    const context = { input: (turn?.input ?? 0) + u.input, cached: (turn?.cached ?? 0) + u.cached };
    if (!turn) byTurn.set(u.turn, { usd, cost: u.cost, as_of: u.ts, ...context });
    // An unpriced part leaves the turn unpriced, and any estimated part makes it an estimate.
    else if (turn.usd === null || usd === null) byTurn.set(u.turn, { usd: null, cost: { basis: 'unpriced' }, as_of: u.ts, ...context });
    else {
      const sum = turn.usd + usd;
      const card = turn.cost.basis === 'estimated' ? turn.cost.rate_card : u.cost.basis === 'estimated' ? u.cost.rate_card : null;
      byTurn.set(u.turn, { usd: sum, cost: card ? { basis: 'estimated', usd: sum, rate_card: card, ...atLeast(turn.cost), ...atLeast(u.cost) } : { basis: 'reported', usd: sum }, as_of: u.ts, ...context });
    }
    const s: Spend = { usd: usd ?? 0, priced: usd !== null, card: u.cost.basis === 'estimated' ? u.cost.rate_card : null, complete: usd !== null, as_of: u.ts, ...atLeast(u.cost) };
    addSpend(own, subject, s);
    for (const task of u.tasks) addSpend(tasks, task, s);
  }
  for (const [turn, t] of byTurn) {
    readings.push({ id: 'cost.turn', subject: turn, value: t.usd, unit: 'usd', source: RECORD, as_of: t.as_of, basis: t.cost.basis === 'estimated' ? 'modeled' : 'observed', cost: t.cost });
    // A big context mostly billed again is outside its band: the hit rate, in percent of the context, as its reading.
    const context = t.input + t.cached;
    if (context >= CACHE_FLOOR && t.cached < CACHE_LOW_SHARE * context) readings.push({ id: 'cache.low', subject: turn, value: (t.cached / context) * 100, unit: '%', source: RECORD, as_of: t.as_of, basis: 'observed', band: 'over' });
  }
  // A turn with no usage, such as one that crashed, leaves what it sums short: the session's, and its tasks'. A turn runs
  // from its first ask to its usage: a message typed mid-turn is the same turn, a subagent's stop ends none, and an ask no
  // model read opens none. After a failed stop or a new start the next ask opens another, but usage first means the turn
  // went on, as it does across a compaction's start.
  const asks = list.filter((e) => e.kind === 'user.ask');
  const grew = new Set(used.map((u) => u.id));
  let turn: { at: number; tasks: string[]; spent: boolean; broke: boolean } | undefined;
  let named: string[] = [];
  let unknownTurns = 0;
  const close = (): void => {
    if (!turn || turn.spent) return;
    unknownTurns++;
    for (const task of turn.tasks) addSpend(tasks, task, { usd: 0, priced: false, card: null, complete: false, as_of: turn.at });
  };
  for (const e of list) {
    if (e.kind === 'session.start' || (e.kind === 'agent.stop' && typeof e.data.cause === 'string' && e.data.cause !== 'unknown')) { if (turn) turn.broke = true; }
    else if (e.kind === 'user.ask' && e.data.no_model !== true) {
      if (tasksOf(e).length) named = tasksOf(e);
      if (turn && !turn.spent && !turn.broke) continue;
      close();
      turn = { at: e.ts, tasks: named, spent: false, broke: false };
    } else if (turn && grew.has(e.id)) turn.spent = true;
  }
  close();
  if (used.length) {
    if (unknownTurns) addSpend(own, subject, { usd: 0, priced: false, card: null, complete: false, as_of: 0 });
    readings.push(spendReading(subject, own.get(subject)!));
    readings.push({ id: 'tokens.session', subject, value: tokens, unit: 'tokens', source: RECORD, as_of: used.at(-1)!.ts, basis: 'observed', complete: !unknownTurns });
  }
  const start = list.filter((e) => e.kind === 'session.start').at(-1);
  const mode = start ? billingMode(start) : 'unknown';
  if (start) readings.push({ id: 'billing.mode', subject, value: mode, unit: 'mode', source: 'deep-hook', as_of: start.ts, basis: 'observed' });

  const typed = asks.filter((a) => a.data.from === 'person' && typeof a.data.text === 'string');
  if (typed.length) {
    const as_of = typed.at(-1)!.ts;
    for (const [id, classify] of [['is_it_done', isItDone], ['rework', isRework]] as const) {
      readings.push({ id, subject, value: typed.filter((a) => classify(String(a.data.text))).length, unit: 'count', source: RECORD, as_of, basis: 'modeled', classifier: null });
    }
    let wait = 0;
    let waited = 0;
    // A main stop writes usage behind it where the agent's usage is read; a subagent's stop never does.
    const ended = used.length ? 'turn.usage' : 'agent.stop';
    let cursor = 0;
    let stop: RecordEvent | undefined;
    let before: RecordEvent | undefined;
    for (const a of typed) {
      while (cursor < list.length && list[cursor]!.ts < a.ts) {
        const e = list[cursor++]!;
        if (e.kind === ended) stop = e;
        if (e.kind === 'user.ask') before = e;
      }
      if (stop && (!before || before.ts < stop.ts)) { wait += a.ts - stop.ts; waited = a.ts; }
    }
    if (waited) count('review.wait', wait, waited, 'ms');
  }
  const failed = new Map<string, { n: number; as_of: number }>();
  for (const e of list) {
    const sig = e.kind === 'tool.after' && e.data.outcome === 'failed' ? str(e.data.signature) : null;
    if (sig) failed.set(sig, { n: (failed.get(sig)?.n ?? 0) + 1, as_of: e.ts });
  }
  // Short of a plan session's unknown turn, or of tokens no one knows the billing of.
  const planKnown = !(unknownTurns && mode === 'plan') && !used.some((u) => u.mode === 'unknown');
  return { readings, slotWaits: slotWaits(groups).waits, tasks, plan, planKnown, failed };
}

const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)]!;
/** The middle of `values`, the two middles' mean when their count is even; null with none. */
const middle = (values: number[]): number | null => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
/** One answer to a taste call (#3234): whether it took the recommended option, and each picture's time on screen and whether it was shown. */
interface TasteAnswer { accepted: boolean; seen: boolean; ms: number[]; ts: number }
/**
 * Numbers' taste calls (#3234): accepted calls whose every picture was shown and the rest, the median time a picture of
 * a seen call was on screen, and the longest run of accepted calls in a row (any other answer to a taste call ends one),
 * each run of that length with the median of its first half's pictures and of its second's, so a yes getting faster shows.
 */
function tasteReadings(answers: TasteAnswer[]): Reading[] {
  if (!answers.length) return [];
  const as_of = answers.at(-1)!.ts;
  const accepted = answers.filter((a) => a.accepted);
  const seen = accepted.filter((a) => a.seen);
  const runs: TasteAnswer[][] = [];
  let run: TasteAnswer[] = [];
  for (const a of answers) {
    if (a.accepted) run.push(a);
    else if (run.length) { runs.push(run); run = []; }
  }
  if (run.length) runs.push(run);
  const longest = Math.max(0, ...runs.map((r) => r.length));
  const halves = runs.filter((r) => r.length === longest).map((r) => ({
    calls: r.length,
    first_half_ms: middle(r.slice(0, r.length >> 1).flatMap((a) => a.ms)),
    second_half_ms: middle(r.slice((r.length + 1) >> 1).flatMap((a) => a.ms)),
  }));
  const reading = (id: string, value: number | null, unit: string, detail?: Record<string, unknown>[]): Reading => ({ id, subject: null, value, unit, source: RECORD, as_of, basis: 'observed', ...(detail ? { detail } : {}) });
  return [
    reading('taste_calls_seen', seen.length, 'count'),
    reading('taste_calls_unseen', accepted.length - seen.length, 'count'),
    reading('taste_picture_ms_median', middle(seen.flatMap((a) => a.ms)), 'ms'),
    reading('taste_calls_in_a_row', longest, 'count', halves),
  ];
}
function foldAcross(list: RecordEvent[]): Reading[] {
  const readings = new Map<string, Reading>();
  const asked = new Map<string, { kind: string; ts: number; recommended: unknown }>();
  const tastes: TasteAnswer[] = [];
  const waits = new Map<string, { ms: number[]; as_of: number }>();
  const blocked = new Map<string, number>();
  let blockedMs = 0;
  let blockedAt = 0;
  let closed = false;
  for (const e of list) {
    if (e.kind === 'reading.recorded') {
      const id = String(e.data.reading);
      // A recorded count of a classifier's is its pattern's reading of your words, modeled like the live one.
      const classified = id.endsWith(CLASSIFIED);
      readings.set(id, { id, subject: null, value: e.data.value as number, unit: String(e.data.unit), source: String(e.data.source), as_of: num(e.data.as_of), basis: classified ? 'modeled' : 'observed', ...(classified ? { classifier: null } : {}) });
    } else if (e.kind === 'ask.created') {
      // An ask's handle is its id; only a block's event names it as a subject.
      asked.set(e.subject ?? `ask:${e.id}`, { kind: String(e.data.kind), ts: e.ts, recommended: e.data.recommended });
    } else if (e.kind === 'ask.answered' && e.subject) {
      const ask = asked.get(e.subject);
      if (!ask) continue;
      if (ask.kind === 'taste') {
        // A yes is the recommended option; it was seen when the answer's record says each picture was shown (#3234).
        const pictures = Array.isArray(e.data.pictures) ? (e.data.pictures as { shown?: unknown; ms?: unknown }[]) : [];
        tastes.push({
          accepted: (e.data.option ?? e.data.answer) === ask.recommended, ts: e.ts,
          seen: pictures.length > 0 && pictures.every((p) => p.shown === true), ms: pictures.map((p) => Number(p.ms) || 0),
        });
      }
      const w = waits.get(ask.kind) ?? { ms: [], as_of: 0 };
      w.ms.push(e.ts - ask.ts);
      w.as_of = e.ts;
      waits.set(ask.kind, w);
    } else if (e.kind === 'verdict.made') {
      const claim = String(e.data.claim);
      const since = blocked.get(claim);
      if (since !== undefined) { blockedMs += e.ts - since; closed = true; blockedAt = e.ts; blocked.delete(claim); }
      if (e.data.outcome === 'BLOCKED') { blocked.set(claim, e.ts); blockedAt = e.ts; }
    }
  }
  const out = [...readings.values()];
  for (const [kind, w] of waits) out.push({ id: 'approval.wait', subject: kind, value: median(w.ms), unit: 'ms', source: RECORD, as_of: w.as_of, basis: 'observed' });
  // A claim still blocked has no end yet, so the sum is short of it.
  out.push(...tasteReadings(tastes));
  if (blockedAt) out.push({ id: 'blocked.time', subject: null, value: closed ? blockedMs : null, unit: 'ms', source: RECORD, as_of: blockedAt, basis: 'observed', complete: blocked.size === 0 });
  return out;
}

interface Folded { events: RecordEvent[]; part: Part }
export interface ReadingsState { sessions: Map<string, Folded>; across: { events: RecordEvent[]; readings: Reading[] } }

export function recompute(events: RecordEvent[]): ReadingsState {
  return update({ sessions: new Map(), across: { events: [], readings: [] } }, events);
}
/** Refolds only the sessions the new events touch. */
export function update(state: ReadingsState, events: RecordEvent[]): ReadingsState {
  const sessions = new Map(state.sessions);
  const fresh = new Map<string, RecordEvent[]>();
  const across: RecordEvent[] = [];
  for (const e of events) {
    const s = sessionOf(e);
    if (ACROSS.has(e.kind) || !s) across.push(e);
    else (fresh.get(s) ?? (fresh.set(s, []), fresh.get(s)!)).push(e);
  }
  for (const [s, added] of fresh) {
    const all = inOrder([...(sessions.get(s)?.events ?? []), ...added]);
    sessions.set(s, { events: all, part: foldSession(s, all) });
  }
  if (!across.length) return { sessions, across: state.across };
  const allAcross = inOrder([...state.across.events, ...across]);
  return { sessions, across: { events: allAcross, readings: foldAcross(allAcross) } };
}
export function readingsOf(state: ReadingsState): Reading[] {
  const out = [...state.across.readings];
  const tasks = new Map<string, Spend>();
  const failed = new Map<string, { n: number; as_of: number }>();
  let plan = 0;
  let planAt = 0;
  let planKnown = true;
  const waits = { person: { ms: [] as number[], as_of: -Infinity }, others: { ms: [] as number[], as_of: -Infinity } };
  for (const { part, events } of state.sessions.values()) {
    for (const reading of part.readings) out.push(reading);
    for (const w of part.slotWaits) {
      const group = w.person ? waits.person : waits.others;
      group.ms.push(w.ms);
      group.as_of = Math.max(group.as_of, w.at);
    }
    planKnown &&= part.planKnown;
    for (const [task, s] of part.tasks) addSpend(tasks, task, s);
    for (const [sig, f] of part.failed) { const o = failed.get(sig); failed.set(sig, { n: (o?.n ?? 0) + f.n, as_of: Math.max(o?.as_of ?? 0, f.as_of) }); }
    if (part.plan) { plan += part.plan; planAt = Math.max(planAt, events.at(-1)!.ts); }
  }
  for (const [task, s] of tasks) out.push(spendReading(task, s));
  for (const [subject, { ms, as_of }] of Object.entries(waits)) {
    if (!ms.length) continue;
    ms.sort((a, b) => a - b);
    for (const [id, p] of [['slot_wait.p50', 0.5], ['slot_wait.p95', 0.95]] as const) out.push({ id, subject, value: nearestRank(ms, p), unit: 'ms', source: RECORD, as_of, basis: 'observed' });
  }
  for (const [sig, f] of failed) out.push({ id: 'failed_calls', subject: sig, value: f.n, unit: 'count', source: RECORD, as_of: f.as_of, basis: 'observed' });
  if (planAt) out.push({ id: 'plan.tokens', subject: null, value: plan, unit: 'tokens', source: RECORD, as_of: planAt, basis: 'observed', complete: planKnown });
  return out;
}
