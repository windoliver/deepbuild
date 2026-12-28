// DeepBuild's pi package, in-process: pi's session and tool events go to the hub as hook requests, in order and off
// pi's path; the deep_* tools are native tools over the hub's socket; and an answer the hub hands over reaches the
// session through pi.sendUserMessage. It never decides anything, and nothing it reports is evidence but the events pi
// itself fired. deep-hook stays the one matcher: one long-lived `deep-hook match` reads each call against your rules, as
// a process per call would cost more than a pi event may add.
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { close, closeSync, constants, existsSync, fstatSync, lstatSync, fsync, mkdirSync, open, openSync, readFileSync, statSync, writeSync } from 'node:fs';
import net from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { plant } from './plant.js';

type Obj = Record<string, unknown>;
interface Ctx { ui: { notify(message: string, type?: 'info' | 'warning' | 'error'): void }; cwd: string; isIdle(): boolean; hasPendingMessages(): boolean; sessionManager: { getSessionId(): string; getSessionFile(): string | undefined } }
interface Pi {
  on(event: string, handler: (event: never, ctx: Ctx) => unknown): void;
  registerTool(tool: Obj): void;
  sendUserMessage(content: string, options?: { deliverAs?: 'steer' | 'followUp' }): void;
}

/** How long after an input no run started means an extension took it. */
const HANDLED_MS = 200;
/** Longer than any call the hub holds open: deep_ask and deep_wait answer "still waiting" after 40 s. */
const ANSWER_MS = 55_000;
const UNREACHABLE_MS = 1000;
const line = (value: Obj): string => `${JSON.stringify({ v: 1, ...value })}\n`;
/** A line of the hub's protocol, or nothing for one that isn't: a throw inside a socket's handler would end pi. */
function parse(text: string): Obj | undefined {
  try { const value = JSON.parse(text) as unknown; return typeof value === 'object' && value !== null ? value as Obj : undefined; } catch { return undefined; }
}

/** The hub's socket: `hub.address` in ~/.deepbuild/config.json, or the installed hub's; a worktree a dev hub serves reads that one. */
function hubSocket(cwd: string): string {
  const root = join(process.env.HOME ?? homedir(), '.deepbuild');
  const file = join(root, 'config.json');
  let hub: { address?: unknown; use?: unknown } | undefined;
  if (existsSync(file)) try { hub = (JSON.parse(readFileSync(file, 'utf8')) as { hub?: typeof hub }).hub; } catch { /* the doctor names it */ }
  const uses = typeof hub?.use === 'object' && hub.use !== null ? Object.entries(hub.use as Obj).filter(([dir]) => cwd === dir || cwd.startsWith(`${dir}/`)).sort((a, b) => b[0].length - a[0].length) : [];
  const address = uses[0]?.[1] ?? hub?.address;
  return typeof address === 'string' && address.startsWith('unix:') ? address.slice(5) : join(root, 'hub.sock');
}

const PICTURE_CAP = 5 * 1024 * 1024;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function pictures(shots: unknown, cwd: string): Obj[] {
  if (!Array.isArray(shots)) return [];
  return [...new Set(shots.map((shot) => (shot as Obj | null)?.sha256))].flatMap((sha) => {
    if (typeof sha !== 'string' || !/^[0-9a-f]{64}$/.test(sha)) return [];
    try {
      const file = join(dirname(hubSocket(cwd)), 'evidence', sha.slice(0, 2), sha.slice(2));
      if (statSync(file).size > PICTURE_CAP) return [];
      const bytes = readFileSync(file);
      return bytes.subarray(0, PNG.length).equals(PNG) ? [{ type: 'image', data: bytes.toString('base64'), mimeType: 'image/png' }] : [];
    } catch { return []; }
  });
}

/** The deep-hook setup recorded in ~/.deepbuild/config.json; none before setup. */
function hookBinary(): string | undefined {
  try {
    const hook = (JSON.parse(readFileSync(join(process.env.HOME ?? homedir(), '.deepbuild', 'config.json'), 'utf8')) as { hook?: { binary?: unknown } }).hook;
    return typeof hook?.binary === 'string' ? hook.binary : undefined;
  } catch { return undefined; }
}

/** What deep-hook read of a call: the fields of its hook request, and what holds the call with the hub away. */
interface Ruling { matched: string[]; notes?: Obj; stage?: Obj; heavy?: Obj; denials: string[]; unread?: boolean; rules_unread?: boolean }
const MATCH_MS = 1000;
/** One `deep-hook match` for the session, off pi's exit: it ends when its stdin closes. */
class Matcher {
  private child: ChildProcess | undefined;
  private readonly waiting: ((ruling?: Ruling) => void)[] = [];
  /** `build` tells one build at the path from the next, so a rebuilt deep-hook isn't left running as the old one. */
  constructor(readonly binary: string, readonly build: number) {}
  private start(): ChildProcess {
    const child = spawn(this.binary, ['match'], { stdio: ['pipe', 'pipe', 'ignore'] });
    let buffer = '';
    child.on('error', () => this.stop(child));
    child.on('exit', () => this.stop(child));
    child.stdin!.on('error', () => this.stop(child));
    child.stdout!.setEncoding('utf8').on('data', (chunk: string) => {
      if (child !== this.child) return;
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const text = buffer.slice(0, i);
        buffer = buffer.slice(i + 1);
        let ruling: Ruling | undefined;
        try { ruling = JSON.parse(text) as Ruling; } catch { /* not an answer */ }
        if (!Array.isArray(ruling?.matched) || !Array.isArray(ruling.denials)) { this.stop(child); return; }
        this.waiting.shift()?.(ruling);
      }
    });
    child.unref();
    (child.stdin as unknown as net.Socket).unref();
    (child.stdout as unknown as net.Socket).unref();
    return child;
  }
  /** `undefined` when the matcher didn't answer: the call couldn't be read against your rules. */
  ask(call: Obj): Promise<Ruling | undefined> {
    const child = this.child ??= this.start();
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.stop(child), MATCH_MS);
      this.waiting.push((ruling) => { clearTimeout(timer); resolve(ruling); });
      child.stdin!.write(`${JSON.stringify(call)}\n`);
    });
  }
  stop(child = this.child): void {
    if (!child || child !== this.child) return;
    this.child = undefined;
    child.kill();
    for (const answer of this.waiting.splice(0)) answer();
  }
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function ulid(time = Date.now()): string {
  let head = '';
  for (let i = 0; i < 10; i++) { head = CROCKFORD[time % 32]! + head; time = Math.floor(time / 32); }
  return head + [...randomBytes(16)].map((b) => CROCKFORD[b % 32]).join('');
}
const startOf = (pid: number): Promise<string> => new Promise((done) => {
  execFile('ps', ['-o', 'lstart=', '-p', String(pid)], { env: { ...process.env, LC_ALL: 'C' } }, (error, out) => done(error ? '' : out.trim()));
});

const ACK_MS = 50;
interface Fired { at: number; start: number }
const fired = (): Fired => ({ at: Date.now(), start: performance.now() });
let lastSeq = 0n;
/** A stop sends a run back at most this many times in a row, from its last tool call: Claude Code's own cap, which pi lacks. */
const CONTINUE_CAP = 8;
const ANNOUNCE_MS = 30_000;
type Reply = { exit: number; stdout: string; stderr: string };

function spool(request: string): void {
  const folder = join(process.env.HOME ?? homedir(), '.deepbuild', 'spool');
  const path = join(folder, 'spool.jsonl');
  try {
    for (let tries = 0; tries < 3; tries++) {
      let made = true;
      try { mkdirSync(folder, { mode: 0o700 }); } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') made = false;
        else mkdirSync(folder, { recursive: true, mode: 0o700 });
      }
      const dir = lstatSync(folder);
      if (!dir.isDirectory() || dir.mode & 0o022) throw Error('the spool folder is a link, or others can write it');
      let fd: number;
      let fresh = true;
      try { fd = openSync(path, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600); } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        fresh = false;
        try { fd = openSync(path, constants.O_WRONLY | constants.O_APPEND | constants.O_NOFOLLOW); } catch (again) {
          if ((again as NodeJS.ErrnoException).code === 'ENOENT') continue;
          throw again;
        }
      }
      try {
        const file = fstatSync(fd);
        if (!file.isFile() || file.nlink !== 1) throw Error('the spool file is a link to another file');
        if (writeSync(fd, request) < Buffer.byteLength(request)) continue;
        const now = lstatSync(path, { throwIfNoEntry: false });
        if (now?.dev !== file.dev || now.ino !== file.ino) continue;
      } finally { closeSync(fd); }
      for (const name of made ? [path, folder, dirname(folder)] : fresh ? [path, folder] : [path]) open(name, 'r', (error, synced) => { if (!error) fsync(synced, () => close(synced, () => undefined)); });
      return;
    }
    throw Error('the spool line was cut or moved in each of three tries');
  } catch (error) {
    process.stderr.write(`deepbuild: could not spool ${request.slice(0, 200)}: ${error instanceof Error ? error.message : String(error)}\n`);
  }
}

/**
 * One hook request on its own connection: the hub's hello, the request, its acknowledgement, its reply. `undefined`
 * when the hub can't be reached or doesn't answer in time. The hub posts a hook in the step it acknowledges it, so the
 * next one, sent only after this acknowledgement, lands after it.
 */
function sendHook(socket: string, request: string, id: string, when: Fired, acked: () => void): Promise<Reply | undefined> {
  return new Promise((resolve) => {
    const due = when.start + ACK_MS;
    let done = false;
    let timer: NodeJS.Timeout | undefined;
    let sock: net.Socket | undefined;
    let connected = false;
    let expired = false;
    const end = (value: Reply | undefined, late: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      acked();
      sock?.destroy();
      if (!value) spool(late && plant !== 'late-unmarked' ? `${request.slice(0, -2)},"late":true}\n` : request);
      resolve(value);
    };
    sock = net.connect(socket);
    sock.on('connect', () => { connected = true; if (expired) end(undefined, true); });
    timer = setTimeout(() => { if (connected) end(undefined, true); else expired = true; }, Math.max(0, due - performance.now()));
    let buffer = '';
    let greeted = false;
    sock.on('error', () => end(undefined, false));
    sock.on('close', () => end(undefined, false));
    sock.setEncoding('utf8').on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0 && !done; i = buffer.indexOf('\n')) {
        const message = parse(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (!message) continue;
        if (!greeted) {
          greeted = true;
          sock!.write(request);
        } else if ('ack' in message) {
          if (message.ack !== id) return end(undefined, false);
          acked();
          const hold = message.hold_until_ms;
          clearTimeout(timer);
          const left = typeof hold === 'number' && plant !== 'hold-cut-at-50ms' ? hold - Date.now() : due - performance.now();
          timer = setTimeout(() => end(undefined, true), Math.max(0, Math.min(left, 2 ** 31 - 1)));
        } else if ('exit' in message) end(message as Reply, false);
      }
    });
  });
}

/** One connection to the hub as this session's deep tools, as `deep mcp` holds one; pi itself is the process it proves. */
class Tools {
  private sock: net.Socket | undefined;
  private connecting: Promise<boolean> | undefined;
  private readonly waiting = new Map<string, (message: Obj) => void>();
  private ids = 0;
  closed = false;
  constructor(private readonly socket: string, private readonly cwd: string) {}
  private connect(): Promise<boolean> {
    if (this.sock) return Promise.resolve(true);
    if (this.closed) return Promise.resolve(false);
    return this.connecting ??= new Promise<boolean>((resolve) => {
      const sock = net.connect(this.socket);
      let buffer = '';
      let greeted = false;
      const fail = () => {
        clearTimeout(timer);
        sock.destroy();
        if (this.sock === sock) this.sock = undefined;
        for (const wake of this.waiting.values()) wake({ error: { remediation: 'The DeepBuild hub closed the connection; nothing was recorded. Call again once it is back.' } });
        this.waiting.clear();
        resolve(false);
      };
      const timer = setTimeout(fail, UNREACHABLE_MS);
      sock.on('error', fail);
      sock.on('close', fail);
      sock.setEncoding('utf8').on('data', (chunk: string) => {
        buffer += chunk;
        for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
          const message = parse(buffer.slice(0, i));
          buffer = buffer.slice(i + 1);
          if (!message) continue;
          if (!greeted) {
            greeted = true;
            void startOf(process.pid).then((start) => sock.write(line({ hello: 'mcp', parent: { pid: process.pid, start }, cwd: this.cwd })));
          } else if ('role' in message) {
            clearTimeout(timer);
            this.sock = sock;
            resolve(true);
          } else {
            const wake = this.waiting.get(String(message.id));
            this.waiting.delete(String(message.id));
            wake?.(message);
          }
        }
      });
    }).finally(() => { this.connecting = undefined; });
  }
  /** A method on this connection: its reply, or the refusal as `error`. */
  async call(method: string, params: Obj, ms = ANSWER_MS): Promise<Obj> {
    if (!(await this.connect()) || !this.sock) return { error: { remediation: 'The DeepBuild hub is unreachable; nothing was recorded. Call again once it is back.' } };
    const id = `pi#${++this.ids}`;
    return new Promise((resolve) => {
      const timer = ms > 0 ? setTimeout(() => { this.waiting.delete(id); resolve({ error: { remediation: 'The DeepBuild hub did not answer in time.' } }); }, ms) : undefined;
      this.waiting.set(id, (message) => { clearTimeout(timer); resolve(message); });
      this.sock!.write(line({ id, method, params }));
    });
  }
  /** Says hello again on the next call: the hub binds a connection to its session once, at hello. */
  rebind(): void {
    this.sock?.destroy();
    this.sock = undefined;
  }
  close(): void {
    this.closed = true;
    this.sock?.destroy();
  }
}

export default function deepbuild(pi: Pi): void {
  const tools = JSON.parse(readFileSync(fileURLToPath(new URL('tools.json', import.meta.url)), 'utf8')) as { name: string; description: string; inputSchema: Obj }[];
  const own = new Set(tools.map((tool) => tool.name));
  // One runtime's session: pi replaces the whole extension runtime on /new, /resume, /fork and reload.
  let ctx: Ctx | undefined;
  let session = '';
  let socket = '';
  let client: Tools | undefined;
  let version = '';
  let sending: Promise<unknown> = Promise.resolve();
  let running = 0;
  let pendingInput: { payload: Obj; timer: NodeJS.Timeout } | undefined;
  /** Answers the hub handed over that wait for a place in the session. */
  const held: { asks: string[]; text: string }[] = [];
  const delivered = new Set<string>();
  let matcher: Matcher | undefined;
  /** A call read against your rules: 'no setup' in a home with no rules to read it against, 'unread' when there are and nothing could. */
  async function read(call: Obj): Promise<Ruling | 'unread' | 'unparsed' | 'no setup'> {
    const binary = hookBinary();
    const root = join(process.env.HOME ?? homedir(), '.deepbuild');
    if (!binary) return existsSync(join(root, 'rules.json')) || existsSync(join(root, 'setup-finished.json')) ? 'unread' : 'no setup';
    let build: number;
    try { build = statSync(binary).mtimeMs; } catch { return 'unread'; }
    if (binary !== matcher?.binary || build !== matcher.build) { matcher?.stop(); matcher = new Matcher(binary, build); }
    // Once more on a fresh process: one that died between calls is no reason to hold this one.
    const ruling = await matcher.ask(call) ?? await matcher.ask(call);
    return !ruling ? 'unread' : ruling.unread ? 'unparsed' : ruling;
  }

  /** In the order pi fired them: each goes once the one before is acknowledged, so the handler that sent it doesn't wait. */
  function hook(event: string, fields: Obj, ruling?: Ruling, when = fired()): Promise<Reply | undefined> {
    const file = ctx?.sessionManager.getSessionFile();
    const payload = { hook_event_name: event, session_id: session, cwd: ctx?.cwd ?? process.cwd(), ...(file ? { transcript_path: file } : {}), ...(version ? { agent_version: version } : {}), ...fields };
    const at = BigInt(when.at) * 1_000_000n;
    lastSeq = at > lastSeq ? at : lastSeq + 1n;
    const id = ulid(when.at);
    const request = line({ agent: 'pi', event, seq: lastSeq.toString(), id, pid: process.pid, ppid: process.pid, matched: ruling?.matched ?? [], ...(ruling?.notes ? { notes: ruling.notes } : {}), ...(ruling?.stage ? { stage: ruling.stage } : {}), ...(ruling?.heavy ? { heavy: ruling.heavy } : {}), payload });
    let acked!: () => void;
    const ack = new Promise<void>((done) => { acked = done; });
    const reply = sending.then(() => sendHook(socket, request, id, when, acked));
    sending = ack;
    return reply;
  }
  const flushInput = (fields: Obj = {}): void => {
    if (!pendingInput) return;
    clearTimeout(pendingInput.timer);
    const { payload } = pendingInput;
    pendingInput = undefined;
    void hook('input', { ...payload, ...fields });
  };

  /** What became of answers, until the hub has it: a lost report would leave them open for good. */
  async function report(asks: string[], via: string, outcome: string): Promise<void> {
    const mine = client;
    for (let tries = 0; tries < 5 && mine && !mine.closed; tries++) {
      if (!(await mine.call('session.delivered', { session, asks, via, outcome })).error) return;
      await new Promise((done) => setTimeout(done, 1000).unref());
    }
  }
  /** Sent and not yet seen: pi's own message_start says one reached the session. */
  const sent: { asks: string[]; text: string; via: string; how: 'steer' | 'followUp' | undefined }[] = [];
  const reached = (entry: (typeof sent)[number]): void => {
    const at = sent.indexOf(entry);
    if (at < 0) return;
    sent.splice(at, 1);
    void report(entry.asks, entry.via, 'delivered');
  };
  /**
   * An answer sent now: a new turn when the session is idle, steered in after the running tool calls when it is busy,
   * or queued at the pre-settle boundary, the one place a run may continue.
   */
  function send(answer: { asks: string[]; text: string }, how?: 'steer' | 'followUp'): void {
    // Handed again by a hub that lost the report, which it reads once.
    if (answer.asks.every((ask) => delivered.has(ask))) {
      if (!sent.some((entry) => entry.asks.some((ask) => answer.asks.includes(ask)))) void report(answer.asks, how === 'steer' ? 'steer' : 'next_prompt', 'delivered');
      return;
    }
    for (const ask of answer.asks) delivered.add(ask);
    if (how) pi.sendUserMessage(answer.text, { deliverAs: how });
    else pi.sendUserMessage(answer.text);
    const via = how === 'steer' ? 'steer' : 'next_prompt';
    if (plant === 'waits-for-agent-start') {
      afterStart.push(() => void report(answer.asks, via, 'delivered'));
      return;
    }
    const entry = { ...answer, via, how };
    sent.push(entry);
    // A prompt an extension took starts no run and fires no message: an idle session a moment on is its one outcome.
    if (!how) setTimeout(() => { if (!gone && ctx?.isIdle() === true && running === 0) reached(entry); }, HANDLED_MS);
  }
  const afterStart: (() => void)[] = [];
  let gone = false;
  /** The person's last prompts, as pi showed them: a user message holding one of them is theirs. */
  const personInputs: string[] = [];
  /** User messages that started in this run and matched no answer sent nor the person's prompts: an answer an extension rewrote. */
  let unmatchedStarts = 0;
  /**
   * What the session can take now. A tool call running takes a steer, which reaches the model after the calls' results.
   * While only a model request runs nothing goes in: it may end in an error pi retries on its own, so the answer waits
   * for a tool call or the run's settling, and starts no competing continuation.
   */
  function place(toolsRunning: boolean): void {
    if (gone || !held.length) return;
    // pi reads idle until a prompt's input handlers return, and refuses a second prompt then: one at a time.
    const idle = ctx?.isIdle() === true && running === 0 && !pendingInput && !sent.some((entry) => !entry.how);
    if (idle) {
      const all = held.splice(0);
      send({ asks: all.flatMap((answer) => answer.asks), text: all.map((answer) => answer.text).join('\n\n') });
    } else if (toolsRunning) for (const answer of held.splice(0)) send(answer, 'steer');
    // No event says a compaction or a prompt's start has passed; a run says so itself when it settles.
    else if (running === 0) setTimeout(() => place(toolCalls > 0), 100).unref();
  }
  /** The hub's long wait for this session's answers: one at a time, asked again after each, until the session goes. */
  async function listen(mine: Tools): Promise<void> {
    let announced = 0;
    while (!mine.closed) {
      const reply = await mine.call('session.wait', { session, cwd: ctx?.cwd ?? '', push: true }, 0);
      if (mine.closed) return;
      const result = reply.result as { text?: string; asks?: string[]; exit?: string } | undefined;
      if (result?.text && result.asks) {
        // Handed again by a restarted hub while it still waits here.
        if (!held.some((answer) => answer.asks.some((ask) => result.asks!.includes(ask)))) held.push({ asks: result.asks, text: result.text });
        place(toolCalls > 0);
      } else if (result?.exit === 'session ended') return;
      else if ((reply.error as { code?: string } | undefined)?.code === 'role' && ctx?.sessionManager.getSessionFile()) {
        // A restarted hub knows this session from its next hook, and an idle session sends none: say it's here. Seldom,
        // since a hub that still refuses it, as with a second process on one session file, records every saying; and
        // never in a run, whose next hook says so and whose work a new start would count from nothing.
        if (ctx?.isIdle() === true && running === 0 && Date.now() - announced > ANNOUNCE_MS) {
          announced = Date.now();
          await hook('session_start', { source: 'resume' });
        }
        mine.rebind();
        await new Promise((done) => setTimeout(done, 1000).unref());
      } else {
        announced = 0;
        await new Promise((done) => setTimeout(done, reply.error ? 1000 : 50).unref());
      }
    }
  }
  let toolCalls = 0;

  for (const tool of tools) {
    pi.registerTool({
      name: tool.name, label: tool.name, description: tool.description, parameters: tool.inputSchema,
      async execute(_id: string, params: Obj, signal?: AbortSignal) {
        if (!client) throw Error('DeepBuild has no session here yet; call again once the session has started.');
        // An aborted call stops waiting at once: its answer comes as a message of its own, never to a call nobody reads.
        let aborted!: () => void;
        const gone = new Promise<Obj>((_, reject) => { aborted = () => reject(Error('Aborted: your answer comes as a message of its own.')); });
        const stop = () => { aborted(); void client?.call('session.stop_waiting', { session }, 5000); };
        signal?.addEventListener('abort', stop, { once: true });
        try {
          const reply = await Promise.race([client.call('mcp.call', { tool: tool.name, arguments: params }), gone]);
          if ('error' in reply) throw Error(JSON.stringify({ ...(reply.error as Obj), ...(reply.next ? { next: reply.next } : {}) }));
          // The call that returns an answer is what delivers it: only now has the session got it.
          const got = reply.result as { ask?: string; status?: string } | undefined;
          if (got?.status === 'answered' && got.ask && !delivered.has(got.ask.slice(4))) {
            delivered.add(got.ask.slice(4));
            void report([got.ask.slice(4)], 'steer', 'delivered');
          }
          const shown = tool.name === 'deep_show' ? pictures((reply.result as Obj | undefined)?.snapshots, ctx?.cwd ?? '') : [];
          return { content: [{ type: 'text', text: JSON.stringify(reply.result) }, ...shown], details: reply.result };
        } finally {
          signal?.removeEventListener('abort', stop);
        }
      },
    });
  }

  const on = (event: string, handler: (event: Obj, ctx: Ctx) => unknown): void => pi.on(event, handler as never);
  on('session_start', async (event, c) => {
    ctx = c;
    gone = false;
    // pi fires it again for a session a new runtime took over: one start, one connection.
    if (session === c.sessionManager.getSessionId()) return;
    session = c.sessionManager.getSessionId();
    socket = hubSocket(c.cwd);
    // The session it replaced names itself in its file's name; the module's state went with the old runtime.
    const previous = typeof event.previousSessionFile === 'string' ? /_([0-9a-f-]{20,})\.jsonl$/.exec(event.previousSessionFile)?.[1] : undefined;
    try { version = (await import('@earendil-works/pi-coding-agent' as string) as { VERSION?: string }).VERSION ?? ''; } catch { /* a host without it reads as unverified */ }
    // The hub needs the session's start before its tools' connection binds to it.
    await hook('session_start', { source: String(event.reason), ...(previous && previous !== session ? { parent: previous } : {}) });
    client = new Tools(socket, c.cwd);
    void listen(client);
  });
  on('session_shutdown', async (event) => {
    // pi's context throws from here on, and a timer's throw would end the session.
    gone = true;
    flushInput();
    const reason = String(event.reason);
    // What this runtime still held never reaches the session that follows.
    held.push(...sent.splice(0));
    if (reason !== 'reload' && reason !== 'quit' && held.length) void report(held.splice(0).flatMap((answer) => answer.asks), 'next_prompt', 'replaced');
    const mine = client;
    client = undefined;
    // A reload is the same session in a new runtime; only a session that goes ends.
    matcher?.stop();
    if (reason !== 'reload') await hook('session_shutdown', { reason });
    else await sending;
    mine?.close();
  });
  on('input', (event) => {
    flushInput();
    // Whether a run follows shows only afterwards: an extension after this one may take the input without one.
    const payload = { prompt: String(event.text), source: String(event.source) };
    if (payload.source !== 'extension' && payload.prompt) { personInputs.push(payload.prompt); if (personInputs.length > 8) personInputs.shift(); }
    pendingInput = { payload, timer: setTimeout(() => flushInput(ctx?.isIdle() === true ? { disposition: 'handled' } : {}), HANDLED_MS) };
    return undefined;
  });
  on('before_agent_start', () => { flushInput(); return undefined; });
  on('message_start', (event) => {
    const message = event.message as { role?: string; content?: unknown } | undefined;
    if (message?.role !== 'user') return undefined;
    const text = typeof message.content === 'string' ? message.content : JSON.stringify(message.content ?? '');
    const holds = (said: string): boolean => text.includes(JSON.stringify(said).slice(1, -1));
    let matched = false;
    for (const entry of [...sent]) if (holds(entry.text)) { reached(entry); matched = true; }
    // Not an answer as sent, not the person's words: an extension's input transform rewrote what went in.
    if (!matched && sent.length && !personInputs.some(holds)) unmatchedStarts++;
    return undefined;
  });
  on('agent_start', () => {
    flushInput();
    running++;
    stopSent = false;
    for (const report of afterStart.splice(0)) report();
    void hook('agent_start', {});
  });
  on('agent_end', () => {
    running = Math.max(0, running - 1);
    void hook('agent_end', {});
    // The planted wrong program sends what it holds at a run's end, though pi may yet retry it.
    if (plant === 'continues-on-end') for (const answer of held.splice(0)) send(answer);
  });
  on('tool_call', async (event) => {
    const name = String(event.toolName);
    // Our own native tools read as `deep mcp`'s do, so nothing downstream counts them as change.
    const when = fired();
    const call = { tool_name: own.has(name) ? `mcp__deep__${name}` : name, tool_input: (event.input ?? {}) as Obj };
    const ruling = await read({ ...call, cwd: ctx?.cwd ?? process.cwd() });
    const reply = await hook('tool_call', {
      ...call, tool_use_id: String(event.toolCallId),
      ...(event.parentToolCallId ? { parent_tool_use_id: String(event.parentToolCallId) } : {}),
    }, typeof ruling === 'string' ? undefined : ruling, { at: when.at, start: performance.now() });
    // A call deep-hook didn't read never passes for one that matched nothing, whatever the hub says. pi fires no result
    // for a call it blocks here, so this one's end is said, or the hub keeps it as running.
    if (ruling === 'unread' || ruling === 'unparsed' || (typeof ruling === 'object' && ruling.rules_unread)) {
      const reason = typeof ruling === 'object' ? ruling.denials.join('\n') : ruling === 'unread' ? 'DeepBuild blocked this: deep-hook didn\'t answer, so this call wasn\'t read against your guards. Retry; if it repeats, run `deep setup`.' : 'DeepBuild blocked this: deep-hook can\'t parse this call, so it wasn\'t read against your guards. Send it again without what can\'t be encoded.';
      void hook('tool_result', { ...call, tool_use_id: String(event.toolCallId), outcome: 'failed', error: reason });
      return { block: true, reason };
    }
    if (reply) return reply.exit !== 0 ? { block: true, reason: reply.stderr.trim() || 'DeepBuild blocked this call.' } : undefined;
    // The hub didn't answer: a fail-closed entry still holds the call, as deep-hook holds Claude Code's.
    return ruling !== 'no setup' && ruling.denials.length && plant !== 'away-lets-guarded' ? { block: true, reason: ruling.denials.join('\n') } : undefined;
  });
  on('tool_execution_start', (event) => { sentBack = 0; if (!event.parentToolCallId) { toolCalls++; place(true); } });
  on('tool_execution_end', (event) => { if (!event.parentToolCallId) toolCalls = Math.max(0, toolCalls - 1); });
  on('tool_result', (event) => {
    const name = String(event.toolName);
    // pi writes its record of nested calls after this event: what the call's context holds so far is what a handler can
    // see, and message_end brings the record pi kept. The call's after waits for it.
    if (event.parentToolCallId) {
      void hook('tool_result', after(event, name));
      return undefined;
    }
    results.set(String(event.toolCallId), () => after(event, name));
    return undefined;
  });
  const results = new Map<string, () => Obj>();
  function after(event: Obj, name: string): Obj {
    const failed = event.isError === true;
    const text = failed && Array.isArray(event.content) ? (event.content as { text?: string }[]).map((part) => part.text ?? '').join('') : '';
    return {
      tool_name: own.has(name) ? `mcp__deep__${name}` : name, tool_use_id: String(event.toolCallId), tool_input: (event.input ?? {}) as Obj, outcome: failed ? 'failed' : 'ok',
      ...(event.parentToolCallId ? { parent_tool_use_id: String(event.parentToolCallId) } : {}), ...(text ? { error: text.slice(0, 4096) } : {}),
    };
  }
  on('message_end', (event) => {
    const said = event.message as { role?: string; content?: unknown } | undefined;
    if (said?.role === 'assistant' && Array.isArray(said.content)) lastSaid = (said.content as { type?: string; text?: string }[]).flatMap((part) => (part.type === 'text' && part.text ? [part.text] : [])).join('');
    const message = event.message as { role?: string; toolCallId?: string; nestedCalls?: { complete?: boolean; calls?: unknown[] } } | undefined;
    if (message?.role !== 'toolResult' || !message.toolCallId) return undefined;
    const built = results.get(message.toolCallId);
    if (!built) return undefined;
    results.delete(message.toolCallId);
    const record = message.nestedCalls;
    // The planted wrong program normalizes an incomplete record away.
    const nested = record ? { complete: plant === 'drops-incomplete' ? true : record.complete !== false, ...(Array.isArray(record.calls) ? { calls: record.calls.length } : {}) } : undefined;
    void hook('tool_result', { ...built(), ...(nested ? { nested_calls: nested } : {}) });
    return undefined;
  });
  let stopSent = true;
  let sentBack = 0;
  let lastSaid = '';
  on('agent_before_settle', async (event) => {
    stopSent = true;
    const outcome = event.outcome === 'completed' ? 'finished' : 'failed';
    const reply = await hook('agent_before_settle', { outcome, ...(lastSaid ? { last_assistant_message: lastSaid } : {}) });
    // The hub's send-back: the only hook that may continue a run, and only the hub's words do.
    const out = reply?.stdout ? JSON.parse(reply.stdout) as { decision?: string; reason?: string; systemMessage?: string } : {};
    // The hub's verdict line is for the person, as Claude Code shows a hook's systemMessage: the model doesn't read it.
    if (out.systemMessage) ctx?.ui.notify(out.systemMessage, 'info');
    if (held.length && event.outcome === 'completed') {
      for (const answer of held.splice(0)) send(answer, 'followUp');
      // pi reads its queue when this handler returns, and sendUserMessage queues a step later.
      for (let tries = 0; tries < 100 && !ctx?.hasPendingMessages(); tries++) await new Promise((done) => setTimeout(done, 2));
    }
    // A failed run settles: a send-back would only fail again. Past the cap the verdict stands as it is.
    if (out.decision === 'block' && out.reason && event.outcome === 'completed' && sentBack++ < CONTINUE_CAP) return { continue: true, entries: [{ type: 'custom_message', customType: 'deepbuild', content: out.reason, display: true }] };
    return undefined;
  });
  on('agent_settled', (event) => {
    sentBack = 0;
    // An aborted run skips pi's pre-settle hook, and its stop is still the one a run ends with.
    if (!stopSent && event.aborted === true) void hook('agent_before_settle', { outcome: 'failed' });
    stopSent = true;
    void hook('agent_settled', {});
    running = 0;
    // What pi cleared unread, as an abort clears its queue, goes again as a turn of its own.
    // An abort leaves pi's queue as it is: what's still in it goes in with its next run.
    if (ctx?.hasPendingMessages() !== true) for (const entry of sent.splice(0)) {
      // A user message started this run that was no answer as sent and none of the person's: this one, rewritten.
      if (unmatchedStarts > 0) { unmatchedStarts--; void report(entry.asks, entry.via, 'delivered'); continue; }
      for (const ask of entry.asks) delivered.delete(ask);
      held.push({ asks: entry.asks, text: entry.text });
    }
    unmatchedStarts = 0;
    // pi goes idle only after its handlers for this event return, and no later event says so.
    const settle = (tries: number): void => {
      place(false);
      if (held.length && running === 0 && tries > 0) setTimeout(() => settle(tries - 1), 20).unref();
    };
    settle(100);
  });
}
