// The hub's canvas side (#806): deep_show from an agent's deep mcp and `deep show` from the CLI land here, stamped as
// the session the binding or the peer check names, never as the payload says. The canvas core it runs them through is
// `deep-show canvas`, the checkout's build of the canvas crates (#393's stand-in, long-lived), one process per hub: it
// holds the documents, their revisions and writer layers, checks each revision, renders back settled snapshots
// headless with Vello CPU, and keeps the issues and snapshots in the hub's evidence store by hash. This module gives it
// the hub's world (the sessions bound, the documents minted, the record's asks and readings, claims), records each
// revision it makes as doc.patched@2 with the canonical document in evidence, and hands each presented revision to
// the app over its socket. With no app connected, the reply is the headless worker's all the same.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { shippedOrBuilt } from './canvas-binary.js';
import { refuse, ulid } from './wire.js';
import { StderrTail, digestOf, hashOf, type HelperCrashes, type HelperEnd, type KeptCrash, type Reproducer } from './helper-crashes.js';
import { callAsYou } from './client.js';
import { agentWords } from './socket-adapters.js';
import { isRecord as isObj, type JsonValue } from '@deepbuild/contracts';

type Obj = Record<string, unknown>;

/** deep_show answers within 2 s (Admission and latch): a presentation that waits for an app gives up then. */
const PRESENT_MS = 2000;

/**
 * The canvas core's binary: the `deep-show` an installed copy ships beside this module (#41), else the checkout's
 * build, the newer of release and debug. Both are found from this module's own folder, so an installed copy never
 * reaches a checkout.
 */
function canvasCore(): string {
  const core = shippedOrBuilt('deep-show');
  if (!core) throw refuse('unavailable', '', `No canvas core is built under ${fileURLToPath(new URL('../../../target', import.meta.url))}; run cargo build --bin deep-show first.`, 'deep-show', true);
  return core;
}

const DECODE_MS = 300_000;

export async function decodeFrames(path: string, out: string, crashes: HelperCrashes): Promise<unknown> {
  const refused = await crashes.refusing('decode_worker', () => crashes.buildOf(canvasCore()), () => digestOf(path), async () => null);
  if (refused) throw Error(`helper_crashed: ${lostTo(refused)}, so it is not sent again`);
  const program = canvasCore();
  const build = crashes.buildOf(program);
  build.catch(() => undefined);
  const child = spawn(program, ['decode-worker'], { stdio: ['pipe', 'pipe', 'pipe'] });
  const stderr = new StderrTail();
  child.stderr.on('data', (chunk: Buffer) => stderr.add(chunk));
  const lines = createInterface({ input: child.stdout });
  let timer: NodeJS.Timeout | undefined;
  let settled = false;
  const reply = new Promise<unknown>((resolve, reject) => {
    timer = setTimeout(() => { settled = true; reject(Error(`the decode worker gave no reply in ${DECODE_MS / 1000} s`)); }, DECODE_MS);
    child.once('error', (error) => { settled = true; reject(error); });
    child.once('close', (exit, signal) => {
      if (settled) return;
      void crashes.died({ helper: 'decode_worker', build, last: { sent: () => digestOf(path), revisions: async () => null, reproducer: async () => ({ file: path }) }, exit, signal, reason: 'exited', stderr })
        .then((crash) => reject(Error(crash ? `helper_crashed: ${lostTo(crash)}` : `the decode worker ended with ${signal ?? exit} and no reply`)), reject);
    });
    lines.once('line', (line) => {
      settled = true;
      try { resolve((JSON.parse(line) as Obj).reply); } catch { reject(Error('the decode worker answered a line that isn\'t JSON')); }
    });
  });
  child.stdin.on('error', () => undefined);
  child.stdin.end(`${JSON.stringify({ op: 'decode', path, out, format: 'bgra' })}\n`);
  try { return await reply; } finally {
    clearTimeout(timer);
    lines.close();
    child.kill();
  }
}

/**
 * `deep kinds --dump <dir> | --diff <a> <b>` (#412): the canvas core's sealed listing written as canonical JSON named by
 * its module-set digest, or two dumps diffed; the canvas core prints one JSON line and exits 0, or 2 on bad input.
 * Exit 3 when the core can't start; with none built, one line says what to build (#2176).
 */
export async function kindsCommand(args: readonly string[]): Promise<number> {
  let core: string;
  try {
    core = canvasCore();
  } catch (error) {
    process.stderr.write(`deep kinds: ${(error as Error).message}\n`);
    return 3;
  }
  return new Promise((done) => {
    const child = spawn(core, ['kinds', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
    child.on('error', () => done(3));
    child.on('exit', (code) => done(code ?? 3));
  });
}

const EXPORT_USAGE = 'Usage: deep export --document <file> --still <frame | marker> --out <file.png>';
/** The session and document ID `deep export` opens its document under: the canvas core's world holds nothing else. */
const EXPORTER = 'deep-export';
const STILL_DOC = '01JB4100000000000000000000';

/**
 * `deep export --document <file> --still <frame | marker> --out <file.png>` (#41; design, Export: a single still at a
 * frame or a marker): the canvas core opens the stored document as revision 0 and renders the still headless, in a
 * process of this command's own with an evidence store of its own, so it needs neither setup nor a running hub; the
 * still's PNG is then copied to --out. A document naming packs instead goes through the hub, which owns their
 * pinned bytes and first-use authority. A whole number is a frame at the document's rate, anything else a marker's
 * name. Exit 0 with the PNG written, 1 when the still can't be drawn, 2 for usage, 3 while pack assets are held.
 */
export async function exportCommand(args: readonly string[]): Promise<number> {
  const opts = new Map<string, string>();
  for (let i = 0; i < args.length; i += 2) {
    const [flag, value] = [args[i]!, args[i + 1]];
    if (!['--document', '--still', '--out'].includes(flag) || value === undefined || opts.has(flag)) return exportUsage();
    opts.set(flag, value);
  }
  const [file, still, out] = ['--document', '--still', '--out'].map((flag) => opts.get(flag));
  if (!file || !still || !out) return exportUsage();
  let document: unknown;
  try {
    document = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    process.stderr.write(`deep export: can't read ${file} as JSON: ${(error as Error).message}\n`);
    return 2;
  }
  if (isObj(document) && Array.isArray(document.packs) && document.packs.length) {
    try {
      const result = await callAsYou('canvas.export', { document, still });
      if (typeof result === 'number') return result;
      if (result.status !== 'exported' || typeof result.png !== 'string') {
        process.stderr.write(`BLOCKED: deep export: ${JSON.stringify(result)}\n`);
        return 3;
      }
      writeFileSync(out, Buffer.from(result.png, 'base64'));
      return 0;
    } catch (error) {
      process.stderr.write(`deep export: ${(error as Error).message}\n`);
      return 1;
    }
  }
  const evidence = mkdtempSync(join(tmpdir(), 'deep-export-'));
  try {
    const reply = await renderStill(document, still, evidence);
    const shot = Array.isArray(reply.snapshots) && isObj(reply.snapshots[0]) ? reply.snapshots[0].sha256 : undefined;
    if (reply.outcome !== 'presented' || typeof shot !== 'string') {
      process.stderr.write(`deep export: the canvas core drew no still: ${JSON.stringify(reply).slice(0, 600)}\n`);
      return 1;
    }
    copyFileSync(join(evidence, shot.slice(0, 2), shot.slice(2)), out);
    return 0;
  } catch (error) {
    process.stderr.write(`deep export: ${(error as Error).message}\n`);
    return 1;
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}
export interface PackChecks { dir: string; key: string }

/**
 * The pack check of each pack folder (#306), run by the hub's own canvas core in a world that holds only those packs:
 * the store's row per version, `{pack, version, state, checks, issues}`, as its `packs` call answers.
 */
export async function checkPacks(canvas: Canvas, packs: { id: string; dir: string }[], pack_checks: PackChecks): Promise<Obj[]> {
  const { reply } = await canvas.call({ sessions: [], record: {}, file: { packs, pack_checks }, docs: [] }, { call: 'packs' });
  if (!Array.isArray(reply.packs)) throw Error(`the canvas core gave no pack rows: ${JSON.stringify(reply).slice(0, 300)}`);
  return reply.packs as Obj[];
}

/** Still rendering is shared; only the hub supplies installed packs and checked asset bytes. */
export async function renderStill(document: unknown, still: string, evidence: string, packs: { id: string; dir: string }[] = [], pack_checks?: PackChecks): Promise<Obj> {
  const canvas = new Canvas(evidence);
  try {
    const world: CanvasWorld = {
      sessions: [{ id: EXPORTER, thread: EXPORTER, name: 'deep export' }], record: {},
      file: { panels: { still: { rect: [0, 0, 1, 1] } }, docs: { [STILL_DOC]: { panel: 'still', document } }, packs, pack_checks }, docs: [STILL_DOC],
    };
    const { reply: at } = await canvas.call(world, { call: 'time', doc: STILL_DOC, text: /^\d+$/.test(still) ? `${still}f` : `@${still}` });
    if (typeof at.t !== 'number') return { outcome: 'refused', code: at.code, reason: `${still} is neither a frame nor a marker` };
    return (await canvas.call(world, { call: 'render_back', session: EXPORTER, doc: STILL_DOC, t: at.t, rev: 0 })).reply;
  } finally { canvas.close(); }
}
function exportUsage(): number {
  process.stderr.write(`${EXPORT_USAGE}\n`);
  return 2;
}

/** One session as the canvas core takes it: its thread, the name its outline shows. */
interface CanvasSession { id: string; thread: string; name: string }
/** What the hub knows that the canvas core reads: the world file a test gives (DEEP_HUB_TEST_SHOW) and the record. */
export interface CanvasWorld {
  sessions: CanvasSession[];
  /**
   * The record's objects a binding can read, each with the session it belongs to; or what reads those `named` (#1866),
   * with a number that changes whenever they do, by which they are told apart and never by their text (#1868).
   */
  record: Obj | ((named: ReadonlySet<string>) => Promise<{ objects: Obj; rev: number }>);
  /** The panels, documents, claims, window, card and fault of the world file; empty without one. */
  file: Obj;
  /** The documents shown so far, each on the app's one canvas panel unless the world file places it. */
  docs: string[];
  /** A document's revisions in the record, oldest first, each `{rev, writer, patch, hash}` (#1721). */
  recorded?: (doc: string) => Promise<Obj[]>;
  /** A revision's canonical document, by its hash, as the canvas core reads it to open it; '' for one whose bytes are gone. */
  text?: (hash: string) => Promise<string>;
}

/** The handles of the record's objects, where a document's bindings name them. */
const HANDLE = /\b(?:ask|reading):[0-9A-Za-z]+/g;

/** One call to the canvas core: who it writes as, and #393's call fields. */
type CanvasCall = Obj;
/** What a failed answer says: a core that exited, in its own last words. */
const why = (answer: Obj): string => {
  if (typeof answer.start_error === 'string') return `the canvas core did not start: ${answer.start_error}`;
  if (answer.code === 'helper_timeout') return `it gave no answer within its ${Number(answer.after_ms) / 1000} s deadline (helper_timeout): the hub stopped it by its process ID, and the next call starts a fresh one`;
  const said = answer.code === 'canvas_core_exited' && typeof answer.said === 'string' ? `, saying: ${answer.said}` : '';
  if (typeof answer.unmatched === 'string') return `the hub ended it (canvas_core_exited): its reply repeated ${answer.unmatched === 'none' ? 'no ID' : `the ID ${answer.unmatched}`}, not the pending call's${said}`;
  return said ? `it exited${said}` : JSON.stringify({ ...answer, death: undefined, lost: undefined }).slice(0, 300);
};

const FOLLOW_A_LATE_ANSWER_MS = PRESENT_MS / 2;
interface Waiting { id: string; sync: boolean; answer: (line: Answered) => void; follow: NodeJS.Timeout | undefined; deadline: NodeJS.Timeout }
interface Core { child: ChildProcessWithoutNullStreams; build: Promise<string>; stderr: StderrTail; waiting: Waiting[]; unmatched: string | undefined; stopped: boolean; expire: () => void }
const lostTo = ({ helper, event, call, reason }: KeptCrash): string => {
  const name = helper.replace('_', ' ');
  if (call === null) return `the ${name} ${reason === 'timeout' ? 'passed its deadline' : 'ended'} with this call in flight and no reproducer kept (event ${event})`;
  return `this call ${reason === 'timeout' ? `held the ${name} past its deadline` : `ended the ${name}`} (event ${event}, reproducer ev:${call})`;
};
const showsWhole = (call: CanvasCall): boolean => SHOWS.has(String(call.call)) && call.document !== undefined;
const sentHash = (call: CanvasCall): string => hashOf(showsWhole(call) ? { ...call, doc: undefined, session: undefined } : call);
async function revisionsOf(read: CanvasWorld | (() => Promise<CanvasWorld>), call: CanvasCall): Promise<string | null> {
  if (showsWhole(call)) return null;
  const world = typeof read === 'function' ? await read() : read;
  const docs = typeof call.doc === 'string' ? [call.doc] : world.docs;
  return hashOf(await Promise.all(docs.map(async (doc) => [doc, (await world.recorded?.(doc))?.at(-1)?.hash ?? null])));
}
type CrashCode = 'helper_crashed' | 'helper_timeout';
const codeOf = ({ reason }: KeptCrash): CrashCode => (reason === 'timeout' ? 'helper_timeout' : 'helper_crashed');
interface Death extends HelperEnd { build: Promise<string>; stderr: StderrTail; alone: boolean; recorded?: Promise<KeptCrash | undefined> }
type Answered = Obj & { death?: Death; lost?: string };
const only = (waiters: Waiting[]): boolean => waiters.filter((w) => !w.sync).length === 1;
const unasked = (waiters: Waiting[]): boolean => waiters.every((w) => w.sync);
const DEADLINE_MS = ((ms) => (Number.isSafeInteger(ms) && ms > 0 ? ms : 60_000))(Number(process.env.DEEP_HUB_TEST_CANVAS_DEADLINE_MS));
interface Queued { revises: string | undefined; whole: boolean; key: string | undefined; doc: string | undefined; alone: boolean; arrived: number; play: () => Promise<void>; answer: (reply: Obj) => void; reject: (error: unknown) => void }
const SHOWS = new Set(['deep_show', 'deep show']);
const REFUSED_IN_REPLY = new Set([...SHOWS, 'render_back']);
const idText = (id: unknown): string => (typeof id === 'string' ? id : JSON.stringify(id) ?? 'none').slice(0, 200);

/** The long-lived canvas core: render-backs and patches beside other documents', every other call alone, each session's in order, sessions taking turns (Admission and latch). */
export class Canvas {
  private core: Core | undefined;
  private readonly lanes = new Map<string, Queued[]>();
  private readonly served = new Map<string, number>();
  private turns = 0;
  private readonly playing = new Set<Queued>();
  private sending: Promise<unknown> = Promise.resolve();
  private arrivals = 0;
  private expiries = 0;
  private oneAtATime = false;
  private world = '';
  /**
   * Each document's revisions as the record held them when this core first heard of it (#1721): a core started again, as
   * after a hub restart, opens the document from them. What the core plays itself it already holds.
   */
  private readonly opened = new Map<string, Obj[]>();
  /** The record's objects that the documents and the calls this core was given name, by handle: it reads no other (#1866). */
  private readonly named = new Set<string>();
  private readonly layerLists = new Map<string, { at: unknown; layers: unknown[] }>();
  readonly played = new Set<(call: CanvasCall) => void>();
  readonly feeds = new Map<string, number>();

  constructor(private readonly evidence: string, private readonly endedOnUnmatchedReply: (replyId: string) => void = () => undefined, private readonly crashes?: HelperCrashes) {}

  private name(text: string, named = this.named): void {
    for (const [handle] of text.matchAll(HANDLE)) named.add(handle);
  }

  private start(): Core {
    if (this.core) return this.core;
    this.layerLists.clear();
    const program = canvasCore();
    const build = this.crashes?.buildOf(program) ?? Promise.resolve('');
    build.catch(() => undefined);
    const child = spawn(program, ['canvas'], { stdio: ['pipe', 'pipe', 'pipe'] });
    const stderr = new StderrTail();
    const core: Core = { child, build, stderr, waiting: [], unmatched: undefined, stopped: false, expire: () => undefined };
    // The end of what the core says on stderr, so a core that exits says why (#1495: a read its sandbox refused).
    child.stderr.on('data', (d: Buffer) => stderr.add(d));
    for (const pipe of [child.stdin, child.stdout, child.stderr]) pipe.on('error', () => undefined);
    const letGo = (): void => {
      if (this.core === core) { this.core = undefined; this.world = ''; }
      for (const w of core.waiting) { clearTimeout(w.follow); clearTimeout(w.deadline); }
    };
    core.expire = () => {
      if (this.core !== core) return;
      letGo();
      core.stopped = true;
      const waiters = core.waiting.splice(0);
      const death: Death = { exit: null, signal: 'SIGKILL', reason: 'timeout', build, stderr, alone: only(waiters) };
      for (const w of waiters) w.answer({ ok: false, code: 'helper_timeout', after_ms: DEADLINE_MS, death });
      if (unasked(waiters)) void this.crashes?.died({ ...death, helper: 'canvas_core', last: undefined });
      this.rejectWaiting();
      child.kill('SIGKILL');
    };
    createInterface({ input: child.stdout }).on('line', (line) => {
      if (this.core !== core) return;
      let value: unknown;
      try { value = JSON.parse(line); } catch { value = undefined; }
      const reply = isObj(value) ? value : undefined;
      const at = reply ? core.waiting.findIndex((w) => w.id === reply.id) : -1;
      const waiting = core.waiting[at];
      if (reply && waiting && !(waiting.sync && at > 0)) {
        core.waiting.splice(at, 1);
        clearTimeout(waiting.follow);
        clearTimeout(waiting.deadline);
        return waiting.answer(reply);
      }
      core.unmatched = idText(reply?.id);
      core.stopped = true;
      this.endedOnUnmatchedReply(core.unmatched);
      letGo();
      child.kill('SIGKILL');
    });
    const gone = (end: { exit: number | null; signal: NodeJS.Signals | null; start_error?: string }) => {
      letGo();
      // Its last words may arrive after its exit: wait for stderr's end, briefly.
      const waiters = core.waiting.splice(0);
      const clean = core.stopped || end.start_error !== undefined || (end.exit === 0 && unasked(waiters));
      const death: Death | undefined = clean ? undefined : { exit: end.exit, signal: end.signal, reason: 'exited', build, stderr, alone: only(waiters) };
      const wake = () => { const said = stderr.last(2000).trim(); for (const w of waiters.splice(0)) w.answer({ ok: false, code: 'canvas_core_exited', ...(death && { death }), ...(end.start_error === undefined ? {} : { start_error: end.start_error }), ...(core.unmatched === undefined ? {} : { unmatched: core.unmatched }), ...(said ? { said } : {}) }); };
      if (death && unasked(waiters)) child.once('close', () => void this.crashes?.died({ ...death, helper: 'canvas_core', last: undefined }));
      if (child.stderr.readableEnded) return wake();
      setTimeout(wake, 500).unref();
      child.stderr.once('end', wake);
    };
    child.once('exit', (exit, signal) => gone({ exit, signal }));
    child.once('error', (error: NodeJS.ErrnoException) => gone({ exit: null, signal: null, start_error: error.code ?? error.message }));
    this.core = core;
    return core;
  }
  private send(line: Obj, followedWhenLate = true): Promise<Answered> {
    const core = this.start();
    const id = ulid(Date.now());
    return new Promise((answer) => {
      const follow = followedWhenLate ? setTimeout(() => void this.send({ sync: true }, false), FOLLOW_A_LATE_ANSWER_MS).unref() : undefined;
      // deadline: 60 s, a hung core is stopped and its calls read helper_timeout (Liveness and recovery).
      const deadline = setTimeout(() => core.expire(), DEADLINE_MS).unref();
      core.waiting.push({ id, sync: line.sync === true, answer, follow, deadline });
      core.child.stdin.write(`${JSON.stringify({ ...line, id })}\n`);
    });
  }

  arrival(): number {
    return ++this.arrivals;
  }

  call(world: CanvasWorld | (() => Promise<CanvasWorld>), call: CanvasCall, arrived = this.arrival()): Promise<{ reply: Obj; presented?: Obj }> {
    const lane = typeof call.session === 'string' ? call.session : isObj(call.peer) ? 'you' : '';
    const revises = SHOWS.has(String(call.call)) && typeof call.doc === 'string' && (call.document !== undefined || call.patch !== undefined) ? call.doc : undefined;
    const whole = revises !== undefined && call.document !== undefined;
    const key = revises !== undefined && isObj(call.patch) && typeof call.patch.coalesce_key === 'string' ? call.patch.coalesce_key : undefined;
    const beside = (revises !== undefined && !whole) || (['render_back', 'revisions'].includes(String(call.call)) && typeof call.doc === 'string');
    const doc = beside ? String(call.doc) : undefined;
    const supersedes = (q: Queued): boolean => q.revises === revises && (whole || (key !== undefined && q.key === key));
    const superseded = (): { reply: Obj } => ({ reply: { outcome: 'superseded', superseded_by: { session: lane || null, doc: revises }, issues: [], snapshots: [] } });
    return new Promise((resolve, reject) => {
      const queue = this.lanes.get(lane) ?? [];
      if (revises !== undefined && queue.some((q) => q.revises === revises && q.arrived > arrived && (q.whole || (key !== undefined && q.key === key)))) return resolve(superseded());
      const kept = queue.filter((q) => !supersedes(q) || q.arrived > arrived);
      for (const q of queue) if (!kept.includes(q)) q.answer(superseded().reply);
      const play = () => this.play(world, call).then((done) => {
        resolve(done);
        if (call.call === 'terminal_open' && typeof call.session === 'string' && Array.isArray(call.feed)) this.feeds.set(call.session, call.feed.length);
        for (const listener of this.played) listener(call);
      }, reject);
      kept.splice(kept.filter((q) => q.arrived < arrived).length, 0, { revises, whole, key, doc, alone: !beside, arrived, play, answer: (reply) => resolve({ reply }), reject });
      this.lanes.set(lane, kept);
      this.next();
    });
  }

  private startable(turn: Queued): boolean {
    const playing = [...this.playing];
    if (turn.alone || this.oneAtATime) return !playing.length;
    return playing.every((p) => !p.alone && p.doc !== turn.doc);
  }

  private next(): void {
    for (const [lane, queue] of this.lanes) if (!queue.length) this.lanes.delete(lane);
    if (!this.lanes.size) return this.served.clear();
    for (const lane of [...this.lanes.keys()].sort((a, b) => (this.served.get(a) ?? 0) - (this.served.get(b) ?? 0))) {
      const turn = this.lanes.get(lane)![0]!;
      if (!this.startable(turn)) {
        if (turn.alone) return;
        continue;
      }
      this.lanes.get(lane)!.shift();
      this.served.set(lane, ++this.turns);
      this.playing.add(turn);
      void turn.play().finally(() => { this.playing.delete(turn); this.next(); });
      return this.next();
    }
  }

  private rejectWaiting(): void {
    this.expiries += 1;
    const error = this.behindExpired();
    for (const queue of this.lanes.values()) for (const q of queue) q.reject(error);
    this.lanes.clear();
    this.served.clear();
  }

  private behindExpired(): Error {
    return refuse('unavailable', '', `The canvas core gave no answer within its ${DEADLINE_MS / 1000} s deadline (helper_timeout) while this call waited behind it: the hub stopped it; call again, and a fresh core answers.`, 'canvas', true);
  }

  private async play(read: CanvasWorld | (() => Promise<CanvasWorld>), call: CanvasCall): Promise<{ reply: Obj; presented?: Obj }> {
    const expiries = this.expiries;
    const sent = this.sending.then(() => {
      if (this.expiries !== expiries) throw this.behindExpired();
      return this.sent(read, call);
    });
    this.sending = sent.catch(() => undefined);
    const written = await sent;
    if ('crash' in written) return { reply: crashAnswer(call, written.code, written.crash) };
    const answer = await written.answer;
    if (answer.death) {
      const { death } = answer;
      const recorded = this.sending.then(() => this.recordDeath(death, read, call));
      this.sending = recorded;
      const crash = await recorded;
      if (crash && REFUSED_IN_REPLY.has(String(call.call))) return { reply: crashAnswer(call, codeOf(crash), crash) };
      if (crash) answer.lost = lostTo(crash);
    }
    if (answer.code === 'bad_input') throw refuse('pattern', '/params/arguments', `The canvas core can't read a value of this ${String(call.call)} call. Give t and span as times such as 4.2s, size as [width, height] of whole numbers from 1 to 8192, and cursor as an earlier reply's next.`, String(call.call));
    if (answer.ok !== true || !isObj(answer.reply)) throw refuse('unavailable', '', `The canvas core gave no reply to ${String(call.call)}: ${why(answer)}${answer.lost ? `; ${answer.lost}` : ''}`, String(call.call), true);
    return { reply: answer.reply, ...(isObj(answer.presented) ? { presented: this.everyLayer(answer.presented, String(call.call)) } : {}) };
  }

  private recordDeath(death: Death, read: CanvasWorld | (() => Promise<CanvasWorld>), call: CanvasCall): Promise<KeptCrash | undefined> {
    if (!death.alone) this.oneAtATime = true;
    const last = { sent: () => sentHash(call), revisions: () => revisionsOf(read, call), reproducer: () => this.reproducer(read, call), ...(typeof call.session === 'string' && { session: call.session }) };
    return (death.recorded ??= this.crashes?.died({ ...death, helper: 'canvas_core', last: death.alone ? last : undefined }) ?? Promise.resolve(undefined));
  }

  private async reproducer(read: CanvasWorld | (() => Promise<CanvasWorld>), call: CanvasCall): Promise<Reproducer> {
    const { world } = await this.worldFor(read, call, new Map(), new Set());
    return { json: JSON.parse(JSON.stringify({ world, call })) as JsonValue };
  }

  private everyLayer(presented: Obj, call: string): Obj {
    const { layers_at: at, layers_since: since, layers_kept: kept, ...rest } = presented;
    const panel = String(rest.panel);
    const listed = Array.isArray(rest.layers) ? rest.layers : [];
    const held = this.layerLists.get(panel);
    let layers: unknown[] = listed;
    if (since !== undefined) {
      layers = [];
      for (const [from, to, count] of Array.isArray(kept) ? (kept as [number, number, number][]) : []) for (let k = 0; k < count; k++) layers[to + k] = held?.layers[from + k];
      for (const layer of listed) if (isObj(layer)) { const { index, ...entry } = layer; layers[Number(index)] = entry; }
      if (held?.at !== since || layers.includes(undefined)) {
        this.layerLists.delete(panel);
        this.stop('SIGKILL');
        throw refuse('unavailable', '', `The canvas core answered ${call} with the layers changed since a list the hub doesn't hold: the hub stopped it; call again, and a fresh core answers.`, call, true);
      }
    }
    this.layerLists.set(panel, { at, layers });
    return { ...rest, layers };
  }

  private async worldFor(read: CanvasWorld | (() => Promise<CanvasWorld>), call: CanvasCall, opened = this.opened, named = this.named): Promise<{ world: Obj; key: string }> {
    let world = typeof read === 'function' ? await read() : read;
    let reopened = false;
    for (const doc of world.docs) {
      if (opened.has(doc)) continue;
      const held = (await world.recorded?.(doc)) ?? [];
      reopened ||= held.length > 0;
      for (const { hash } of held) this.name((await world.text?.(String(hash))) ?? '', named);
      opened.set(doc, held);
    }
    if (reopened && typeof read === 'function') world = { ...world, file: (await read()).file };
    const shaped = shape(world, this.evidence, opened);
    const text = ` ${JSON.stringify(shaped)}`;
    if (opened !== this.opened || !this.world.endsWith(text)) this.name(text, named);
    this.name(JSON.stringify(call), named);
    const { objects, rev } = typeof world.record === 'function' ? await world.record(named) : { objects: world.record, rev: JSON.stringify(world.record) };
    return { world: { ...shaped, record: objects }, key: rev + text };
  }

  private async sent(read: CanvasWorld | (() => Promise<CanvasWorld>), call: CanvasCall): Promise<{ answer: Promise<Answered> } | { code: CrashCode; crash: KeptCrash }> {
    const kept = await this.crashes?.refusing('canvas_core', async () => this.core?.build ?? this.crashes!.buildOf(canvasCore()), () => sentHash(call), () => revisionsOf(read, call));
    if (kept) return { code: 'helper_crashed', crash: kept };
    if (!this.core) { this.opened.clear(); this.named.clear(); }
    const { world, key } = await this.worldFor(read, call);
    if (key !== this.world) {
      const set = await this.send({ world });
      const crash = set.death && await this.recordDeath(set.death, read, call);
      if (set.death && crash && REFUSED_IN_REPLY.has(String(call.call))) return { code: codeOf(crash), crash };
      if (set.ok !== true) throw refuse('unavailable', '', `The canvas core refused the hub's world: ${why(set)}${crash ? `; ${lostTo(crash)}` : ''}`, 'canvas', true);
      this.world = key;
    }
    return { answer: this.send({ call }) };
  }

  private stop(signal: NodeJS.Signals): void {
    if (!this.core) return;
    this.core.stopped = true;
    this.core.child.kill(signal);
  }

  close(): void {
    this.stop('SIGTERM');
  }
}

function crashAnswer(call: CanvasCall, code: CrashCode, crash: KeptCrash): Obj {
  const reason = `${lostTo(crash)}; ${crash.call === null ? 'send it again' : 'change it before you send it again'}`;
  if (!REFUSED_IN_REPLY.has(String(call.call))) throw refuse('unavailable', '', `${code}: ${reason}.`, String(call.call));
  return { outcome: 'refused', code, helper: crash.helper, event: crash.event, reproducer: crash.call && `ev:${crash.call}`, reason, issues: [], snapshots: [] };
}

/** The panel a document draws on with no world file: the app's canvas panel, the app laying its rect out in a session's page (#1454). */
const PANEL = 'main';
const PANELS = { [PANEL]: { rect: [0, 0, 800, 600] } };

/** The world as `deep-show canvas` reads it: #393's scenario fields, sessions keyed by session ID. */
function shape(world: CanvasWorld, evidence: string, opened: ReadonlyMap<string, Obj[]>): Obj {
  const sessions: Obj = {};
  for (const s of world.sessions) sessions[s.id] = { thread: s.thread, name: s.name, process: { pid: 0, start: 0 } };
  const out: Obj = { evidence, sessions, panels: PANELS, docs: Object.fromEntries(world.docs.map((doc) => [doc, { panel: PANEL }])) };
  for (const key of ['panels', 'docs', 'claims', 'window', 'card', 'fault', 'packs', 'pack_checks', 'job_tools', 'installed']) if (world.file[key] !== undefined) out[key] = world.file[key];
  // A document stored whole opens from that, as a release stored it; every other one from the record.
  for (const [doc, recorded] of opened) {
    const placed = (out.docs as Obj)[doc];
    if (recorded.length && isObj(placed) && placed.document === undefined) out.docs = { ...(out.docs as Obj), [doc]: { ...placed, recorded } };
  }
  return out;
}

/** The world file a test gives the hub (DEEP_HUB_TEST_SHOW), read again whenever it changes, as rules.json is. */
export class WorldFile {
  private seen = { key: '', value: {} as Obj };
  constructor(private readonly path: string | undefined) {}
  read(): Obj {
    if (!this.path) return {};
    let key = 'none';
    try {
      const s = statSync(this.path);
      key = `${s.ino}:${s.size}:${s.mtimeMs}`;
    } catch { /* gone: nothing minted */ }
    if (key !== this.seen.key) {
      let value: Obj = {};
      try { const parsed = JSON.parse(readFileSync(this.path, 'utf8')) as unknown; if (isObj(parsed)) value = parsed; } catch { /* unreadable: nothing */ }
      this.seen = { key, value };
    }
    return this.seen.value;
  }
}

/** The name an agent's outline shows: the world file's, by session ID or by agent; else the agent and its session. */
export function nameOf(file: Obj, session: string, agent: string): string {
  const names = isObj(file.names) ? file.names : {};
  const named = names[session] ?? names[agent];
  return typeof named === 'string' ? named : `${agentWords(agent)}: ${session.slice(0, 8)}`;
}

/**
 * A presented revision waits for the app to draw it, under the plant that makes deep_show wait for one, and gives
 * up at 2 s; without the plant the reply never waits: render-back is the headless worker's.
 */
export function waitForApp(appConnected: () => boolean): Promise<boolean> {
  return new Promise((resolve) => {
    const started = Date.now();
    const tick = () => {
      if (appConnected()) return resolve(true);
      if (Date.now() - started >= PRESENT_MS) return resolve(false);
      setTimeout(tick, 25);
    };
    tick();
  });
}

/** A diagnostic mode's fields on a deep_show call, as the canvas core takes them (#411, #427). */
const MODE_FIELDS = ['mode', 'cursor', 'item', 'reference', 'select', 'span', 'depth', 'from'] as const;

/**
 * A deep_show call's fields as the canvas core takes them (#393's): the document and a patch parsed from their JSON
 * text, and the fields left null dropped, so the core's defaults hold. With no document or patch, a render-back of
 * `rev` (any revision the document has had) at `t`, through its `camera` and with its pixel `probes` when it gives them
 * (#1401).
 */
export function showCall(args: Obj): Obj {
  const parse = (key: string): unknown => {
    const v = args[key];
    if (typeof v !== 'string') return v;
    try { return JSON.parse(v) as unknown; } catch (error) { throw refuse('type', `/params/arguments/${key}`, `Give ${key} as one JSON object's text: ${(error as Error).message}.`, v.slice(0, 200)); }
  };
  const out: Obj = { doc: args.doc };
  for (const key of ['removes', 't', 'size', 'include', 'check', 'claim', ...MODE_FIELDS] as const) if (args[key] !== null && args[key] !== undefined) out[key] = args[key];
  const document = parse('document');
  const patch = parse('patch');
  if (document !== null && document !== undefined) out.document = document;
  else if (patch !== null && patch !== undefined) out.patch = args.dry_run === true && isObj(patch) ? { ...patch, dry_run: true } : patch;
  // A diagnostic mode with no document draws the current revision (#411, #427): the canvas core's deep_show call.
  else if (typeof out.mode !== 'string') {
    const probe = Object.fromEntries((['camera', 'probes', 'sheet'] as const).filter((k) => args[k] !== null && args[k] !== undefined).map((k) => [k, args[k]]));
    return { call: 'render_back', doc: args.doc, t: flicksOf(String(args.t ?? '0s')), rev: args.rev ?? null, ...(out.size ? { size: out.size } : {}), ...probe };
  }
  if (args.dry_run === true && out.document !== undefined) out.dry_run = true;
  return out;
}
/** A time in the grammar's seconds (`4.2s`) as flicks, 705,600,000 a second; refused when it isn't one. */
function flicksOf(t: string): number {
  const m = /^(\d+(?:\.\d+)?)s$/.exec(t);
  if (!m) throw refuse('pattern', '/params/arguments/t', 'Give t in seconds, such as 0s or 4.2s.', t);
  return Math.round(Number.parseFloat(m[1]!) * 705_600_000);
}
