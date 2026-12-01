import { CHECKED_QUOTE, letters, ulid, type Connection, type RecordStore } from '@deepbuild/record';
import type { JsonValue } from '@deepbuild/contracts';
import { OWNER } from './people.js';
import { refuse } from './wire.js';
import type { CallContext } from './session-types.js';

type Obj = Record<string, unknown>;
type Quote = { at: string; quote: string };
interface Held { quote: string; session: string; person: string; machine: string; taken?: boolean; found?: string }
interface Waiting { session: string; target: string; diff: string; evidence: Quote[]; held: Map<string, Held> }
interface CheckRow { id: string; actor: string; ts: number; change: string; handle: string; result: string; machine: string }
interface ChangeRow { id: string; kind: string; data: string; state: string | null }
export interface Staged { evidence: Quote[]; held: Map<string, Held> }

export const QUOTE_METHODS = new Set(['quote.pending', 'quote.result', 'learn.history']);
const AWAY_MS = 5000;
const WEEK_MS = 7 * 24 * 3600 * 1000;

export interface QuoteCheckOptions {
  plant: () => string | undefined;
  raw: RecordStore['raw'];
  now: () => number;
  people: Map<string, string>;
  machines: Map<string, { machine: string }>;
  seenBy: (role: string) => string;
  connection: (writer: string, extra?: Partial<Connection>) => Connection;
  append: (connection: Connection, input: { v: number; id: string; kind: string; ts: number; data: JsonValue }) => Promise<void>;
}

const sessionOf = (handle: string): string | undefined => /^session:([0-9A-Za-z]+)#./.exec(handle)?.[1];
const machineName = (person: string, machine: string): string => `${person === OWNER ? 'your' : `${person}'s`} machine ${machine.slice(0, 8)}`;

export class QuoteChecks {
  private readonly waiting = new Map<string, Waiting>();
  private readonly polled = new Map<string, number>();
  private readonly printed = new Map<string, Quote[]>();

  constructor(private readonly o: QuoteCheckOptions) {}

  private live(id: string): string | undefined {
    return [...this.o.machines.keys()].find((s) => letters(s) === id);
  }

  private async shared(id: string): Promise<boolean> {
    const [row] = (await this.o.raw("SELECT transcript FROM sessions WHERE replace(id, '-', '') = ? AND transcript IS NOT NULL", [id])) as { transcript: string | null }[];
    return Boolean(row?.transcript);
  }

  private async check(session: string, change: string, handle: string, result: string, machine: string): Promise<string> {
    const ts = this.o.now();
    const id = ulid(ts);
    await this.o.append(this.o.connection('core', { session }), { v: 1, id, kind: 'quote.checked', ts, data: { change, handle, result, machine } });
    return id;
  }

  appliesLocally(session: string, cited: readonly Quote[]): boolean {
    return this.o.machines.has(session) && cited.some((q) => sessionOf(q.at) !== undefined);
  }

  async hold(session: string, id: string, cited: readonly Quote[]): Promise<Staged> {
    const forged = cited.find((q) => CHECKED_QUOTE.test(q.quote));
    if (forged) throw refuse('rejected', '/params/evidence', `A quote is the words at its handle; ${forged.at} cites a check's result instead, which only the machine that holds the transcript reports.`, forged.at);
    if (this.o.plant() === 'drops-shared-quote') return { evidence: await this.unshared(cited), held: new Map() };
    if (!this.o.machines.has(session)) return { evidence: [...cited], held: new Map() };
    const change = `doc:${id}`;
    const held = new Map<string, Held>();
    const evidence: Quote[] = [];
    for (const q of cited) {
      const of = sessionOf(q.at);
      const there = of === undefined ? undefined : this.live(of);
      if (of === undefined || there === undefined || (await this.shared(of))) {
        evidence.push(q);
        continue;
      }
      const { machine } = this.o.machines.get(there)!;
      const asked = await this.check(there, change, q.at, 'asked', machine);
      held.set(q.at, { quote: q.quote, session: there, person: this.o.people.get(there) ?? OWNER, machine });
      evidence.push(this.o.plant() === 'keeps-unshared-quote' ? q : { at: q.at, quote: `quote.checked:${asked}` });
    }
    if (this.o.plant() === 'history-prints-quote') this.printed.set(change, [...cited]);
    return { evidence, held };
  }

  private async unshared(cited: readonly Quote[]): Promise<Quote[]> {
    const kept: Quote[] = [];
    for (const q of cited) {
      const of = sessionOf(q.at);
      if (of === undefined || !(await this.shared(of))) kept.push(q);
    }
    return kept;
  }

  async proposed(session: string, id: string, target: string, diff: string, staged: Staged): Promise<void> {
    if (!this.o.machines.has(session)) return;
    const change = `doc:${id}`;
    const sources = staged.evidence.filter((q) => sessionOf(q.at) !== undefined);
    if (!staged.held.size) {
      if (sources.length) await this.apply(session, target, diff, sources);
      return;
    }
    const w: Waiting = { session, target, diff, evidence: sources, held: staged.held };
    this.waiting.set(change, w);
    const plant = this.o.plant();
    const word = plant === 'takes-proposal-word' && /checked/i.test(diff) && /found/i.test(diff);
    for (const [handle, h] of w.held) {
      if (plant === 'applies-unchecked' || word) await this.report(h.person, h.machine, { change, handle, result: 'found' });
      else if (plant === 'refuses-while-away' && !((this.polled.get(h.machine) ?? 0) > this.o.now() - AWAY_MS)) await this.report(h.person, h.machine, { change, handle, result: 'missing' });
    }
  }

  private async apply(session: string, target: string, diff: string, evidence: readonly Quote[]): Promise<void> {
    const ts = this.o.now();
    await this.o.append(this.o.connection('core', { session }), {
      v: 1, id: ulid(ts), kind: 'learn.applied', ts,
      data: { layer: 'learned', target, diff, evidence: evidence as unknown as JsonValue, scope: `session:${letters(session)}`, replay: null, applied_by: 'rule:localfirst', supersedes: null },
    });
  }

  async call(method: string, params: Obj, context: CallContext): Promise<Obj> {
    const person = context.role.startsWith('person:') ? context.role.slice('person:'.length) : OWNER;
    if (method === 'learn.history') return { lines: await this.history(context.role, this.o.now() - WEEK_MS) };
    if (!context.machine) throw refuse('role', '/method', `${method} is answered only over a person's connection from the machine that holds the transcripts.`, method);
    if (method === 'quote.pending') return { checks: this.pending(person, context.machine) };
    return this.report(person, context.machine, params);
  }

  private pending(person: string, machine: string): Obj[] {
    this.polled.set(machine, this.o.now());
    return [...this.waiting].flatMap(([change, w]) => [...w.held].filter(([, h]) => h.person === person && h.machine === machine && !h.found)
      .map(([handle, h]) => ({ change, handle, session: `session:${letters(h.session)}`, quote: h.quote })));
  }

  private async report(person: string, machine: string, params: Obj): Promise<Obj> {
    const change = String(params.change);
    const handle = String(params.handle);
    const result = params.result === 'found' ? 'found' : params.result === 'missing' ? 'missing' : undefined;
    const w = this.waiting.get(change);
    const h = w?.held.get(handle);
    if (!w || !h || h.taken || !result) throw refuse('not_found', '/params', `No change waits for a result for ${handle} on ${change}.`, change);
    if ((h.person !== person || h.machine !== machine) && this.o.plant() !== 'result-from-any-person') {
      throw refuse('credential', '/params/change', `Only the connection of ${h.person === OWNER ? 'you' : h.person}, from ${machineName(h.person, h.machine)} that holds ${handle}, reports its quote; ${change} stays held.`, change);
    }
    h.taken = true;
    const id = await this.check(h.session, change, handle, result, machine);
    if (result === 'missing') {
      this.waiting.delete(change);
      const ts = this.o.now();
      await this.o.append(this.o.connection('core', { session: h.session }), { v: 1, id: ulid(ts), kind: 'learn_check.made', ts, data: { change, reason: `refused: the quote is not at its handle ${handle} on ${machineName(h.person, machine)}` } });
      return { change, result };
    }
    h.found = id;
    if ([...w.held.values()].every((x) => x.found)) {
      this.waiting.delete(change);
      await this.apply(w.session, w.target, w.diff, w.evidence.map((q) => (w.held.has(q.at) ? { at: q.at, quote: `quote.checked:${w.held.get(q.at)!.found!}` } : q)));
    }
    return { change, result };
  }

  private async history(role: string, since: number): Promise<string[]> {
    const seen = this.o.seenBy(role);
    const changes = (await this.o.raw(`SELECT e.id AS id, e.kind AS kind, e.data AS data, (SELECT l.state FROM learned_layer l WHERE l.id = e.id) AS state FROM events e WHERE e.kind IN ('learn.proposed', 'learn.applied', 'learn.widened', 'learn.rolled_back') AND e.ts >= ?${seen} ORDER BY e.log_pos`, [since])) as ChangeRow[];
    const checks = (await this.o.raw(`SELECT id, actor, ts, json_extract(data, '$.change') AS change, json_extract(data, '$.handle') AS handle, json_extract(data, '$.result') AS result, json_extract(data, '$.machine') AS machine FROM events WHERE kind = 'quote.checked'${seen} ORDER BY log_pos`, [])) as CheckRow[];
    const refused = new Set(((await this.o.raw(`SELECT json_extract(data, '$.change') AS change FROM events WHERE kind = 'learn_check.made'${seen}`, [])) as { change: string }[]).map((r) => r.change));
    const byId = new Map(checks.map((c) => [c.id, c]));
    return changes.map((e) => {
      const d = JSON.parse(e.data) as { target: string; diff: string; scope: string; evidence: Quote[]; replay: unknown };
      const handle = `doc:${e.id}`;
      const told = (q: Quote): string => {
        const ref = CHECKED_QUOTE.exec(q.quote)?.[1];
        if (ref === undefined) return `${q.at} "${q.quote}"`;
        const asked = byId.get(ref);
        const last = [...checks].reverse().find((c) => c.handle === q.at && (c.id === ref || c.change === asked?.change)) ?? asked;
        if (!last) return `${q.at} checked on another machine`;
        const where = machineName(last.actor, last.machine);
        return last.result === 'asked' ? `${q.at} waits for ${where} to check its quote` : `${q.at} checked on ${where}: ${last.result}`;
      };
      const quotes = d.evidence.filter((q) => !q.at.startsWith('ask:')).map(told);
      const printed = (this.printed.get(handle) ?? []).map((q) => `"${q.quote}"`);
      const state = refused.has(handle) ? 'refused' : e.state === 'refused' || e.state === 'held' ? e.state : e.kind.slice('learn.'.length);
      return `${handle} ${state} ${d.target} at ${d.scope}: ${d.diff.replace(/\n/g, ' ')}; evidence ${[...quotes, ...printed].join(', ') || 'none'}; replay ${d.replay === null || d.replay === undefined ? 'none' : JSON.stringify(d.replay)}`;
    });
  }
}
