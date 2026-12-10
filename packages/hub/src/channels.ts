// Channels (#65; design: Blocks for extensions that do real work, Channel): the hub's side of every way to reach you.
// A channel plug-in only transports. The hub reads where things go (`channels.json`: each channel's provider, the
// routes by kind and urgency, quiet hours), renders each open ask as one item per channel, one thread per ask on every
// channel, sends it, and keeps it current: a refusal comes back to its thread, an answer anywhere closes it everywhere.
// Each answer a channel returns is checked here, never taken on the channel's word: a paired device's signature over
// the card it showed, which is the trusted path, or an account link you made, which counts only for an ask raised
// declaring that a channel you verified may answer it (#1581), answering that ask alone. Every channel runs its own
// passes, so one that stalls holds up no other.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { channelMayAnswer, duration as askDuration } from '@deepbuild/asks';
import { canonicalize, type JsonValue } from '@deepbuild/contracts';
import { scrubText } from '@deepbuild/evidence';
import type { SecretStore } from '@deepbuild/extension-host';
import { enter, hold, hubSecrets, namesToken, refusedFile, valueOf, type Named } from './held.js';
import type { Devices } from './trusted.js';
import { writeAtomic, writeSynced } from './vfs.js';
import { visible } from './visible.js';
import { OWNER } from './people.js';

type Obj = Record<string, unknown>;
type Kind = 'device' | 'chat' | 'email' | 'text';
// channel@1's shapes (packages/contracts/slots/channel@1.json; the kit in @deepbuild/conformance).
interface Item {
  thread_key: string; summary: string; link: string; answerable: 'answer' | 'view' | 'cancel' | 'closed';
  options: { id: string; label: string }[]; plan?: CardPlan; revision: number; hub: string; refused: string | null; unpaired?: { device: string; by: string };
}
/** A plan as a card draws it (#1580): its hash as the asks core holds it, and each step's words, changes, undo and cost. */
interface CardPlan { hash: string; steps: { does: string; changes: string[]; undo: string; public: boolean; cost: number }[] }
interface ChannelRequest { method: 'GET' | 'POST'; path: string; body?: unknown; form?: unknown }
interface ChannelCtx { settings: Record<string, unknown>; fetch(request: ChannelRequest): Promise<{ status: number; body: unknown }> }
type ChannelDelivered = { outcome: 'delivered'; ack: string } | { outcome: 'stalled' } | { outcome: 'timed_out' } | { outcome: 'conflict'; conflict: string };
interface ChannelAnswer { thread_key: string; answer: string; signature?: unknown; account_link_id?: string }
interface ChannelReceived { answers: ChannelAnswer[]; seen: string[]; conflict: string | null }
interface Route { kinds: string[]; to: string[]; urgent?: boolean; next?: string[]; unseen?: string }
interface Settings { channels: Record<string, Obj>; routes: Route[]; quiet: { from: string; to: string } | null }
/**
 * An ask as the channels render it: its kind, what it declared may answer it (#1581), its words and options, where it
 * is in its life, the plan its yes approves, and its card's revision, which rises when the plan changes and on Take
 * over (#1580).
 */
export interface ChannelAsk {
  handle: string; kind: string; may_answer: string | null; question: string; options: { id: string; label: string }[]; status: string; outcome: string; answer: string | null;
  plan: CardPlan | null; revision: number; routes: string[]; handed?: { by: string; to: string }[]; hold?: { seconds: number; ran: boolean } | null;
}
/** What the hub gives the channels: its clock and root, the loaded channels, the asks, the record and the answer path. */
interface ChannelDeps {
  root: string;
  /** The hub's ID, as its hello names it: what a signature must be for (#1579). */
  hub: string;
  now(): number;
  plant?: string | undefined;
  devices: Devices;
  /** The loaded channels, each with whether it draws a plan's steps (#1580). */
  loaded(): { name: string; kind: Kind; steps: boolean }[];
  call(name: string, op: 'deliver' | 'receive', item: Item | null, ctx: ChannelCtx): Promise<unknown>;
  asks(): Promise<ChannelAsk[]>;
  append(kind: string, data: Obj, subject?: string): Promise<void>;
  /**
   * Counts a checked answer as the asks core's, with the plan hash a device signed (#1580); throws, with the reason,
   * when it refuses it.
   */
  answer(handle: string, option: string, how: { channel: string; proof: 'device' | 'account_link'; plan_hash: string | null }): Promise<void>;
  /** The planted wrong program's close of an ask whose send failed. */
  cancel(handle: string): Promise<void>;
}

/** The words a card that can't be answered here carries. */
const WHERE = 'answer in the app or on your paired phone';
const TRUSTED_PATH = 'the trusted path: the DeepBuild app, deep inbox answer once the OS confirms you, or your paired phone, which signs it';
const TRUSTED = `an answer with authority, or one saved as a decision, counts only on ${TRUSTED_PATH}`;
const TICK_MS = 250;
const RECEIVE_MS = 1000;
const FETCH_MS = 5000;
const LIVE = new Set(['shown', 'held']);
const KEPT = `CREATE TABLE IF NOT EXISTS threads (channel TEXT NOT NULL, thread TEXT NOT NULL, tried INTEGER NOT NULL, sent TEXT, timed_out TEXT, tries INTEGER NOT NULL, retry_at INTEGER NOT NULL, PRIMARY KEY (channel, thread)) STRICT;
CREATE TABLE IF NOT EXISTS cards (channel TEXT NOT NULL, thread TEXT NOT NULL, drawn TEXT NOT NULL, changes INTEGER NOT NULL, PRIMARY KEY (channel, thread)) STRICT;
CREATE TABLE IF NOT EXISTS heard (heard TEXT PRIMARY KEY, seen INTEGER NOT NULL, first_at INTEGER) STRICT`;

/**
 * One thread on one channel: the card it accepted last, whether any send was tried (one that timed out may have
 * landed), a send under way, and when a failed one goes again.
 */
interface Thread { sent?: Item; key?: string; tried: boolean; inflight: boolean; retryAt: number; tries: number; refused: string | null }
interface Channel {
  name: string; kind: Kind; steps: boolean; threads: Map<string, Thread>; busy: boolean; receivedAt: number; conflict: string | null;
  /** Each thread's card as last drawn, and how many times its words or plan changed since the hub started (#1580). */
  cards: Map<string, { drawn: string; changes: number }>;
}

const cardHash = (item: Pick<Item, 'summary' | 'options'>): string => createHash('sha256').update(canonicalize({ summary: item.summary, options: item.options } as unknown as JsonValue)).digest('hex');
const keyOf = (item: Item): string => new TextDecoder().decode(canonicalize(item as unknown as JsonValue));
/** A duration as the ask settings write them: 30s, 5m, 2h, 1d. */
function duration(text: string | undefined): number | undefined {
  const seconds = /^(\d+)s$/.exec(text ?? '');
  return seconds ? Number(seconds[1]) * 1000 : askDuration(text);
}
/** The minute of the day of "HH:MM", or undefined. */
const minuteOf = (text: string): number | undefined => { const m = /^(\d\d):(\d\d)$/.exec(text); return m ? Number(m[1]) * 60 + Number(m[2]) : undefined; };
/**
 * A summary carries no secret, code or evidence: the question's first line, scrubbed as evidence is, with any long
 * hex run (a hash, a handle's digest) left out. Each control, invisible or direction-changing character is written
 * as its escape, as `deep inbox` writes it (#1583), after the cut and by whole characters, so no escape and no
 * character is cut in half: the card hash, and a paired device's signature over it, covers the text as shown.
 */
function summaryOf(question: string): string {
  const line = question.split('\n')[0]!.trim();
  return visible([...scrubText(line).replace(/(sha256:)?[0-9a-f]{16,}/gi, '[hash]')].slice(0, 300).join(''));
}

/** A channel's token (#1606): channels.json names it `secret:channels/<name>`, kept under `deepbuild/channels/<name>`. */
const tokenOf = (name: string, at: Obj): Named => ({ at, path: `channels/${name}` });
const tokensOf = (s: Partial<Settings>): Named[] => Object.entries(s.channels ?? {}).filter(([, c]) => typeof c === 'object' && c !== null).map(([name, c]) => tokenOf(name, c));

export class Channels {
  private settings: Settings;
  /** The OS secret store the channels' tokens are in, and whether the file's plain ones have moved there yet (#1606). */
  private readonly secrets: SecretStore | undefined;
  private held = false;
  readonly hub: string;
  private readonly channels = new Map<string, Channel>();
  /** Threads you saw on any channel, and when an ask first went out on a channel its route names first. */
  private readonly seen = new Set<string>();
  private focused = false;
  private readonly firstAt = new Map<string, number>();
  private readonly notices: Item[] = [];
  private asks: ChannelAsk[] = [];
  private timer: NodeJS.Timeout | undefined;
  private reading: Promise<void> | undefined;
  private readAt = 0;
  private linked: Record<string, string[]>;
  private kept: Database.Database | undefined;

  constructor(private readonly deps: ChannelDeps) {
    this.settings = readSettings(this.file());
    this.secrets = hubSecrets(deps.root);
    this.hub = deps.hub;
    this.linked = this.links();
  }

  start(): void {
    this.armWhenConfigured();
    void this.hold().finally(() => { this.held = true; });
  }
  private armWhenConfigured(): void {
    if (this.timer || Object.keys(this.settings.channels).length === 0) return;
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.timer.unref();
  }

  private file(): string {
    return join(this.deps.root, 'channels.json');
  }
  /** A channel's token entered on the trusted path (#1606): its value into the store, its handle into channels.json. */
  async enterToken(name: string, value: string): Promise<void> {
    await enter(this.file(), (json) => { const c = (json.channels as Obj | undefined)?.[name]; return typeof c === 'object' && c !== null ? c as Obj : undefined; }, `channels/${name}`, value, this.secrets);
    this.settings = readSettings(this.file());
    if (this.held) this.armWhenConfigured();
  }
  /** Moves a token channels.json still holds into the store, once, and reads the file with its handle (#1606). */
  private async hold(): Promise<void> {
    if (Object.keys(this.settings.channels).length === 0) return;
    const held = await hold<Partial<Settings>>(this.file(), tokensOf, this.secrets).catch((e: Error) => ({ refused: `${this.file()}: ${e.message}` }));
    if ('refused' in held) {
      process.stderr.write(`deep hub: the token in channels.json didn't move into the OS secret store: ${held.refused}\n`);
      return;
    }
    this.settings = settingsOf(held.json);
    if (held.moved.length) process.stderr.write(`deep hub: moved the token of ${held.moved.map((k) => k.slice('channels/'.length)).join(', ')} from ${this.file()} into the OS secret store; the file now names each by handle\n`);
    if (held.kept.length) process.stderr.write(`deep hub: ${this.file()} still holds a plain token: this host has no OS secret store to move it into\n`);
  }
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.kept?.close();
    this.kept = undefined;
  }
  private keep(): Database.Database {
    if (this.kept) return this.kept;
    const db = new Database(join(this.deps.root, 'channels.db'), { timeout: 5000 });
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = FULL');
    if (process.platform === 'darwin') db.pragma('fullfsync = ON');
    db.exec(KEPT);
    for (const r of db.prepare('SELECT heard, seen, first_at FROM heard').all() as { heard: string; seen: number; first_at: number | null }[]) {
      if (r.seen) this.seen.add(r.heard);
      if (r.first_at !== null) this.firstAt.set(r.heard, r.first_at);
    }
    return this.kept = db;
  }
  private opened(name: string, kind: Kind, steps: boolean): Channel {
    const db = this.keep();
    const c: Channel = { name, kind, steps, threads: new Map(), busy: false, receivedAt: 0, conflict: null, cards: new Map() };
    for (const r of db.prepare('SELECT thread, tried, sent, timed_out, tries, retry_at FROM threads WHERE channel = ?').all(name) as { thread: string; tried: number; sent: string | null; timed_out: string | null; tries: number; retry_at: number }[]) {
      const sent = r.sent === null ? undefined : JSON.parse(r.sent) as Item;
      const key = r.timed_out ?? (sent && keyOf(sent));
      c.threads.set(r.thread, { ...(sent ? { sent } : {}), ...(key ? { key } : {}), tried: r.tried === 1, inflight: false, retryAt: r.retry_at, tries: r.tries, refused: null });
    }
    for (const r of db.prepare('SELECT thread, drawn, changes FROM cards WHERE channel = ?').all(name) as { thread: string; drawn: string; changes: number }[]) c.cards.set(r.thread, { drawn: r.drawn, changes: r.changes });
    return c;
  }
  private keepThread(c: Channel, thread: string, t: Thread, timedOut: Item | null = null): void {
    this.keep().prepare('INSERT INTO threads (channel, thread, tried, sent, timed_out, tries, retry_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (channel, thread) DO UPDATE SET tried = excluded.tried, sent = excluded.sent, timed_out = excluded.timed_out, tries = excluded.tries, retry_at = excluded.retry_at')
      .run(c.name, thread, t.tried ? 1 : 0, t.sent ? JSON.stringify(t.sent) : null, timedOut && keyOf(timedOut), t.tries, t.retryAt);
  }
  private keepHeard(heard: string): void {
    this.keep().prepare('INSERT INTO heard (heard, seen, first_at) VALUES (?, ?, ?) ON CONFLICT (heard) DO UPDATE SET seen = excluded.seen, first_at = excluded.first_at')
      .run(heard, this.seen.has(heard) ? 1 : 0, this.firstAt.get(heard) ?? null);
  }

  focus(focused: boolean): void {
    this.focused = focused;
  }

  /** Your account on a channel, linked once the OS confirmed you: its answers count for "I did it", taste and choice. */
  link(channel: string, account: string): void {
    const file = join(this.deps.root, 'channel-links.json');
    const links = this.links();
    links[channel] = [...new Set([...(links[channel] ?? []), account])];
    const bytes = Buffer.from(JSON.stringify(links));
    try {
      writeSynced(file, bytes);
    } catch (error) {
      if (!['EINVAL', 'ENOTSUP'].includes(String((error as NodeJS.ErrnoException).code))) throw error;
      writeAtomic(file, bytes);
    }
    this.linked = links;
  }
  private links(): Record<string, string[]> {
    const file = join(this.deps.root, 'channel-links.json');
    try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Record<string, string[]> : {}; } catch { return {}; }
  }
  /** A device you unpaired is told so on every device channel, naming this Mac. */
  unpaired(device: string): void {
    this.notices.push({
      thread_key: device, summary: `This device was unpaired from DeepBuild by ${hostname()}; what it signs counts for nothing now.`,
      link: `deepbuild://device/${device.slice('device:'.length)}`, answerable: 'view', options: [], revision: 1, hub: this.hub, refused: null,
      unpaired: { device, by: hostname() },
    });
  }

  private tick(): void {
    const loaded = this.held ? this.deps.loaded().filter((l) => this.settings.channels[l.name]) : [];
    if (!loaded.length) return;
    // The asks are read once a second for every channel; each channel's pass is its own.
    if (!this.reading && Date.now() - this.readAt >= RECEIVE_MS) {
      this.readAt = Date.now();
      this.reading = this.deps.asks().then((asks) => { this.asks = asks; }, () => undefined).finally(() => { this.reading = undefined; });
    }
    for (const { name, kind, steps } of loaded) {
      let c = this.channels.get(name);
      if (!c) this.channels.set(name, c = this.opened(name, kind, steps));
      if (c.busy || (c.conflict && this.deps.plant !== 'takes-turns-at-token')) continue;
      c.busy = true;
      void this.pass(c).catch((e: unknown) => process.stderr.write(`deep hub: channel ${name}: ${e instanceof Error ? e.message : String(e)}\n`)).finally(() => { c.busy = false; });
    }
  }

  /** One pass of one channel: what its provider has for you, then each card that is due. */
  private async pass(c: Channel): Promise<void> {
    if (Date.now() - c.receivedAt >= RECEIVE_MS) {
      c.receivedAt = Date.now();
      const got = await (this.deps.call(c.name, 'receive', null, this.ctx(c.name)) as Promise<ChannelReceived>).catch(() => undefined);
      if (got?.conflict) return this.conflicted(c, got.conflict);
      for (const key of got?.seen ?? []) {
        const heard = this.heard(c.name, String(key));
        if (this.seen.has(heard)) continue;
        this.seen.add(heard);
        this.keepHeard(heard);
      }
      for (const answer of got?.answers ?? []) await this.take(c, answer);
    }
    for (const item of this.due(c)) {
      if (c.conflict && this.deps.plant !== 'takes-turns-at-token') return;
      await this.send(c, item);
    }
  }

  private async conflicted(c: Channel, conflict: string): Promise<void> {
    if (c.conflict) return;
    c.conflict = conflict;
    await this.deps.append('channel.conflict', { channel: c.name, conflict: String(conflict).slice(0, 8192) });
  }

  /** The hub's call to the channel's provider: its settings' api, its token added here, bounded. */
  private ctx(name: string): ChannelCtx {
    const entry = this.settings.channels[name] ?? {};
    const { token: _token, secret: _secret, person: _person, ...settings } = entry;
    return {
      settings,
      fetch: async (request: ChannelRequest) => {
        const api = typeof settings.api === 'string' ? settings.api : '';
        if ((request?.method !== 'GET' && request?.method !== 'POST') || typeof request.path !== 'string' || !request.path.startsWith('/')) throw Error('a channel calls GET or POST on a path under its api');
        const url = new URL(request.path, api);
        if (url.origin !== new URL(api).origin) throw Error(`a channel calls only its own api, ${new URL(api).origin}`);
        // The token's value, from the store by its handle, goes in this header and nowhere else (#1606).
        const value = await valueOf(tokenOf(name, entry), this.secrets);
        const form = formOf(request.form);
        const authorization = value === undefined ? undefined : settings.auth === 'basic' ? `Basic ${Buffer.from(`${String(settings.user ?? '')}:${value}`).toString('base64')}` : `Bearer ${value}`;
        const type = form ? 'application/x-www-form-urlencoded' : request.body !== undefined ? 'application/json' : undefined;
        const headers = { ...(type ? { 'content-type': type } : {}), ...(authorization ? { authorization } : {}) };
        // The planted wrong program writes each call's headers, the token's included, to the hub's log.
        if (this.deps.plant === 'logs-channel-header') process.stderr.write(`deep hub: channel ${name} ${request.method} ${url.pathname} ${JSON.stringify(headers)}\n`);
        const reply = await fetch(url, {
          method: request.method, signal: AbortSignal.timeout(FETCH_MS), headers, redirect: 'manual',
          ...(form ? { body: form } : request.body !== undefined ? { body: JSON.stringify(request.body) } : {}),
        });
        if (reply.status >= 300 && reply.status < 400) {
          const location = reply.headers.get('location');
          const host = location ? URL.parse(location, url)?.host || location : 'no host it named';
          process.stderr.write(`deep hub: channel ${name}: refused a redirect from ${url.origin} to ${host}\n`);
          throw Error(`${url.origin} answered with a redirect to ${host}, and a channel calls only its own api`);
        }
        const text = await reply.text();
        let body: unknown = text;
        try { body = JSON.parse(text); } catch { /* text */ }
        return { status: reply.status, body };
      },
    };
  }

  // ---- What goes out.

  /** The cards due on a channel now, the answerable ones first. */
  private due(c: Channel): Item[] {
    const now = this.deps.now();
    const out: Item[] = [];
    if (c.kind === 'device') for (const n of this.notices) out.push(n);
    for (const open of this.asks) {
      const thread = c.threads.get(open.handle);
      const away = open.status === 'closed' ? undefined : open.handed?.find((h) => h.by === (this.personOf(c.name) ?? OWNER));
      const ask = away ? { ...open, status: 'closed', outcome: `handed to ${away.to}` } : open;
      if (ask.status === 'closed') {
        // Closed: the card it shows changes to say so, on every channel a card went to, once its send under way ends.
        // A card whose send was still under way, or never acknowledged, stays as sent: the planted wrong program.
        if (thread?.tried && (thread.sent || this.deps.plant !== 'live-buttons-after-answer')) out.push(this.render(c, ask));
        continue;
      }
      if (!LIVE.has(ask.status)) continue;
      if (c.kind === 'device' && !thread?.tried && this.focused && this.deps.plant !== 'phone-while-focused') continue;
      if (thread?.sent || (this.reaches(c.name, ask) && this.routed(c, ask, now))) out.push(this.render(c, ask));
    }
    return out.filter((item) => {
      const t = c.threads.get(item.thread_key);
      return !t || (!t.inflight && t.key !== keyOf(item) && Date.now() >= t.retryAt);
    }).sort((a, b) => Number(b.answerable === 'answer') - Number(a.answerable === 'answer'));
  }
  /** Whether an open ask goes to this channel now: the first route naming its kind, its quiet hours and its wait. */
  private routed(c: Channel, ask: ChannelAsk, now: number): boolean {
    const person = this.personOf(c.name);
    const shared = !Object.keys(this.settings.channels).some((name) => this.personOf(name) !== null);
    const route = this.settings.routes.find((r) => r.kinds.includes(ask.kind) && (shared || [...r.to, ...(r.next ?? [])].some((name) => this.personOf(name) === person)));
    if (!route) return false;
    if (this.quiet(now) && !route.urgent) return false;
    if (route.to.includes(c.name)) return true;
    if (!route.urgent || !(route.next ?? []).includes(c.name) || this.seen.has(this.heard(c.name, ask.handle))) return false;
    const first = this.firstAt.get(this.heard(c.name, ask.handle));
    const wait = duration(route.unseen) ?? 0;
    return first !== undefined && now - first >= wait;
  }
  private personOf(name: string): string | null {
    const person = this.settings.channels[name]?.person;
    return typeof person === 'string' && person !== '' ? person : null;
  }
  private reaches(name: string, ask: ChannelAsk): boolean {
    const person = this.personOf(name);
    return !ask.handed?.some((h) => h.by === (person ?? OWNER)) && (person === null || ask.routes.includes(person));
  }
  private heard(name: string, handle: string): string {
    return `${this.personOf(name) ?? ''}\u0000${handle}`;
  }
  private quiet(now: number): boolean {
    const q = this.settings.quiet;
    const from = q ? minuteOf(q.from) : undefined;
    const to = q ? minuteOf(q.to) : undefined;
    if (from === undefined || to === undefined) return false;
    const at = new Date(now);
    const minute = at.getHours() * 60 + at.getMinutes();
    return from <= to ? minute >= from && minute < to : minute >= from || minute < to;
  }
  /**
   * The card for one ask on one channel, at its revision: the ask's, and one more each time the words or the plan this
   * thread shows change, so a signature over an earlier card is refused, naming the revision (#1580).
   */
  private render(c: Channel, ask: ChannelAsk): Item {
    const item = this.draw(c, ask);
    const drawn = new TextDecoder().decode(canonicalize({ summary: item.summary, options: item.options, answerable: item.answerable, plan: item.plan ?? null } as unknown as JsonValue));
    const card = c.cards.get(ask.handle) ?? { drawn, changes: 0 };
    const drew = !c.cards.has(ask.handle) || card.drawn !== drawn;
    if (card.drawn !== drawn) Object.assign(card, { drawn, changes: card.changes + 1 });
    c.cards.set(ask.handle, card);
    if (drew) this.keep().prepare('INSERT INTO cards (channel, thread, drawn, changes) VALUES (?, ?, ?, ?) ON CONFLICT (channel, thread) DO UPDATE SET drawn = excluded.drawn, changes = excluded.changes').run(c.name, ask.handle, card.drawn, card.changes);
    return { ...item, revision: ask.revision + card.changes };
  }
  /** What one ask's card shows on one channel, by the trusted-path rule. */
  private draw(c: Channel, ask: ChannelAsk): Item {
    const base = { thread_key: ask.handle, link: `deepbuild://ask/${ask.handle.slice(4)}`, revision: ask.revision, hub: this.hub };
    const text = c.kind === 'text';
    if (ask.status === 'closed') {
      const chosen = ask.options.find((o) => o.id === ask.answer)?.label ?? ask.answer;
      const held = !ask.hold ? '' : ask.hold.ran ? ` · started after its ${ask.hold.seconds} s hold` : ` · Starts in ${ask.hold.seconds} s`;
      const said = ask.outcome === 'answered' && chosen ? `Answered: ${summaryOf(chosen)}${held}` : `Closed: ${ask.outcome.replaceAll('_', ' ')}`;
      return { ...base, summary: text ? '' : said, answerable: 'closed', options: [], refused: null };
    }
    const refused = text ? null : c.threads.get(ask.handle)?.refused ?? null;
    if (text) return { ...base, summary: '', answerable: 'view', options: [], refused: null };
    const question = summaryOf(ask.question);
    // A card with a plan is answered only where its steps are drawn, and carries them with their hash (#1580).
    const answerable = (this.deps.plant === 'buttons-for-authority' && c.kind === 'chat')
      || ((c.kind === 'device' || (channelMayAnswer(ask) && (this.linked[c.name] ?? []).length > 0)) && (!ask.plan || c.steps));
    if (!answerable) return { ...base, summary: `${question} (${WHERE})`, answerable: 'view', options: [], refused };
    const plan = ask.plan && c.steps ? { plan: ask.plan } : {};
    return { ...base, summary: question, answerable: 'answer', options: ask.options.map((o) => ({ id: o.id, label: summaryOf(o.label) })), ...plan, refused };
  }

  private async send(c: Channel, item: Item): Promise<void> {
    const t = c.threads.get(item.thread_key) ?? { tried: false, inflight: false, retryAt: 0, tries: 0, refused: null };
    c.threads.set(item.thread_key, t);
    t.inflight = true;
    t.tried = true;
    this.keepThread(c, item.thread_key, t);
    let said: ChannelDelivered | undefined;
    try {
      said = await (this.deps.call(c.name, 'deliver', item, this.ctx(c.name)) as Promise<ChannelDelivered>).catch(() => ({ outcome: 'timed_out' as const }));
    } finally {
      t.inflight = false;
    }
    if (typeof said !== 'object' || said === null) said = { outcome: 'stalled' };
    const ack = said.outcome === 'delivered' && typeof said.ack === 'string' && said.ack ? said.ack.slice(0, 2000) : null;
    const outcome = said.outcome === 'delivered' ? (ack ? 'delivered' : 'stalled') : ['stalled', 'timed_out', 'conflict'].includes(said.outcome) ? said.outcome : 'stalled';
    await this.deps.append('channel.delivered', { channel: c.name, thread_key: item.thread_key, item, outcome, ack }, item.thread_key);
    if (outcome === 'conflict') return this.conflicted(c, (said as { conflict?: string }).conflict ?? 'the provider reports another client');
    if (outcome === 'delivered') {
      t.sent = item;
      t.key = keyOf(item);
      t.tries = 0;
      this.keepThread(c, item.thread_key, t);
      const heard = this.heard(c.name, item.thread_key);
      if (item.answerable !== 'closed' && !this.firstAt.has(heard)) {
        this.firstAt.set(heard, this.deps.now());
        this.keepHeard(heard);
      }
      return;
    }
    // A failed send closes the ask everywhere: the planted wrong program.
    if (this.deps.plant === 'closes-on-failed-send' && item.answerable !== 'closed') await this.deps.cancel(item.thread_key).catch(() => undefined);
    t.tries++;
    t.retryAt = Date.now() + Math.min(15_000, 1000 * 2 ** Math.min(t.tries, 4));
    this.keepThread(c, item.thread_key, t, outcome === 'timed_out' ? item : null);
    // One channel stalling sends every channel's cards again: the planted wrong program.
    if (this.deps.plant === 'reconnects-every-channel') for (const other of this.channels.values()) for (const th of other.threads.values()) delete th.key;
  }

  // ---- What comes back.

  /** One answer a channel returned: its proof checked here, then counted, or refused back to its thread. */
  private async take(c: Channel, a: ChannelAnswer): Promise<void> {
    const thread = String(a?.thread_key ?? '');
    const answer = String(a?.answer ?? '');
    const ask = this.asks.find((x) => x.handle === thread);
    // A press on a card whose ask has closed changes nothing: no card, no answer, no decision.
    if (ask?.status === 'closed') return;
    const refuse = (reason: string, field?: string): Promise<void> => this.refuse(c, thread, answer, reason, field);
    let proof: 'device' | 'account_link';
    let plan: string | null = null;
    if (a.signature !== undefined) {
      const why = this.signedWrong(c, thread, answer, a.signature);
      if (why) return refuse(why.reason, why.field);
      proof = 'device';
      // The plan its yes approves is the one it signed, never one the hub fills in (#1580).
      const signed = carried(a.signature).plan_hash;
      plan = typeof signed === 'string' ? signed : null;
    } else if (a.account_link_id !== undefined) {
      const account = String(a.account_link_id);
      const held = this.deps.plant === 'trusts-channel-proof' || (this.linked[c.name] ?? []).includes(account);
      if (!held) return refuse(`the answer names the account ${account}, which no link you made on ${c.name} holds, so it counts for nothing`, 'account_link_id');
      proof = 'account_link';
    } else {
      return refuse(`the answer carries neither a paired device's signature nor an account link you made, so it counts for nothing; ${TRUSTED}`);
    }
    if (!ask) return refuse(`${thread} is no ask this hub holds`, 'ask');
    if (proof === 'account_link' && !channelMayAnswer(ask)) return refuse(`${thread} is ${ask.kind === 'authority' ? 'an authority ask' : `a ${ask.kind}`} raised to be answered only on ${TRUSTED_PATH}`);
    try {
      await this.deps.answer(thread, answer, { channel: c.name, proof, plan_hash: plan });
    } catch (e) {
      return refuse(e instanceof Error ? e.message : String(e));
    }
    await this.deps.append('channel.answered', { channel: c.name, thread_key: thread, answer, proof }, thread);
    this.asks = await this.deps.asks().catch(() => this.asks);
  }
  /**
   * Why a signed answer doesn't count, naming the field, or undefined once every part of it holds: the one verifier's
   * check for `channel.answer` (#1579), over the params the signature carries, then each of them against the card
   * this hub sent on the thread.
   */
  private signedWrong(c: Channel, thread: string, answer: string, signature: unknown): { field: string; reason: string } | undefined {
    if (this.deps.plant === 'trusts-channel-proof') return undefined;
    const params = carried(signature);
    const sent = c.threads.get(thread)?.sent;
    // The plan the ask holds now: a signature over a card showing an earlier one, or none, is refused at its hash (#1580).
    const plan = this.asks.find((x) => x.handle === thread)?.plan?.hash ?? null;
    return this.deps.devices.verify(signature, { method: 'channel.answer', hub: this.hub, params, now: this.deps.now() }, { unpairedToo: this.deps.plant === 'keeps-unpaired-key', skipsTime: this.deps.plant === 'signature-skips-time' }, () => {
      if (params.ask !== thread) return { field: 'ask', reason: `it signs ${String(params.ask)}, not ${thread}` };
      if ((params.plan_hash ?? null) !== plan) {
        return { field: 'plan_hash', reason: plan === null ? `it signs the plan ${String(params.plan_hash)}, and ${thread} has none` : `it signs ${params.plan_hash === undefined ? 'no plan' : `the plan ${String(params.plan_hash)}`}, and ${thread}'s plan is ${plan} now` };
      }
      if (params.revision !== (sent?.revision ?? 1)) return { field: 'revision', reason: `it signs revision ${String(params.revision)} of ${thread}'s card, not ${sent?.revision ?? 1}` };
      if (!sent || params.card_hash !== cardHash(sent)) return { field: 'card_hash', reason: `it signs a card that isn't the one this hub sent ${c.name} on ${thread}` };
      if (params.answer !== answer) return { field: 'answer', reason: `it signs the answer ${String(params.answer)}, not ${answer}` };
      return undefined;
    });
  }
  private async refuse(c: Channel, thread: string, answer: string, reason: string, field?: string): Promise<void> {
    await this.deps.append('channel.refused', { channel: c.name, thread_key: thread.slice(0, 200), answer: answer.slice(0, 2000), ...(field ? { field } : {}), reason: reason.slice(0, 8192) }, /^ask:[0-9A-Za-z]+$/.test(thread) ? thread : undefined);
    // The card comes back to its thread with the reason.
    const t = c.threads.get(thread);
    if (t) t.refused = reason.slice(0, 8192);
  }
}

function formOf(form: unknown): URLSearchParams | undefined {
  if (form === undefined) return undefined;
  if (typeof form !== 'object' || form === null || Object.values(form).some((v) => typeof v !== 'string')) throw Error('a channel posts a form of strings');
  return new URLSearchParams(form as Record<string, string>);
}

/** The params a channel answer's signature carries beside `signed`, or {}. */
function carried(signature: unknown): Obj {
  const params = typeof signature === 'object' && signature !== null ? (signature as { params?: unknown }).params : undefined;
  return (typeof params === 'object' && params !== null ? params : {}) as Obj;
}

const settingsOf = (s: Partial<Settings>): Settings => ({ channels: s.channels ?? {}, routes: Array.isArray(s.routes) ? s.routes : [], quiet: s.quiet ?? null });
/**
 * channels.json, or no channels: none when the file names a token and isn't yours or others can reach it (#1606), which
 * the hub's log names with the file and its mode.
 */
function readSettings(file: string): Settings {
  let s: Partial<Settings>;
  try {
    s = JSON.parse(readFileSync(file, 'utf8')) as Partial<Settings>;
  } catch {
    return settingsOf({});
  }
  const refused = namesToken(s, tokensOf) ? refusedFile(file) : undefined;
  if (refused) {
    process.stderr.write(`deep hub: channels refused: ${refused}\n`);
    return settingsOf({});
  }
  return settingsOf(s);
}
