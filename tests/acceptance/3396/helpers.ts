import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomUUID, X509Certificate } from 'node:crypto';
import { appendFileSync, copyFileSync, lstatSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import {
  cleanup as cleanup1338, deepOn, hubPort, machine, openLink, owner, record, REPO_LINK, restart, shown, SURFACE as JOINING, world as world1338,
  type Link, type Machine, type World,
} from '../1338/helpers.ts';
import { childEnv, CLI, deep, hookRequest, newSession, NODE, own, type Ev, type Line, type Ran, type Session } from '../16/helpers.ts';

export { record, restart, type Ev, type Line, type Ran, type World };

export const SURFACE = {
  holder: ['quotes'],
  result: 'quote.result',
  outcome: { found: 'found', missing: 'missing' },
  history: ['What did you learn this week?'],
  plants: {
    keepsQuote: 'keeps-unshared-quote',
    holderFindsAll: 'holder-finds-every-quote',
    appliesUnchecked: 'applies-unchecked',
    refusesAway: 'refuses-while-away',
    takesWord: 'takes-proposal-word',
    anyConnection: 'result-from-any-person',
    dropsShared: 'drops-shared-quote',
    historyQuotes: 'history-prints-quote',
  },
} as const;

const AGENT = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));
export const cleanup = cleanup1338;

export interface Person extends Machine { login: string; link: Link; machineId: string }
export interface Party { w: World; bob: Person; carol: Person }

interface Joined { hub: string; address: string; person: string; token: string }
function joinedOf(home: string): Joined {
  const dir = join(home, '.deepbuild', 'hubs');
  const [file] = readdirSync(dir).filter((f) => f.endsWith('.json'));
  return JSON.parse(readFileSync(join(dir, file!), 'utf8')) as Joined;
}
const keyFile = (home: string, hub: string): string => join(home, '.deepbuild', 'keys', `${hub}.key`);
const idOfMachine = (home: string, hub: string): string => createHash('sha256').update(new X509Certificate(readFileSync(`${keyFile(home, hub)}.cert`)).raw).digest('hex');

async function invite(w: World, login: string, link: Link): Promise<string> {
  const conn = await owner(w);
  try {
    const reply = await conn.call('person.invite', { person: login, repo: w.shop, address: `127.0.0.1:${link.port}` }, 30_000);
    const code = (reply.result as Line | undefined)?.invite;
    if (typeof code !== 'string' || !code) throw Error(`BLOCKED: the hub issued no invite for ${login} (#1338): ${JSON.stringify(reply)}`);
    return code;
  } finally {
    conn.close();
  }
}
export async function joinProject(w: World, login: string): Promise<Person> {
  const link = await openLink(() => hubPort(w.hub.pid));
  const code = await invite(w, login, link);
  const m = machine(w, login);
  const r = await deepOn(m, JOINING.join(REPO_LINK, code), 120_000);
  if (r.code !== 0) throw Error(`BLOCKED: ${login}'s machine didn't join the project with its invite (#1338): ${shown(r)}`);
  const joined = joinedOf(m.home);
  return { ...m, login: joined.person, link, machineId: idOfMachine(m.home, joined.hub) };
}
export async function party(plant?: string): Promise<Party> {
  const w = await world1338(plant === undefined ? {} : { plant });
  const bob = await joinProject(w, 'bob');
  const carol = await joinProject(w, 'carol');
  return { w, bob, carol };
}

export interface Hooked { lines: string[]; end: string; text: string }
export interface Outcome { ok: boolean; value: Line; text: string }
export class Agent {
  private n = 0;
  private pending = new Map<number, (line: Line) => void>();
  private constructor(private readonly child: ChildProcess, readonly person: Person) {
    let buffer = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      buffer += d;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = JSON.parse(buffer.slice(0, i)) as Line;
        buffer = buffer.slice(i + 1);
        this.pending.get(line.n as number)?.(line);
      }
    });
  }
  static start(p: Person): Agent {
    const child = spawn(NODE, [AGENT], { cwd: p.clone, env: childEnv(p.home, { PATH: p.path }), stdio: ['pipe', 'pipe', 'inherit'] });
    own(child.pid);
    return new Agent(child, p);
  }
  private send(command: Line, timeoutMs = 90_000): Promise<Line> {
    const n = ++this.n;
    return new Promise((resolve, reject) => {
      // deadline: an agent stand-in that never answers fails the step instead of hanging the test
      const timer = setTimeout(() => { this.pending.delete(n); reject(Error(`${this.person.login}'s agent stand-in gave no answer to ${command.op} in ${timeoutMs} ms`)); }, timeoutMs);
      this.pending.set(n, (line) => {
        clearTimeout(timer);
        this.pending.delete(n);
        if (line.failed) reject(Error(`${this.person.login}'s agent stand-in failed ${command.op}: ${line.failed}`));
        else resolve(line);
      });
      this.child.stdin!.write(`${JSON.stringify({ n, ...command })}\n`);
    });
  }
  async hook(session: Session, event: string, extra: Line = {}): Promise<Hooked> {
    const r = await this.send({ op: 'hook', request: hookRequest(session, event, extra), cwd: session.cwd });
    const lines = r.lines as string[];
    return { lines, end: r.end as string, text: lines.slice(1).join('\n') };
  }
  async tool(name: string, args: Line): Promise<Outcome> {
    const r = await this.send({ op: 'tool', cli: CLI, cwd: this.person.clone, name, arguments: args });
    if (r.initialize) return { ok: false, value: {}, text: `deep mcp didn't start: ${JSON.stringify(r.initialize)}` };
    if (r.silent) return { ok: false, value: {}, text: String(r.silent) };
    const reply = r.reply as Line;
    if (reply.error) return { ok: false, value: reply.error as Line, text: JSON.stringify(reply.error) };
    const result = (reply.result ?? {}) as Line;
    const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
    let parsed: Line = {};
    try { parsed = JSON.parse(text) as Line; } catch { parsed = {}; }
    const value = (result.structuredContent ?? parsed) as Line;
    return { ok: result.isError !== true, value, text: text || JSON.stringify(value) };
  }
}

export interface Working { person: Person; session: Session; agent: Agent }
export async function begin(p: Person): Promise<Working> {
  const session = newSession(p.home, 'claude-code', p.clone);
  const agent = Agent.start(p);
  for (const event of ['SessionStart', 'PreToolUse']) {
    const r = await agent.hook(session, event);
    if (r.end !== 'reply') throw Error(`BLOCKED: ${p.login}'s ${event} hook over his link to the project's hub (#1338) ended ${r.end}: ${r.lines.join(' | ')}`);
  }
  return { person: p, session, agent };
}
export const handleOf = (session: Session, message: string): string => `session:${session.id.replace(/-/g, '')}#${message}`;
export function ranInSession(wk: Working, output: string): string {
  const call = `toolu_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const message = randomUUID();
  const base = { sessionId: wk.session.id, cwd: wk.session.cwd };
  appendFileSync(wk.session.transcript, `${JSON.stringify({ type: 'assistant', uuid: randomUUID(), ...base, message: { role: 'assistant', content: [{ type: 'tool_use', id: call, name: 'Bash', input: { command: 'npm test -w shop' } }] } })}\n`);
  appendFileSync(wk.session.transcript, `${JSON.stringify({ type: 'user', uuid: message, ...base, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content: output }] } })}\n`);
  return handleOf(wk.session, message);
}

export interface Fact { target: string; line: string; quote: string }
export interface Proposal { id: string | undefined; text: string }
export async function propose(wk: Working, fact: Fact, handle: string, change = fact.line): Promise<Proposal> {
  const o = await wk.agent.tool('deep_propose', { target: fact.target, change, evidence: [{ at: handle, quote: fact.quote }] });
  const id = o.ok && typeof o.value.proposal === 'string' && o.value.proposal ? o.value.proposal : undefined;
  return { id, text: o.text };
}
export function proposed(p: Proposal, who: string): string {
  expect(p.id, `${who}'s agent's deep_propose, through deep mcp on that person's own machine, must reach the project's hub over that person's connection and be recorded as a proposal for the session; it answered: ${p.text.slice(0, 1500)}`).toBeTruthy();
  return p.id!;
}

export async function startSliceOf(wk: Working): Promise<Hooked> {
  return wk.agent.hook(wk.session, 'SessionStart', { source: 'resume' });
}
export async function until<T>(probe: () => Promise<T | undefined>, ms: number): Promise<T | undefined> {
  const end = Date.now() + ms;
  for (;;) {
    const value = await probe();
    if (value !== undefined || Date.now() > end) return value;
    // deadline: a pause between reads of a poll the caller bounds
    await new Promise<void>((resolve) => setTimeout(resolve, 500));
  }
}
export async function quietFor(ms: number): Promise<void> {
  // deadline: a held change is one that stays unapplied over this time; nothing else can show that it never applies
  await new Promise<void>((resolve) => setTimeout(resolve, ms));
}
export async function appliedWithin(wk: Working, line: string, ms: number): Promise<boolean> {
  return (await until(async () => ((await startSliceOf(wk)).text.includes(line) ? true : undefined), ms)) ?? false;
}

function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) strings(v, out);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) strings(v, out);
  return out;
}
export interface Result { event: Ev; outcome: 'found' | 'missing' }
export function resultsFor(events: readonly Ev[], handle: string): Result[] {
  const out: Result[] = [];
  for (const event of events) {
    const said = strings(event.data);
    if (!said.includes(handle)) continue;
    if (said.includes(SURFACE.outcome.found)) out.push({ event, outcome: 'found' });
    else if (said.includes(SURFACE.outcome.missing)) out.push({ event, outcome: 'missing' });
  }
  return out;
}
export const namesMachine = (text: string, p: Person): boolean => text.includes(p.machineId.slice(0, 8)) || text.toLowerCase().includes(`${p.login.toLowerCase()}'s machine`);
export const resultThere = (r: Result, p: Person): boolean => r.event.actor === p.login || namesMachine(JSON.stringify(r.event), p);
export function refusalsNaming(events: readonly Ev[], handle: string): Ev[] {
  return events.filter((e) => e.kind !== 'learn.proposed' && JSON.stringify(e.data).includes(handle) && /refus/i.test(`${e.kind} ${JSON.stringify(e.data)}`));
}
export function changesCiting(events: readonly Ev[], handle: string): Ev[] {
  return events.filter((e) => e.kind.startsWith('learn.') && Array.isArray(e.data?.evidence) && (e.data.evidence as Line[]).some((q) => q?.at === handle));
}
export async function recordWithin(w: World, enough: (events: Ev[]) => boolean, ms: number): Promise<Ev[]> {
  let last: Ev[] = [];
  await until(async () => { last = await record(w); return enough(last) ? true : undefined; }, ms);
  return last;
}

export function filesHolding(root: string, text: string): string[] {
  const needle = Buffer.from(text, 'utf8');
  const hits: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      let st;
      try { st = lstatSync(path); } catch { continue; }
      if (st.isDirectory()) walk(path);
      else if (st.isFile()) {
        let bytes: Buffer;
        try { bytes = readFileSync(path); } catch { continue; }
        if (bytes.includes(needle)) hits.push(path);
      }
    }
  };
  walk(root);
  return hits;
}

export async function history(p: Person, plant?: string): Promise<Ran> {
  return deep(p.home, SURFACE.history, { cwd: p.clone, env: { PATH: p.path, ...(plant ? { DEEP_HUB_PLANT: plant } : {}) }, timeoutMs: 90_000 });
}
export const linesNaming = (text: string, needles: readonly string[]): string[] => text.split('\n').filter((l) => needles.some((n) => l.includes(n)));
export function quoteWords(fact: Fact, also: readonly string[] = []): string[] {
  const own = `${fact.target} ${fact.line} ${also.join(' ')}`.toLowerCase();
  return [...new Set(fact.quote.split(/[^A-Za-z]+/).filter((w) => w.length >= 5 && !own.includes(w.toLowerCase())))];
}

export function holder(p: Person, plant?: string): ChildProcess {
  const child = spawn(NODE, [CLI, ...SURFACE.holder], { cwd: p.clone, env: childEnv(p.home, { PATH: p.path, DEEP_HUB_PLANT: plant }), stdio: 'ignore' });
  own(child.pid);
  return child;
}

export async function personCall(p: Person, method: string, params: Line): Promise<Line> {
  const joined = joinedOf(p.home);
  const [, host, port] = /^(.*):(\d+)$/.exec(joined.address)!;
  const sock = tls.connect({ host: host!, port: Number(port), key: readFileSync(keyFile(p.home, joined.hub), 'utf8'), cert: readFileSync(`${keyFile(p.home, joined.hub)}.cert`, 'utf8'), rejectUnauthorized: false, minVersion: 'TLSv1.3', checkServerIdentity: () => undefined });
  const lines: Line[] = [];
  let buffer = '';
  let closed = false;
  const wakers = new Set<() => void>();
  sock.setEncoding('utf8');
  sock.on('data', (chunk: string) => {
    buffer += chunk;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      try { lines.push(JSON.parse(buffer.slice(0, i)) as Line); } catch { lines.push({ unparsed: buffer.slice(0, i) }); }
      buffer = buffer.slice(i + 1);
    }
    for (const w of [...wakers]) w();
  });
  const end = () => { closed = true; for (const w of [...wakers]) w(); };
  sock.on('error', end);
  sock.on('close', end);
  const next = (count: number): Promise<Line | undefined> => new Promise((resolve) => {
    const finish = (v: Line | undefined) => { clearTimeout(timer); wakers.delete(check); resolve(v); };
    // deadline: a hub that says nothing on this connection in 15 s answered nothing
    const timer = setTimeout(() => finish(lines[count - 1]), 15_000);
    const check = () => { if (lines.length >= count) finish(lines[count - 1]); else if (closed) finish(undefined); };
    wakers.add(check);
    check();
  });
  try {
    const hello = await next(1);
    if (!hello) return { error: { remediation: `${p.login}'s machine got no hello from the hub at ${joined.address}` } };
    sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token: joined.token })}\n`);
    const role = await next(2);
    if (!role || 'error' in role) return role ?? { error: { remediation: 'the hub closed the connection at the hello' } };
    sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
    return (await next(3)) ?? { error: { remediation: `no reply to ${method}` } };
  } finally {
    sock.destroy();
  }
}

export function shareWithHub(w: World, wk: Working): string {
  const to = join(w.maya, '.claude', 'projects', basename(dirname(wk.session.transcript)), basename(wk.session.transcript));
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(wk.session.transcript, to);
  return to;
}

export function failureOf(judge: () => void): Error | undefined {
  try {
    judge();
    return undefined;
  } catch (error) {
    return error as Error;
  }
}
export function failsNaming(failure: Error | undefined, names: readonly string[], what: string): void {
  expect(failure, `${what} passed`).toBeDefined();
  expect(names.some((n) => failure!.message.includes(n)), `${what} failed without naming ${names.join(' or ')}: ${failure!.message}`).toBe(true);
}
