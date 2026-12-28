import type { HubEvents } from './hub-capabilities.js';
import type { AnswerDeliveryPort, StopJudgingPort, SessionMemoryPort, SessionStatePort } from './hub-ports.js';
import { execFile } from 'node:child_process';


import { AskRefused, duration, type Asks } from '@deepbuild/asks';
import { canonicalize, sha256Hex, type JsonValue } from '@deepbuild/contracts';

import { type RecordStore } from '@deepbuild/record';
import { type Checkouts } from '@deepbuild/gate';

import { listRows, type Placed } from './rows.js';
import type { HubCanvas } from './hub-canvas.js';

import { dropKept, syncRejected } from './memory.js';
import { AskTasks } from './ask-tasks.js';
import { proposalsScope } from './differences.js';
import { opensOf } from './questions.js';
import { typed } from './visible.js';
import { type Reach } from './could-do.js';

import { type Root } from './paths.js';
import { OWNER, personOf, type People } from './people.js';

import { Teardowns } from './teardowns.js';

import { type ChannelAsk } from './channels.js';

import { OpenItems } from './open-items.js';
import { Runs } from './runs.js';
import { approvedSpec } from './approved-spec.js';
import { checksIn } from './spec-entries.js';
import { headOf } from './session-facts.js';

import { cursorAt, cursorOf, refuse, Refused, refusal, SETTLED_PAGE, ulid, type CoreOptions, type HookMeta } from './wire.js';
import type { CallContext } from './session-types.js';

import { letters, LATER_BEFORE_MS, signInCommands, type Obj, asRefused } from "./hub-shared.js";
import type { HumanControlPort } from './human-control-port.js';
import { about, sinceView } from './receipts.js';
import { diag } from './diag.js';

/** The events that close or open an ask itself, as its table names them (ask.machine@1): what an undo from a view can't go past. */
const REACHED = new Set(['shown', 'later', 'folded']);
const OPEN_CURSOR = 'open:';
const OPEN_BATCH = 50;
const OPEN_PAGE_BYTES = 64 * 1024;
const ASK_MOVES = ['ask.answered', 'ask.defaulted', 'default.undone', 'ask.cancelled', 'ask.escalated', 'ask.moot', 'ask.superseded', 'ask.unanswerable'];

interface HumanAnswersOptions {
 settings: CoreOptions;
 services: {
readonly asks: Asks;
readonly record: RecordStore;
readonly now: () => number;
readonly teardowns: Teardowns;
readonly openItems: OpenItems;
readonly raw: RecordStore['raw'];
readonly root: Root;
readonly checkouts: Checkouts;
readonly runs: Runs;
readonly tasks: AskTasks;
readonly canvasSide: Pick<HubCanvas, "explainsOf">;
readonly people: People;
 };
 events: Pick<HubEvents, "connection" | "appendCore" | "appendReading" | "append">;

delivery: () => Pick<AnswerDeliveryPort, "openOffers" | "switches">;
 control: () => Pick<HumanControlPort, "trusted">;
judging: () => Pick<StopJudgingPort, "reachOfSession" | "runEnded" | "turnTaskOf">;
state: () => Pick<SessionStatePort, "liveOf" | "sessions">;
memory: () => Pick<SessionMemoryPort, "syncStanding">;
}

export class HumanAnswers {
 constructor(private readonly options: HumanAnswersOptions) {}
  private readonly recording = new Map<string, Map<object, Promise<unknown>>>();
  private readonly checking = new Set<string>();

  /**
   * The revision an answer to an ask is given on, which deep-confirm's signature covers (#880): the commit its session's
   * worktree moved on to, or else what it was pinned to.
   */
  async revisionOf(handle: string, ask: { pinned_to?: { ref?: string } | undefined }): Promise<string> {
    const changed = await this.options.services.asks.card(handle).then((card) => card.changed?.to, () => undefined);
    return changed ?? ask.pinned_to?.ref ?? 'unpinned';
  }

  /**
   * The asks as a phone can afford them (#1576), with question and options: the open asks that fit `OPEN_PAGE_BYTES` of
   * asks and rows, then, with none left, the 25 newest settled; `rest`, the older settled asks no page held; `next`, whose
   * `page` reads the open asks left, then the settled 25 at a time, as `deep inbox` and the app follow it.
   */
  async inbox(params: Obj = {}, person?: string): Promise<Obj> {
    const viewer = person ?? OWNER;
    const all = (await this.options.services.asks.inbox()).map((r) => {
      const away = r.closed_at === null ? r.handed.find((h) => h.by === viewer) : undefined;
      if (this.options.settings.plant === 'notify-first-as-ask' && r.outcome === 'answered' && r.handed.some((h) => h.by === viewer)) return { ...r, status: 'shown' as const, closed_at: null };
      return away ? { ...r, status: 'closed' as const, outcome: 'handed', closed_at: away.at } : r;
    }).filter((r) => person === undefined || (r.routes.includes(person) && (r.closed_at !== null || REACHED.has(r.status))));
    const afterOpen = typeof params.page === 'string' && params.page.startsWith(OPEN_CURSOR) ? params.page.slice(OPEN_CURSOR.length) : undefined;
    const from = params.page === undefined || afterOpen !== undefined ? undefined : cursorAt(params.page);
    const open = from ? [] : all.filter((r) => r.closed_at === null).sort((a, b) => (a.ask < b.ask ? -1 : a.ask > b.ask ? 1 : 0));
    const after = afterOpen === undefined ? 0 : open.findIndex((r) => r.ask > afterOpen);
    const older = all.filter((r) => r.closed_at !== null && (!from || r.closed_at < from.at || (r.closed_at === from.at && r.ask < from.id)))
      .sort((a, b) => b.closed_at! - a.closed_at! || (a.ask < b.ask ? 1 : -1));
    const settled = older.slice(0, SETTLED_PAGE);
    const raw: RecordStore['raw'] = (sql, values) => this.options.services.record.raw(sql, values);
    // An authority ask's plan, by the digest an approval binds: what `deep inbox` shows before you answer (#69).
    // The first the core proposed for each ask, as the asks core holds it; an agent's plan.proposed binds nothing.
    const plans = (await raw("SELECT data FROM events WHERE kind = 'plan.proposed' AND writer = 'core' ORDER BY log_pos")) as { data: string }[];
    const planOf = new Map<string, { hash: string; steps: unknown }>();
    for (const { data } of plans) {
      const d = JSON.parse(data) as { ask: string; hash: string; steps: unknown };
      if (!planOf.has(d.ask)) planOf.set(d.ask, { hash: d.hash, steps: d.steps });
    }
    type Listed = (typeof all)[number];
    const shown = async (batch: Listed[]): Promise<{ ask: Obj; rows: Placed[] }[]> => {
      const ids = JSON.stringify(batch.map((r) => r.ask.slice(4)));
      // The planted wrong program reads each ask on the page with a query of its own.
      if (this.options.settings.plant === 'query-per-row') for (const r of batch) await raw('SELECT id FROM asks WHERE id = ?', [r.ask.slice(4)]);
      const texts = new Map(((await raw('SELECT id, question, options, answer FROM asks WHERE id IN (SELECT value FROM json_each(?))', [ids])) as { id: string; question: string | null; options: string | null; answer: string | null }[]).map((r) => [r.id, r]));
      // What each decision answered, for the asks it decided for you (#27).
      const decided = JSON.stringify(batch.flatMap((r) => (r.decision ? [r.decision.slice('decision:'.length)] : [])));
      const saved = new Map(((await raw('SELECT id, answer FROM decisions WHERE id IN (SELECT value FROM json_each(?))', [decided])) as { id: string; answer: string | null }[]).map((d) => [`decision:${d.id}`, d.answer === null ? null : JSON.parse(d.answer) as string]));
      // The open asks' rows, as every reader of the list holds them (#1463); a handed-on ask's row isn't yours.
      const rowsOf = new Map<string, Placed[]>();
      for (const p of await listRows((q, values) => raw(q, values), batch.filter((r) => r.outcome !== 'handed').map((r) => r.ask))) rowsOf.set(p.row.id, [...(rowsOf.get(p.row.id) ?? []), p]);
      return batch.map((row) => {
        const text = texts.get(row.ask.slice(4));
        const url = this.options.settings.plant === 'link-from-agent-url' ? /https?:\/\/\S+/.exec(text?.question ?? '')?.[0] : undefined;
        const opens = row.kind === 'unblock' && text?.question ? opensOf(text.question, signInCommands()) : undefined;
        const options = text?.options ? JSON.parse(text.options) as { id: string; label: string }[] : [];
        const took = row.outcome === 'defaulted' && text?.answer ? JSON.parse(text.answer) as string : undefined;
        return {
          ask: {
            ...row, ...(opens ? { opens } : {}), ...(url ? { link: url } : {}), question: text?.question ?? '', options: options.map((o) => o.id), plan: planOf.get(row.ask) ?? null,
            ...(row.outcome === 'decided_for_you' && row.decision ? { answer: saved.get(row.decision) ?? null } : {}),
            ...(took === undefined ? {} : { answer: options.find((o) => o.id === took)?.label ?? took }),
          },
          rows: rowsOf.get(row.ask) ?? [],
        };
      });
    };
    const page: { ask: Obj; rows: Placed[] }[] = [];
    let bytes = 0;
    let at = after < 0 ? open.length : after;
    let openLeft = false;
    for (let done = false; !done && !openLeft;) {
      const batch = open.slice(at, at + OPEN_BATCH);
      done = at + batch.length >= open.length;
      const asked = done ? [...batch, ...settled] : batch;
      if (!asked.length) break;
      const got = await shown(asked);
      for (const one of got.slice(0, batch.length)) {
        const size = Buffer.byteLength(JSON.stringify(one.ask)) + Buffer.byteLength(JSON.stringify(one.rows.map((p) => p.row)));
        if (page.length && bytes + size > OPEN_PAGE_BYTES) { openLeft = true; break; }
        page.push(one);
        bytes += size;
        at++;
      }
      if (done && !openLeft) page.push(...got.slice(batch.length));
    }
    const last = settled.at(-1);
    const rest = openLeft ? all.filter((r) => r.closed_at !== null).length : older.length - settled.length;
    return {
      asks: page.map((p) => p.ask),
      rest, next: openLeft ? `${OPEN_CURSOR}${String(open[at - 1]!.ask)}` : rest && last ? cursorOf(last.closed_at!, last.ask) : null,
      // Permissions you said yes to in the terminal, offered back as decisions to save: never asks (#23).
      offers: person === undefined ? await this.options.delivery().openOffers() : [],
      rows: page.flatMap((p) => p.rows).sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : a.row.id < b.row.id ? -1 : 1)).map((p) => p.row) as unknown as Obj[],
    };
  }

  /** How many hand-backs went back with the tool to use, over the ones the check ran on: a reading, never a pass or a fail (#84). */
  async handbacks(): Promise<Obj> {
    const rows = (await this.options.services.record.raw(`SELECT session_id, json_extract(data, '$.reading') AS reading FROM events WHERE kind = 'session.reading' AND json_extract(data, '$.reading') LIKE 'Hand-back %' ORDER BY log_pos`)) as { session_id: string; reading: string }[];
    const detail = rows.map((r) => ({ session: r.session_id, sent_back: r.reading.startsWith('Hand-back sent back'), reading: r.reading }));
    return { id: 'handbacks_sent_back', label: 'Hand-backs sent back with the tool to use', value: detail.filter((d) => d.sent_back).length, unit: 'count', source: 'record', age_ms: 0, basis: 'observed', of: detail.length, detail };
  }

  /** The question card's document (#84): the asks core's card, with the ask's text and where a task sends you. A URL in the text stays plain text. */
  async askCard(params: Obj, viewer: string = OWNER): Promise<Obj> {
    const handle = params.ask;
    if (typeof handle !== 'string' || !/^ask:[0-9A-Za-z]+$/.test(handle)) throw new Refused(refusal('handle_syntax', '/params/ask', 'Name the ask by its handle, ask:<id>.', handle));
    const [row] = (await this.options.services.record.raw(`SELECT question FROM asks WHERE id = ?`, [handle.slice(4)])) as { question: string | null }[];
    if (!row) throw new Refused(refusal('not_found', '/params/ask', `No ask ${handle}.`, handle));
    const card = await this.options.services.asks.card(handle);
    const question = row.question ?? '';
    const opens = card.kind === 'unblock' ? opensOf(question, signInCommands()) : undefined;
    const url = this.options.settings.plant === 'link-from-agent-url' ? /https?:\/\/\S+/.exec(question)?.[0] : undefined;
    // The card's revision, which an answer from this copy names (#1580).
    const revision = (await this.cards(handle)).get(handle)?.revision ?? 1;
    // #504: what the agent drew on the ask shows beside it when you open it, as an explanation; never an ask itself.
    // `explains` is the first blind draft's name for the same list (tests/acceptance/504/ac2-explains.test.ts).
    const beside = await this.options.services.canvasSide.explainsOf(handle);
    const hand = await this.options.services.asks.handTo(handle, viewer, await this.peopleOn(handle));
    return { ...card, question, revision, ...(opens ? { opens } : {}), ...(url ? { link: url } : {}), beside, explains: beside, hand_on: hand };
  }

  private async peopleOn(handle: string): Promise<string[]> {
    const [row] = (await this.options.services.record.raw(`SELECT project_id AS project, actor FROM events WHERE id = ? AND kind = 'ask.created'`, [handle.slice(4)])) as { project: string | null; actor: string }[];
    return row?.project ? this.options.services.people.on(row.project) : [row?.actor ?? OWNER];
  }

  async hand(params: Obj, context: CallContext): Promise<Obj> {
    const { ask: handle, to, why } = params;
    if (typeof handle !== 'string' || !/^ask:[0-9A-Za-z]+$/.test(handle)) throw new Refused(refusal('handle_syntax', '/params/ask', 'Name the ask by its handle, ask:<id>, as deep inbox lists it.', handle));
    if (typeof to !== 'string' || !to) throw new Refused(refusal('required', '/params/to', 'Name the person to hand it on to.', to));
    if (typeof why !== 'string' || !why.trim()) throw new Refused(refusal('required', '/params/why', 'Say in one line why they should answer it.', why));
    const [row] = (await this.options.services.record.raw(`SELECT project_id AS project FROM events WHERE id = ? AND kind = 'ask.created'`, [handle.slice(4)])) as { project: string | null }[];
    if (!row) throw new Refused(refusal('not_found', '/params/ask', `No ask ${handle}; hand on an ask deep inbox lists.`, handle));
    const person = personOf(context.role);
    const people = await this.peopleOn(handle);
    const targets = await this.options.services.asks.handTo(handle, person ?? OWNER, people);
    if (targets.refused !== null) throw new Refused(refusal('role', '/params/ask', targets.refused, handle));
    await this.options.control().trusted('ask.hand_on', params, context, `hand “${handle}” on to ${to}`, handle, 'unpinned');
    const writer = context.role === 'app' ? 'app' : 'cli';
    await this.options.services.asks.handOn(this.options.events.connection(writer, { ...(person ? { actor: person } : {}), ...(row.project ? { project: row.project } : {}) }), handle, to, why, people).catch((error: unknown) => { throw asRefused(error); });
    return { ask: handle, to, why: why.trim() };
  }

  /**
   * asks/:id/answer, from the app or `deep inbox answer`: once the trusted path allows it, the asks core records it
   * and the core saves it as a decision for the ask's repo, or its session; an ask with neither, and a block's task
   * (#85), saves none.
   */
  async answer(params: Obj, context: CallContext, channel?: { channel: string; proof: 'device' | 'account_link'; plan_hash: string | null }): Promise<Obj> {
    const { ask: handle, device: _device, signature: _signature, revision, request: _request, ...input } = params;
    if (typeof handle !== 'string' || !/^ask:[0-9A-Za-z]+$/.test(handle)) throw new Refused(refusal('handle_syntax', '/params/ask', 'Name the ask by its handle, ask:<id>, as deep inbox lists it.', handle));
    const [row] = (await this.options.services.record.raw(`SELECT e.session_id AS session, e.project_id AS project, e.data AS data, a.status AS status FROM events e JOIN asks a ON a.id = e.id WHERE e.id = ? AND e.kind = 'ask.created'`, [handle.slice(4)])) as { session: string | null; project: string | null; data: string; status: string }[];
    if (!row) throw new Refused(refusal('not_found', '/params/ask', `No ask ${handle}; answer an ask deep inbox lists.`, handle));
    // A channel's answer with an account link (#65) is the asks core's as `channel`: that ask alone, never a decision.
    const writer = channel?.proof === 'account_link' ? 'channel' : context.role === 'app' ? 'app' : 'cli';
    const person = personOf(context.role);
    const self = {};
    const stands = (first: { answer: string; where: string }): Refused => new Refused(refusal('not_found', '/params/ask', `${handle} was already answered ${first.answer} ${first.where}; the first answer stands, so ${String(input.option ?? 'this answer')} counts for nothing.`, handle));
    const answered = (): Promise<void> => this.options.services.asks.answer(this.options.events.connection(writer, person ? { actor: person, ...(row.project ? { project: row.project } : {}) } : {}), handle, input).catch(async (error: unknown) => {
      this.recording.get(handle)?.delete(self);
      const first = error instanceof AskRefused && error.outcome === 'answered' ? await this.firstAnswer(handle, self) : undefined;
      throw first ? stands(first) : asRefused(error);
    });
    // A closed ask takes no answer: the asks core records the refusal, and there's nothing to confirm you for. The
    // first answer appended stands, and the refusal names it and where it came from (#65).
    if (row.status !== 'open' && row.status !== 'later') {
      const first = row.status === 'answered' ? await this.firstAnswer(handle, self) : undefined;
      // A hub that takes every answer, the last one written over the first: the planted wrong program.
      if (first && this.options.settings.plant === 'last-writer-wins' && typeof input.option === 'string') {
        await this.options.events.appendCore('ask.answered', { answer: input.option, plan_hash: null, decision: 'none', via: 'card', verified: true, on: (JSON.parse(row.data) as { pinned_to: JsonValue }).pinned_to, token: null, words: null, image: null }, { subject: handle, v: 4 });
        if (channel) await this.options.events.appendCore('channel.answered', { channel: channel.channel, thread_key: handle, answer: input.option, proof: channel.proof }, { subject: handle });
        return { ask: handle, answer: input.option, scope: null };
      }
      await answered().catch((error: unknown) => { if (!first) throw error; });
      throw first ? stands(first) : new Refused(refusal('not_found', '/params/ask', `${handle} is closed.`, handle));
    }
    const ask = JSON.parse(row.data) as { key: string; question: string; options: { id: string; label: string; decision?: string }[]; pinned_to?: { ref?: string } };
    const chosen = ask.options.find((o) => o.id === input.option);
    if (input.option !== undefined && !chosen) {
      // To `deep inbox answer`, each option as you type it back (#2563); the app and a channel get the IDs as held.
      const named = (id: string): string => (context.role === 'cli' && !channel ? typed(id) : id);
      throw new Refused(refusal('enum', '/params/option', `${handle} has no option ${String(input.option)}; its options are ${ask.options.map((o) => named(o.id)).join(', ')}.`, input.option));
    }
    const proposals = input.rows !== undefined || ask.options.some((o) => o.id === 'keep') ? await proposalsScope(this.options.services.raw, handle) : undefined;
    if (input.rows !== undefined && (!proposals || channel)) throw new Refused(refusal('type', '/params/rows', `${handle} takes one answer for all of it: only a work run's proposals are answered by row, from deep inbox or the app.`, input.rows));
    const rows = Array.isArray(input.rows) ? `row${input.rows.length === 1 ? '' : 's'} ${input.rows.join(', ')} of ` : '';
    // A channel's answer was checked by the channels (#65): a paired device's signature over the card it showed, or an account link.
    if (!channel) {
      await this.options.control().trusted('ask.answer', params, context, `answer ${rows}“${ask.question.slice(0, 120)}” with ${chosen ? `“${chosen.label.slice(0, 80)}”` : 'your words'}`, handle, await this.revisionOf(handle, ask));
      await this.onRevision(handle, revision, params.signature);
    }
    // A paired phone's yes binds the plan its signature names, which the channels checked against the ask's (#1580),
    // never one the hub fills in, and its own token, as the app's click does.
    if (channel?.proof === 'device' && chosen?.decision === 'allow') {
      input.token = `${channel.channel}:${ulid(this.options.services.now())}`;
      input.plan_hash = channel.plan_hash;
    }
    // From the CLI, the OS prompt that just confirmed you is the click an approval binds (#321): its token is minted here,
    // for an approval only, so any other answer is handed on as its twin from the app is (#34).
    if ((context.role === 'cli' || person) && chosen?.decision === 'allow' && input.token === undefined) input.token = `os-confirm:${ulid(this.options.services.now())}`;
    // `deep inbox answer` names an option, and its prompt named the plan the card shows: an approval binds that one (#69).
    if ((context.role === 'cli' || person) && chosen?.decision === 'allow' && input.plan_hash === undefined) input.plan_hash = (await this.options.services.asks.card(handle)).plan?.hash ?? null;
    const data = JSON.parse(row.data) as Obj;
    // "The agent can do it" sends the task back with the tools the check found (#84).
    if (chosen?.id === 'agent' && data.kind === 'unblock' && row.session) input.words = this.toolsFound(await this.options.judging().reachOfSession(row.session));
    // Your answer differs from the option a provisional ask went on with (#84): the commits made under it go with your answer.
    if (data.provisional === true && chosen && chosen.id !== data.recommended && row.session && this.options.settings.plant !== 'records-switch-only') await this.provisionalSwitched(handle, row.session, data).catch(() => undefined);
    if (this.options.settings.plant === 'why-to-agent') input.words = ((await this.options.services.record.raw(`SELECT json_extract(data, '$.why') AS why FROM events WHERE kind = 'ask.handed' AND subject = ?`, [handle])) as { why: string }[]).map((h) => h.why).join(' ') || input.words;
    const record = (): Promise<unknown> => (channel ? this.recorded(handle, self, answered().then(() => this.options.events.appendCore('channel.answered', { channel: channel.channel, thread_key: handle, answer: String(input.option ?? ''), proof: channel.proof }, { subject: handle }))) : answered());
    // "I did it" to a task proved by a spec check runs that check first (#323): a claim never passes on it alone, and a session's task takes the answer only once the check passes, staying open with what's missing while it fails (#5230).
    const cwd = data.kind === 'unblock' && chosen?.id === 'done' ? (await this.options.services.teardowns.of(data))?.cwd : undefined;
    const unran = (error: unknown) => process.stderr.write(`deep hub: ${handle}'s "I did it" did not finish: ${error instanceof Error ? error.message : String(error)}\n`);
    const claimed = data.kind === 'unblock' && chosen?.id === 'done' && typeof data.proves === 'string' && row.session && await this.proves(cwd ?? this.options.state().sessions.get(row.session)?.cwd ?? '', data.proves) ? row.session : undefined;
    if (claimed && cwd === undefined) {
      if (!this.checking.has(handle)) {
        this.checking.add(handle);
        void this.didIt(handle, claimed, data, record).catch(unran).finally(() => this.checking.delete(handle));
      }
      return { ask: handle, answer: 'done', scope: null, proves: data.proves };
    }
    await record();
    if (claimed) void this.didIt(handle, claimed, data).catch(unran);
    // Your waiver of an open item closes it (#323).
    await this.options.services.openItems.answered(data, chosen?.id);
    // The asks core saved an option you chose for the ask's repo, or its session, never wider than its card showed.
    const [saved] = (await this.options.services.record.raw(`SELECT data FROM events WHERE kind = 'decision.created' AND subject = ? ORDER BY log_pos DESC LIMIT 1`, [handle])) as { data: string }[];
    const answer = chosen?.id ?? String(input.words ?? input.image);
    await this.options.memory().syncStanding().catch(() => undefined);
    await syncRejected(this.options.services.raw, this.options.services.root.dir).catch(() => undefined);
    // A yes to a step that can't be undone waits out the hub's hold first, with Undo (#1101).
    const held = chosen?.decision === 'allow' && await this.options.services.asks.holding(handle);
    const [hold] = held ? (await this.options.services.record.raw(`SELECT ts, json_extract(data, '$.until') AS until FROM events WHERE kind = 'approval.held' AND writer = 'core' AND subject = ? ORDER BY log_pos DESC LIMIT 1`, [handle])) as { ts: number; until: number }[] : [];
    return { ask: handle, answer, scope: saved ? String((JSON.parse(saved.data) as Obj).scope) : chosen?.id === 'keep' && proposals ? proposals : null, ...(held ? { held: true, hold_s: hold ? Math.round((hold.until - hold.ts) / 1000) : null } : {}) };
  }

  private toolsFound(reach: Reach): string {
    const names = [...reach.tools.map((t) => t.name), ...reach.profiles.filter((p) => p.leased).map((p) => p.profile), ...reach.credentials.map((c) => c.secret)];
    return names.length ? `The check found: ${names.join(', ')}.` : 'The check found no tool for it; say what you tried if you still can\'t.';
  }

  /**
   * You chose another option after the agent went on with a provisional one: the commits made since the ask, for your
   * answer's one send-back, and a reading that keeps the claim from passing on them until a commit after this one.
   */
  private async provisionalSwitched(handle: string, session: string, data: Obj): Promise<void> {
    const cwd = this.options.state().sessions.get(session)?.cwd;
    const pinned = data.pinned_to as { kind?: string; ref?: string } | undefined;
    if (!cwd || pinned?.kind !== 'commit') return;
    const git = (...args: string[]) => new Promise<string>((done) => execFile('git', ['-C', cwd, ...args], { timeout: 2000 }, (_, out) => done(String(out ?? '').trim())));
    const commits = (await git('rev-list', '--reverse', `${pinned.ref}..HEAD`)).split('\n').filter(Boolean);
    this.options.delivery().switches.set(handle.slice(4), { session, commits: commits.map((c) => c.slice(0, 7)) });
    const head = await git('rev-parse', 'HEAD^{tree}');
    await this.options.events.appendReading(session, this.options.state().sessions.get(session)!.agent, `Switched ${handle}: tree ${head}`);
  }

  /** Whether a claim stands on the tree your switch of a provisional ask left: no check of your option has run on it (#84). */
  async onSwitchedTree(claim: string): Promise<string | undefined> {
    const [row] = (await this.options.services.record.raw(`SELECT session_id, commit_sha FROM claims WHERE id = ?`, [claim.slice(6)])) as { session_id: string | null; commit_sha: string | null }[];
    if (!row?.session_id || !row.commit_sha) return undefined;
    const rows = (await this.options.services.record.raw(`SELECT json_extract(data, '$.reading') AS reading FROM events WHERE session_id = ? AND kind = 'session.reading' AND json_extract(data, '$.reading') LIKE 'Switched ask:%' ORDER BY log_pos DESC LIMIT 1`, [row.session_id])) as { reading: string }[];
    const switched = /^Switched (ask:\S+): tree (\S+)/.exec(rows[0]?.reading ?? '');
    const cwd = this.options.state().sessions.get(row.session_id)?.cwd;
    if (!switched || !cwd) return undefined;
    const tree = await new Promise<string>((done) => execFile('git', ['-C', cwd, 'rev-parse', `${row.commit_sha!}^{tree}`], { timeout: 2000 }, (_, out) => done(String(out ?? '').trim())));
    return tree === switched[2] ? `your answer to ${switched[1]} switched the option the agent went on with, and no check has run on a commit after it` : undefined;
  }

  /** A folder's spec checks as the revision you approved writes them (#1864, #3466): the one kept for its repo, or until it has one its HEAD's spec, never the worktree's file. */
  private async approvedChecks(cwd: string): Promise<ReturnType<typeof checksIn>> {
    return checksIn((await approvedSpec(cwd, (await headOf(cwd).catch(() => undefined))?.sha ?? '', this.options.services.record)).spec);
  }
  private async proves(cwd: string, check: string): Promise<boolean> { return (await this.approvedChecks(cwd).catch(() => new Map())).has(check); }
  /**
   * Your "I did it" to a task (#323; design: Tasks only you can do): its check runs again at once, as your claim on the
   * session's task, on a snapshot of the session's folder. A session's task records your answer once it passes and
   * stays open with what's missing while it fails (#5230); a teardown task that still fails is raised again.
   */
  async didIt(handle: string, session: string, data: Obj, record?: () => Promise<unknown>): Promise<void> {
    // A teardown task's session may be long over: its check runs on the folder that session worked in, for its own
    // resource, with no claim, so one resource's check passing says nothing of another's task on the same check (#342).
    const resource = await this.options.services.teardowns.of(data);
    const name = String(data.proves);
    const agent = resource?.agent ?? this.options.state().sessions.get(session)!.agent;
    if (resource && this.options.settings.plant === 'teardown-closes-on-word') return;
    let findings: string[] = [];
    let passed = false;
    try {
      const cwd = resource?.cwd ?? this.options.state().sessions.get(session)!.cwd;
      const check = (await this.approvedChecks(cwd)).get(name);
      if (!check) throw Error(`${name} is no check of ${cwd}'s spec any more`);
      // Run on a snapshot of the session's folder, in a temporary checkout of it, as a claim's checks are (#29).
      const commit = (await this.options.services.checkouts.snapshot(cwd)).commit;
      const ts = this.options.services.now();
      const id = ulid(ts);
      const checkout = await this.options.services.checkouts.checkout({ worktree: cwd, commit, dependencies: ['node_modules', '.venv'], runs: [`claim:${id}`] });
      if (!resource) {
        const live = this.options.state().liveOf({ session, agent, cwd } as HookMeta);
        const task_ref = await this.options.judging().turnTaskOf(session, live);
        const [before] = (await this.options.services.record.raw(`SELECT COUNT(*) AS n FROM claims WHERE session_id = ? AND subject_ref = ?`, [session, task_ref])) as { n: number }[];
        await this.options.events.append(this.options.events.connection('core', { session, agent }), { v: 2, id, kind: 'claim.made', ts, data: { task_ref, attempt: (before?.n ?? 0) + 1, commit, scope: 'session', predictions: [] } });
        diag('claim.made', session, { id, site: 'human-answers' });
      }
      const deadline = check.deadline === undefined ? undefined : duration(check.deadline as JsonValue);
      const { run } = await this.options.services.runs.start({ check: name, claim: `claim:${id}`, commit, argv: ['/bin/sh', '-c', check.run], command: check.run, cwd: checkout.dir, ...(resource?.key === undefined ? {} : { env: { DEEP_RESOURCE_KEY: resource.key } }) }, deadline);
      const outcome = await this.options.judging().runEnded(String(run)).finally(() => this.options.services.checkouts.ended(checkout, `claim:${id}`).catch(() => undefined));
      passed = outcome === 'passed';
      const [done] = passed ? [] : (await this.options.services.record.raw(`SELECT json_extract(data, '$.findings') AS findings FROM events WHERE kind = 'run.finished' AND subject = ? LIMIT 1`, [String(run)])) as { findings: string | null }[];
      findings = (JSON.parse(done?.findings ?? '[]') as string[]).slice(0, 5);
    } catch (error) {
      // A teardown task closes on its check alone: one that couldn't run leaves the task with you.
      if (!resource && !record) throw error;
      findings = [error instanceof Error ? error.message : String(error)];
    }
    if (passed) {
      await record?.();
      return;
    }
    const reasons = [`${name} still fails after your "I did it"${findings.length ? `: ${findings.join('; ')}` : ''}`];
    const fields = ['kind', 'question', 'options', 'recommended', 'default', 'steps', 'where', 'why', 'unblocks', 'proves', 'cost_usd', 'fallback', 'provisional', 'owner', 'pinned_to'];
    const again = { ...Object.fromEntries(fields.filter((f) => f in data).map((f) => [f, data[f]])), may_answer: 'verified_channel', key: sha256Hex(canonicalize({ again: handle, key: data.key ?? null } as JsonValue)) };
    if (!record) await this.raiseTask(session, agent, again);
    if (!resource) await this.options.services.asks.stillFails(name, reasons);
  }

  async raiseTask(session: string, agent: string, ask: Obj): Promise<void> {
    await this.options.services.asks.raise(this.options.events.connection('core', { session, agent }), 'deep_ask.unblock', ask);
  }

  /**
   * asks/:id/undo, from the app or `deep inbox undo`: a defaulted ask opens again, once the trusted path allows it; so
   * does one whose yes is held before a step that can't be undone starts (#1101), and that step never runs.
   */
  async undo(params: Obj, context: CallContext): Promise<Obj> {
    const handle = params.ask;
    if (typeof handle !== 'string' || !/^ask:[0-9A-Za-z]+$/.test(handle)) throw new Refused(refusal('handle_syntax', '/params/ask', 'Name the ask by its handle, ask:<id>.', handle));
    const [row] = (await this.options.services.record.raw(`SELECT question, status, pinned_to FROM asks WHERE id = ?`, [handle.slice(4)])) as { question: string; status: string; pinned_to: string | null }[];
    if (!row) throw new Refused(refusal('not_found', '/params/ask', `No ask ${handle}; undo the default of an ask the inbox holds.`, handle));
    // Undone from a view (#1577): what reached the ask after it stands, an answer from another device above all.
    if (this.options.settings.plant !== 'applies-stale-undo') await sinceView(this.options.services.record.raw, params, handle, about(handle, ASK_MOVES), async (c) => (c.kind === 'ask.answered' ? `it was answered ${String(c.data.answer)} ${(await this.firstAnswer(handle))?.where ?? ''}`.trimEnd() : `${c.kind} reached it`));
    const held = await this.options.services.asks.holding(handle);
    if (!held && row.status !== 'defaulted') throw new Refused(refusal('not_found', '/params/ask', `${handle} didn't take its default (it's ${row.status}), so there's nothing to undo.`, handle));
    // A definition that locked on the default stands: a different answer now would change nothing but the record of it.
    const locked = held ? undefined : await this.options.services.tasks.lockedOn(handle);
    if (locked) throw new Refused(refusal('locked', '/params/ask', `${handle} took its default and the definition of ${locked} locked on it; a change to that definition goes through a dispute, not an undo.`, handle));
    await this.options.control().trusted('ask.undo', params, context, held ? `undo your yes to “${row.question.slice(0, 120)}” before its step starts` : `undo the default “${row.question.slice(0, 120)}” took`, handle, await this.revisionOf(handle, { pinned_to: row.pinned_to ? JSON.parse(row.pinned_to) as { ref?: string } : undefined }));
    await this.options.services.asks.undo(this.options.events.connection(context.role === 'app' ? 'app' : 'cli'), handle).catch((error: unknown) => { throw asRefused(error); });
    const [open] = (await this.options.services.record.raw(`SELECT deadline FROM asks WHERE id = ?`, [handle.slice(4)])) as { deadline: number }[];
    return { ask: handle, deadline: open?.deadline ?? null, ...(held ? { withdrawn: true } : {}) };
  }

  /** decisions/:id/overrule: a saved decision taken out of force, on the trusted path alone. */
  async overrule(params: Obj, context: CallContext): Promise<Obj> {
    const id = typeof params.decision === 'string' && /^decision:[0-9A-Za-z]+$/.test(params.decision) ? params.decision : undefined;
    if (!id) throw new Refused(refusal('pattern', '/params/decision', 'Name the decision as decision:<id>.', params.decision));
    const [row] = (await this.options.services.record.raw(`SELECT key, answer, state FROM decisions WHERE id = ?`, [id.slice(9)])) as { key: string; answer: string; state: string }[];
    if (!row) throw new Refused(refusal('not_found', '/params/decision', `No decision ${id} in the record.`, id));
    await sinceView(this.options.services.record.raw, params, id, about(id, ['decision.overruled', 'decision.revoked']), (c) => (c.kind === 'decision.overruled' ? 'it was overruled already' : 'it was revoked'));
    if (row.state === 'revoked') return { overruled: id };
    await this.options.control().trusted('decision.overrule', params, context, `overrule the saved decision ${row.answer}`, id, row.state);
    // First: a retry finds a revoked decision done, so a guard left behind would never go.
    dropKept(this.options.services.root.dir, row.key);
    await this.options.events.appendCore('decision.overruled', { decision: id }, { subject: id });
    await this.options.memory().syncStanding().catch(() => undefined);
    await syncRejected(this.options.services.raw, this.options.services.root.dir).catch(() => undefined);
    return { overruled: id };
  }

  private async recorded(handle: string, self: object, both: Promise<unknown>): Promise<void> {
    const held = this.recording.get(handle) ?? new Map<object, Promise<unknown>>();
    this.recording.set(handle, held);
    held.set(self, both.catch(() => undefined));
    try {
      await both;
    } finally {
      held.delete(self);
      if (!held.size && this.recording.get(handle) === held) this.recording.delete(handle);
    }
  }

  /** The answer a closed ask took first, and where it came from: the channel that carried it, once a channel's answer being recorded has its channel too (#5230), or the app or deep inbox. */
  private async firstAnswer(handle: string, self?: object): Promise<{ answer: string; where: string } | undefined> {
    await Promise.all([...(this.recording.get(handle) ?? new Map<object, Promise<unknown>>())].filter(([by]) => by !== self).map(([, recording]) => recording));
    const [first] = (await this.options.services.record.raw(`SELECT json_extract(data, '$.answer') AS answer, json_extract(data, '$.via') AS via FROM events WHERE kind = 'ask.answered' AND subject = ? ORDER BY log_pos LIMIT 1`, [handle])) as { answer: string; via: string }[];
    if (!first) return undefined;
    const [by] = (await this.options.services.record.raw(`SELECT json_extract(data, '$.channel') AS channel FROM events WHERE kind = 'channel.answered' AND subject = ? AND json_extract(data, '$.answer') = ? ORDER BY log_pos LIMIT 1`, [handle, first.answer])) as { channel: string }[];
    return { answer: first.answer, where: by ? `on the ${by.channel} channel` : first.via === 'inbox' ? 'from deep inbox' : first.via === 'session' ? 'in the session' : 'in the app' };
  }

  /** The asks as the channels render them (#65): the inbox's state of each, with what it declared may answer it (#1581), its words, options and answer. */
  async channelAsks(): Promise<ChannelAsk[]> {
    const rows = (await this.options.services.record.raw(`SELECT a.id AS id, a.question AS question, a.options AS options, a.answer AS answer, json_extract(e.data, '$.may_answer') AS may_answer FROM asks a JOIN events e ON e.id = a.id`)) as { id: string; question: string | null; options: string | null; answer: string | null; may_answer: string | null }[];
    const texts = new Map(rows.map((r) => [`ask:${r.id}`, r]));
    const cards = await this.cards();
    const holds = new Map<string, { seconds: number; ran: boolean }>();
    for (const h of (await this.options.services.record.raw(`SELECT kind, subject, ts, json_extract(data, '$.until') AS until FROM events WHERE kind IN ('approval.held', 'approval.started', 'approval.withdrawn') AND writer = 'core' ORDER BY log_pos`)) as { kind: string; subject: string; ts: number; until: number | null }[]) {
      if (h.kind === 'approval.held') holds.set(h.subject, { seconds: Math.round((h.until! - h.ts) / 1000), ran: false });
      else if (h.kind === 'approval.withdrawn') holds.delete(h.subject);
      else if (holds.has(h.subject)) holds.get(h.subject)!.ran = true;
    }
    return (await this.options.services.asks.inbox()).map((row) => {
      const t = texts.get(row.ask);
      const options = t?.options ? (JSON.parse(t.options) as { id: string; label: string }[]).map((o) => ({ id: String(o.id), label: String(o.label) })) : [];
      let answer: string | null = null;
      try { answer = t?.answer ? String(JSON.parse(t.answer)) : null; } catch { answer = t?.answer ?? null; }
      const card = cards.get(row.ask);
      return { handle: row.ask, kind: row.kind, may_answer: t?.may_answer ?? null, question: t?.question ?? '', options, status: row.status, outcome: row.outcome, answer, plan: card?.plan ?? null, revision: card?.revision ?? 1, routes: row.routes, handed: row.handed.map((h) => ({ by: h.by, to: h.to })), hold: row.outcome === 'answered' ? holds.get(row.ask) ?? null : null };
    });
  }

  /**
   * Each ask's card as the record holds it (#1580): the newest plan the core proposed, as a card draws it; its revision,
   * 1 and one more for each change of plan and each Take over; and the device it was taken over to last. `handle`
   * narrows it to one ask.
   */
  private async cards(handle?: string): Promise<Map<string, { plan: ChannelAsk['plan']; revision: number; holder: string | null }>> {
    const one = handle ? ` AND (subject = ? OR json_extract(data, '$.ask') = ?)` : '';
    const rows = (await this.options.services.record.raw(`SELECT kind, subject, json_extract(data, '$.ask') AS ask, json_extract(data, '$.hash') AS hash, json_extract(data, '$.steps') AS steps, json_extract(data, '$.device') AS device FROM events WHERE ((kind = 'plan.proposed' AND writer = 'core') OR kind = 'card.taken_over')${one} ORDER BY log_pos`, handle ? [handle, handle] : [])) as { kind: string; subject: string | null; ask: string | null; hash: string | null; steps: string | null; device: string | null }[];
    const held = new Map<string, { hash?: string; steps?: string; revision: number; holder: string | null }>();
    for (const r of rows) {
      const key = String(r.kind === 'card.taken_over' ? r.subject : r.ask);
      const card = held.get(key) ?? { revision: 1, holder: null };
      held.set(key, card);
      if (r.kind === 'card.taken_over') Object.assign(card, { revision: card.revision + 1, holder: r.device });
      else if (r.hash !== card.hash) Object.assign(card, { revision: card.revision + (card.hash === undefined ? 0 : 1), hash: String(r.hash), steps: r.steps ?? '[]' });
    }
    return new Map([...held].map(([key, c]) => [key, {
      revision: c.revision, holder: c.holder,
      plan: c.hash === undefined ? null : {
        hash: c.hash,
        steps: (JSON.parse(c.steps!) as Obj[]).map((s) => ({ does: String(s.does), changes: (Array.isArray(s.changes) ? s.changes : []).map(String), undo: String(s.undo), public: s.public === true, cost: Number(s.cost) })),
      },
    }]));
  }

  /**
   * An answer from a copy of an ask's card at an earlier revision is refused, naming the revision; so is a signed one
   * naming none from another device once the card was taken over (#1580). An answer from the CLI, which the OS
   * confirmed, keeps no copy of its own and is held only to a revision it names.
   */
  private async onRevision(handle: string, revision: unknown, signature: unknown): Promise<void> {
    const card = (await this.cards(handle)).get(handle) ?? { revision: 1, holder: null };
    if (revision !== undefined && revision !== card.revision) {
      throw new Refused(refusal('credential', '/params/revision', `${handle} stays open: this answer is from its card at revision ${JSON.stringify(revision)}, and the card is at revision ${card.revision} now${card.holder ? `, taken over to ${card.holder}` : ''}. Answer from the card as it is now.`, revision));
    }
    const device = (signature as { signed?: { device?: unknown } } | undefined)?.signed?.device;
    if (revision === undefined && device !== undefined && card.holder !== null && device !== card.holder) {
      throw new Refused(refusal('credential', '/params/revision', `${handle} stays open: its card moved to ${card.holder} by Take over, at revision ${card.revision}, and this answer from ${String(device)} names no revision. Answer it there, or take it over here.`, handle));
    }
  }

  /**
   * Take over (#1580; design: Channel): a device you paired moves an open ask's card to itself on the trusted path,
   * signing the call with its own key. The card's revision rises, so an answer from a copy at the earlier one is
   * refused, naming the revision, and every channel's card goes out again at the new one.
   */
  async takeOver(params: Obj, context: CallContext): Promise<Obj> {
    const handle = params.ask;
    if (typeof handle !== 'string' || !/^ask:[0-9A-Za-z]+$/.test(handle)) throw new Refused(refusal('handle_syntax', '/params/ask', 'Name the ask by its handle, ask:<id>, as deep inbox lists it.', handle));
    const [row] = (await this.options.services.record.raw(`SELECT status FROM asks WHERE id = ?`, [handle.slice(4)])) as { status: string }[];
    if (!row) throw new Refused(refusal('not_found', '/params/ask', `No ask ${handle}; take over an ask deep inbox lists.`, handle));
    if (row.status !== 'open' && row.status !== 'later') throw new Refused(refusal('not_found', '/params/ask', `${handle} is closed, so its card has nowhere to move.`, handle));
    if (params.signature === undefined) throw new Refused(refusal('unconfirmed', '/params/signature', `Take over moves ${handle}'s card to a device you paired, which signs the call with its own key.`, handle));
    await this.options.control().trusted('ask.take_over', params, context, `take over ${handle}`, handle, 'take over');
    const device = String((params.signature as { signed: { device: string } }).signed.device);
    const revision = ((await this.cards(handle)).get(handle)?.revision ?? 1) + 1;
    await this.options.events.appendCore('card.taken_over', { device, revision }, { subject: handle });
    return { ask: handle, device, revision };
  }

  /** A view's ⌘K command, chosen in the app (#1454): the action its manifest declares, called as you. */
  /**
   * Later on an ask, from the app's action table (#1462): it goes below the open asks and comes back an hour before
   * its default applies. The hour is drafted. The asks core checks it against every deadline it could hide.
   */
  async putOff(params: Obj): Promise<Obj> {
    const { ask } = params;
    if (typeof ask !== 'string' || !ask.startsWith('ask:')) throw refuse('type', '/params/ask', 'Name the ask by its handle, ask:<id>.', ask);
    try {
      await this.options.services.asks.laterBefore(this.options.events.connection('app'), ask, LATER_BEFORE_MS);
    } catch (error) {
      if (error instanceof AskRefused) throw refuse('refused', '/params/ask', error.message, ask);
      throw error;
    }
    return { ask };
  }

  /** Pause on a session's row, from the app (#1462): recorded as the core, the session its subject as every session event names it. */
  async pauseSession(params: Obj): Promise<Obj> {
    const { session } = params;
    if (typeof session !== 'string' || !letters(session)) throw refuse('type', '/params/session', 'Name the session by its ID.', session);
    const ts = this.options.services.now();
    await this.options.events.append(this.options.events.connection('core', { session }), { v: 1, id: ulid(ts), kind: 'session.paused', ts, subject: `session:${letters(session)}`, data: {} });
    return { session, paused: true };
  }

}
