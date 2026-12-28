import { loadavg } from 'node:os';
import { idleMark, idleSince } from '../../../scripts/benchmark.mjs';
import {
  appendTranscript, Claude, control, eventsAfter, makeHome, newSession, ours, payload, percentile, processTable, setup, startHub, stopHub,
  tag, typedPrompt, waiterProcs, waitFor, type Checkout, type Conn, type Ev, type Home, type HookRun, type Proc, type Session,
} from '../25/live/helpers.ts';

export const HELD_STOPS = 10;
export const IDLE_SESSIONS = 10;
export const WINDOW_MS = 30_000;
export const WAKE_BOUND_MS = 30_000;
const SETTLE_MS = 300;

export interface Run {
  checkout: string;
  heldMs: number[];
  wakeMs: number[];
  waiterBytes: number[];
  waiterCpuMs: number[];
  missing: { held: string[]; waiter: string[] };
  unwoken: string[];
  unheldTries: number;
  idle: number | null;
  load: { start: number; end: number };
}

interface Asking { claude: Claude; s: Session; ask: string; label: string }

class Record {
  events: Ev[] = [];
  constructor(readonly conn: Conn) {}
  async read(): Promise<Ev[]> {
    this.events.push(...(await eventsAfter(this.conn, this.events.at(-1)?.log_pos ?? 0)));
    return this.events;
  }
  seen(match: (e: Ev) => boolean, timeoutMs: number, what: string): Promise<Ev> {
    return waitFor(async () => (await this.read()).find(match), timeoutMs, what, 50);
  }
}

const timedOut = (error: unknown): boolean => error instanceof Error && /^timed out after \d+ ms waiting for /.test(error.message);
const carries = (text: string, a: Asking): boolean => text.includes(a.ask.slice(4)) || text.includes(a.label);
const stopBody = (a: Asking) => payload(a.s, 'Stop', { last_assistant_message: `Which option should I take? I asked you (${a.ask}) and am waiting for your answer.` });
const shownRuns = (runs: HookRun[]): string => JSON.stringify(runs.map((r) => ({ command: r.command.slice(0, 160), code: r.code, ended: r.ended, stdout: r.stdout.slice(0, 300), stderr: r.stderr.slice(0, 300) })));

async function answer(conn: Conn, a: Asking): Promise<number> {
  return (await conn.call('ask.answer', { ask: a.ask, option: 'b' }, 60_000)).sent;
}

async function startAsking(h: Home, record: Record, claudes: Claude[]): Promise<() => Promise<Asking>> {
  const claude = Claude.start(h);
  claudes.push(claude);
  const s = newSession(h);
  await claude.hook('SessionStart', payload(s, 'SessionStart'));
  const prompt = 'Ask me which option to take, then stop and wait for my answer.';
  typedPrompt(s, prompt);
  await claude.hook('UserPromptSubmit', payload(s, 'UserPromptSubmit', { prompt }));
  await claude.initialize();
  const t = tag(4);
  const options = [{ id: 'a', label: `Alpha ${t}` }, { id: 'b', label: `Bravo ${t}` }];
  const reply = claude.deepTool(s, 'deep_ask', { kind: 'choice', question: `Which option for ${t}?`, options, recommended: 'a', steps: null, where: null, why: null, check: null }, 180_000);
  reply.catch(() => undefined);
  const created = await record.seen((e) => e.kind === 'ask.created' && e.session === s.id, 180_000, `the hub filing ${s.id}'s deep_ask`);
  return async () => {
    const said = JSON.stringify(await reply);
    if (!/waiting/.test(said)) throw Error(`${s.id}'s deep_ask must come back still waiting with its ask open: ${said.slice(0, 600)}`);
    appendTranscript(s, { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: `Which option should I take for ${t}? I asked you through deep_ask and I'll wait for your answer.` }] } });
    return { claude, s, ask: `ask:${created.id}`, label: options[1]!.label };
  };
}

async function heldStop(a: Asking, record: Record, conn: Conn, run: Run): Promise<void> {
  for (let tries = 1; tries <= 3; tries++) {
    const after = (await record.read()).at(-1)?.log_pos ?? 0;
    let settled = false;
    const stopping = a.claude.hook('Stop', stopBody(a)).finally(() => { settled = true; });
    stopping.catch(() => undefined);
    await record.seen((e) => e.kind === 'agent.stop' && e.session === a.s.id && e.log_pos > after, 30_000, `the hub recording ${a.s.id}'s Stop`);
    const settleUntil = Date.now() + SETTLE_MS;
    await waitFor(() => settled || Date.now() >= settleUntil, 30_000, `${a.s.id}'s Stop held for ${SETTLE_MS} ms or let through`, 10);
    if (settled) { run.unheldTries++; await stopping; continue; }
    const sent = await answer(conn, a);
    const fired = await stopping;
    const continued = ours(fired.ran).find((r) => /"decision"\s*:\s*"block"/.test(r.stdout) && carries(r.stdout, a) && r.ended !== null);
    if (continued) run.heldMs.push(continued.ended! - sent);
    else run.missing.held.push(`${a.s.id}'s held Stop didn't continue with your answer to ${a.ask}: ${shownRuns(ours(fired.ran))}`);
    return;
  }
  run.missing.held.push(`${a.s.id}'s Stop went through unheld three times while its ask ${a.ask} was open, so it was never held for an answer`);
}

const bytesOf = (procs: Proc[]): number => procs.reduce((sum, p) => sum + p.rssBytes, 0);

async function waitersWait(idle: Asking[], run: Run): Promise<Asking[]> {
  const waiters = new Map<Asking, HookRun>();
  for (const a of idle) {
    const all = await a.claude.background();
    const waiter = all.find((r) => r.asyncRewake && r.ended === null);
    if (waiter) waiters.set(a, waiter);
    else run.missing.waiter.push(`no waiter of DeepBuild's was running for idle session ${a.s.id} after its Stop: ${shownRuns(all)}`);
  }
  const first = processTable();
  const peak = new Map<Asking, number>();
  let last = first;
  const sample = () => {
    last = processTable();
    for (const [a, w] of waiters) peak.set(a, Math.max(peak.get(a) ?? 0, bytesOf(waiterProcs(last, w.pid))));
  };
  for (const [a, w] of waiters) peak.set(a, bytesOf(waiterProcs(first, w.pid)));
  const windowEnd = Date.now() + WINDOW_MS;
  await waitFor(() => { sample(); return Date.now() >= windowEnd; }, WINDOW_MS + 60_000, `the waiters' ${WINDOW_MS / 1000} s window`, 1000);
  const sampled: Asking[] = [];
  for (const [a, w] of waiters) {
    const now = (await a.claude.background()).find((r) => r.pid === w.pid);
    const before = waiterProcs(first, w.pid);
    if (!now || now.ended !== null) { run.missing.waiter.push(`DeepBuild's waiter for ${a.s.id} ended while it waited: ${shownRuns(now ? [now] : [])}`); continue; }
    if (!before.length) { run.missing.waiter.push(`no process of DeepBuild's waiter for ${a.s.id} was found under the shell Claude Code started it with, pid ${w.pid}: ${w.command}`); continue; }
    const was = new Map(before.map((p) => [p.pid, p.cpuMs]));
    run.waiterBytes.push(peak.get(a)!);
    run.waiterCpuMs.push(waiterProcs(last, w.pid).reduce((sum, p) => sum + p.cpuMs - (was.get(p.pid) ?? 0), 0));
    sampled.push(a);
  }
  return sampled;
}

async function wake(a: Asking, conn: Conn, run: Run): Promise<void> {
  const sent = await answer(conn, a);
  const woke = await waitFor(async () => (await a.claude.background()).find((r) => r.asyncRewake && r.ended !== null && r.code === 2 && carries(r.stderr, a)), WAKE_BOUND_MS, `${a.s.id} waking with your answer to ${a.ask}`, 20)
    .catch((error: unknown) => { if (timedOut(error)) return undefined; throw error; });
  if (woke) { run.wakeMs.push(woke.ended! - sent); return; }
  run.wakeMs.push(WAKE_BOUND_MS);
  run.unwoken.push(`${a.s.id} wasn't woken with your answer to ${a.ask} within ${WAKE_BOUND_MS / 1000} s: ${shownRuns(await a.claude.background())}`);
}

export async function measureRun(co: Checkout): Promise<Run> {
  const mark = idleMark();
  const run: Run = { checkout: co.label, heldMs: [], wakeMs: [], waiterBytes: [], waiterCpuMs: [], missing: { held: [], waiter: [] }, unwoken: [], unheldTries: 0, idle: null, load: { start: loadavg()[0]!, end: 0 } };
  const h = makeHome(co);
  const hub = await startHub(h);
  const claudes: Claude[] = [];
  let conn: Conn | undefined;
  try {
    conn = await control(hub);
    const record = new Record(conn);
    await setup(h);
    const asking: (() => Promise<Asking>)[] = [];
    for (let i = 0; i < HELD_STOPS + IDLE_SESSIONS; i++) asking.push(await startAsking(h, record, claudes));
    const askers = await Promise.all(asking.map((done) => done()));
    for (const a of askers.slice(0, HELD_STOPS)) await heldStop(a, record, conn, run);
    const idle = askers.slice(HELD_STOPS);
    await Promise.all(idle.map((a) => a.claude.hook('Stop', stopBody(a))));
    await waitersWait(idle, run);
    for (const a of idle) await wake(a, conn, run);
  } finally {
    for (const c of claudes) c.quit();
    conn?.close();
    await stopHub(hub);
  }
  run.idle = idleSince(mark);
  run.load.end = loadavg()[0]!;
  return run;
}

export const p95 = (xs: readonly number[]): number => percentile(xs, 95);
export const p50 = (xs: readonly number[]): number => percentile(xs, 50);

export const shownRun = (r: Run): string => [
  `${r.checkout}:`,
  `held stop beyond the answer ${r.heldMs.join('/')} ms;`,
  `answer to wake ${r.wakeMs.map((x) => (x >= WAKE_BOUND_MS ? `>=${x}` : String(x))).join('/')} ms;`,
  `waiter resident memory ${r.waiterBytes.map((x) => (x / 1e6).toFixed(2)).join('/')} MB;`,
  `waiter CPU over ${WINDOW_MS / 1000} s ${r.waiterCpuMs.join('/')} ms;`,
  `${r.unheldTries} Stop(s) let through unheld and tried again;`,
  `idle cores over the run ${r.idle === null ? 'unread' : (r.idle / 1000).toFixed(2)}; one-minute load ${r.load.start.toFixed(1)} to ${r.load.end.toFixed(1)}`,
  ...[...r.missing.held, ...r.missing.waiter, ...r.unwoken].map((m) => `; ${m.slice(0, 600)}`),
].join(' ');
