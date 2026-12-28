import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Asks } from '@deepbuild/asks';
import { canonicalize, isRecord as isObj, sha256Hex, type JsonValue } from '@deepbuild/contracts';
import { scrubText } from '@deepbuild/evidence';
import type { Checkouts } from '@deepbuild/gate';
import type { JobInput, JobRecord, Runner } from '@deepbuild/runner';
import { checkText, COMPARE, jobPrompt, PLAYER, quoted, shorten, theCheck } from './difference-checks.js';
import type { ForgeProvider } from './forge-port.js';
import { commandOf, type Goal, type GoalCheck, goalsOf, goalText, numberOf, type Raw } from './goal.js';
import { writeApproved } from './hub-shared.js';
import { repoOf } from './paths.js';
import type { Plant } from './plant.js';
import { argvOf, exchangesIn, textOf, type Exchange, type Reference } from './reference.js';
import { ulid } from './wire.js';
import type { WorkspaceService } from './workspaces-port.js';

type Obj = Record<string, unknown>;
interface Candidate { key: string; request: string; answer: string | null; check: string | null; sha256: string | null; outcome: 'proposed' | 'dropped' | 'kept'; why: string | null; result: string | null; against: string | null; decision: string | null }
interface Item { c: Candidate; x?: Exchange }
interface Seen { job: string | null; run: string | null; requests: number; more: number; refused: string | null; candidates: Candidate[] }
interface Pass extends Seen { ask: string; commit: string; reference: string; landed: string[] }
interface Proposal { handle: string; open: boolean; checks: string[]; option: string | null; rows: string[] }
interface State { passes: Pass[]; newest: Map<string, Candidate>; asks: Proposal[]; answered: Map<string, string>; goals: Goal[]; kept: Map<string, string> }
interface Side { dir: string; commit: string; claim: string; argv: string[] | undefined; ended(): Promise<void> }
interface Found { job: string | null; run: string | null; requests: number; differ: Exchange[]; dropped: Candidate[] }
interface OnMain { commit: string; passed: Set<string> }
interface Turn { ask: string; stopped: string | undefined; repo: string; slug: string; space: string | undefined; agents: string[]; reference: Reference; landed: string[] | undefined; session: string | undefined }

export interface DifferencesOptions {
  request: ForgeProvider['request'];
  api: string;
  token(): Promise<string | undefined>;
  login(): Promise<string | undefined>;
  raw: Raw;
  appendCore(kind: string, data: Obj, extra?: { subject?: string; evidence?: string[] }): Promise<void>;
  asks(): Asks;
  spaces(): Pick<WorkspaceService, 'tasksOf' | 'task'>;
  head(repo: string, space: string | undefined): Promise<string>;
  closed(): boolean;
  now(): number;
  plant: Plant | undefined;
  folder: string;
  runner(): Pick<Runner, 'submit' | 'wait' | 'status'>;
  checkouts(): Pick<Checkouts, 'checkout'> & { ended(checkout: { dir: string; commit: string }, run: string): Promise<void> };
  keep(bytes: Uint8Array, source: string): Promise<string>;
  fetch(sha256: string): Promise<Uint8Array>;
  run(r: { claim: string; check: string; approved: string | null; command: string; commit: string; cwd: string; env: Record<string, string> }): Promise<string>;
  ended(run: string): Promise<string>;
  output(run: string): Promise<string>;
}

const SOURCE = 'work.proposals';
const DAY = 86_400_000;
const RETRY_MS = 60_000;
const JOB_MS = 30 * 60_000;
const ROWS = 20;
const WEIGHED = 100;
const CHECK_CHARS = 50_000;
const FOLDER = '.deepbuild/goal';
const CLOSES = ['ask.answered', 'ask.defaulted', 'ask.cancelled', 'ask.moot', 'ask.superseded', 'ask.unanswerable'];
const MOVES = [...CLOSES, 'default.undone'];
const WATCHED = [...MOVES, 'ask.created', 'decision.created', 'decision.revoked', 'decision.overruled', 'decision.judged', 'work.compared', 'goal.locked', 'work.state'];
const DONE = ['PASS', 'closed', 'closed before the gate'];
const enc = new TextEncoder();
const list = (kinds: string[]): string => kinds.map((kind) => `'${kind}'`).join(', ');
const said = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const valueOf = (text: string): JsonValue => { try { return JSON.parse(text) as JsonValue; } catch { return text; } };
const scopeOf = (repo: string): string => `repo:${repoOf(repo) ?? ''}`;
const proposalsKey = (run: string): string => sha256Hex(canonicalize({ kind: SOURCE, ask: run }));
const recorded = (value: JsonValue): string => shorten(scrubText(JSON.stringify(value)), 2000);
const left = (s: Pick<State, 'answered' | 'kept'>, c: Candidate): boolean => ['allow', 'deny'].includes(s.answered.get(c.check ?? '') ?? '') || s.kept.has(c.key);
const waiting = (s: State): Candidate[] => [...s.newest.values()].filter((c) => c.outcome === 'proposed' && !left(s, c));
const droppedOn = (s: State, commit: string): Candidate[] => [...new Map(s.passes.filter((p) => p.commit === commit).flatMap((p) => p.candidates).filter((c) => c.outcome === 'dropped').map((c) => [c.key, c])).values()];

function candidateOf(command: string, request: JsonValue, answer?: JsonValue): Candidate {
  const key = sha256Hex(canonicalize({ command, request: textOf(request), ...(answer === undefined ? {} : { answer }) }));
  return {
    key, request: recorded(request), answer: answer === undefined ? null : recorded(answer), check: answer === undefined ? null : `${FOLDER}/${key.slice(0, 12)}.test.mjs`, sha256: null,
    outcome: 'dropped', why: null, result: null, against: null, decision: null,
  };
}

export async function proposalsScope(raw: Raw, ask: string): Promise<string | undefined> {
  const [row] = (await raw(`SELECT json_extract(data, '$.pinned_to.ref') AS pin FROM events WHERE id = ? AND kind = 'ask.created' AND writer = 'core'`, [ask.slice(4)])) as { pin: string }[];
  const runs = (await raw(`SELECT subject, json_extract(data, '$.repo') AS repo FROM events WHERE kind = 'start.approval' AND json_extract(data, '$.reference') IS NOT NULL`)) as { subject: string; repo: string }[];
  const run = runs.find((r) => proposalsKey(r.subject) === row?.pin);
  return run && scopeOf(run.repo);
}

export class Differences {
  private readonly turns = new Map<string, Promise<void>>();
  private readonly comparing = new Map<string, string>();
  private readonly jobs = new Map<string, string>();
  private readonly settled = new Map<string, string>();
  private readonly again = new Map<string, number>();
  private readonly refused = new Map<string, { tries: number; until: number }>();
  private readonly saved = new Set<string>();
  private readonly made = new Map<string, number>();
  private readonly waits = new Map<string, string>();
  private readonly asking = new Map<string, Promise<unknown>>();
  private readonly main = new Map<string, { landed: string; ran?: OnMain; until?: number }>();
  constructor(private readonly o: DifferencesOptions) {}

  async turn(t: Turn): Promise<void> {
    if (!this.turns.has(t.ask) && this.o.now() >= (this.again.get(t.ask) ?? 0)) void this.take(t, () => this.step(t));
    await this.turns.get(t.ask);
  }
  private take(t: Turn, work: () => Promise<void>): Promise<void> {
    const taken = work().catch((error: unknown) => {
      if (this.o.closed()) return;
      this.settled.delete(t.ask);
      this.again.set(t.ask, this.o.now() + RETRY_MS);
      this.waits.set(t.ask, `it tries again each minute: ${shorten(scrubText(said(error)), 300)}`);
      process.stderr.write(`deep hub: work run ${t.ask}'s differences: ${said(error)}\n`);
    }).finally(() => this.turns.delete(t.ask));
    this.turns.set(t.ask, taken);
    return taken;
  }

  private async step(t: Turn): Promise<void> {
    const program = `${scopeOf(t.repo)} ${t.reference.command}`;
    const [{ at }] = (await this.o.raw(`SELECT max(${WATCHED.map((kind) => `coalesce((SELECT log_pos FROM events WHERE kind = '${kind}' ORDER BY log_pos DESC LIMIT 1), 0)`).join(', ')}) AS at`)) as [{ at: number }];
    const state = [at, t.stopped, this.comparing.get(program), this.retries(t), ...(t.landed ?? [])].join();
    if (this.settled.get(t.ask) === state) return;
    const s = await this.raised(t);
    let locked = false;
    for (const a of s.asks) if (a.option === 'allow' || (a.open && this.o.plant === 'difference-adds-unapproved')) locked = (await this.approve(t, s, a)) || locked;
    if (locked) return;
    if (this.comparing.get(program) !== t.ask) {
      const due = this.due(t, s);
      const first = !due ? undefined : t.stopped ? `it waits on ${t.stopped}` : await this.ahead(t) ?? (this.comparing.has(program) ? `the comparison of ${this.comparing.get(program)!}'s run comes first` : undefined);
      if (first) this.waits.set(t.ask, first);
      else if (due) void this.look(t, s, program);
      else if (!this.refused.has(t.ask)) this.waits.delete(t.ask);
    }
    this.settled.set(t.ask, state);
  }

  private async raised(t: Turn): Promise<State> {
    let s = await this.read(t);
    for (const a of s.asks) if (a.option === 'keep' && !this.saved.has(a.handle)) { await this.keep(t, s, a); s = await this.read(t); }
    await this.propose(t, s);
    return s;
  }

  private retries(t: Turn): boolean {
    return this.o.now() >= (this.refused.get(t.ask)?.until ?? 0);
  }
  private due(t: Turn, s: State): boolean {
    const last = s.passes.at(-1);
    if (!t.landed) return false;
    if (!last || last.landed.join() !== t.landed.join()) return true;
    if (last.refused !== null) return this.retries(t);
    return last.candidates.some((c) => c.outcome === 'kept' && !s.kept.has(c.key)) || (last.more > 0 && !waiting(s).length);
  }

  private async others(t: Turn): Promise<{ ask: string; repo: string }[]> {
    if (this.o.plant === 'difference-proposed-again') return [];
    const runs = (await this.o.raw(`SELECT subject AS ask, json_extract(data, '$.repo') AS repo FROM events WHERE kind = 'start.approval' AND subject != ? AND json_extract(data, '$.reference.command') = ? ORDER BY log_pos`, [t.ask, t.reference.command])) as { ask: string; repo: string }[];
    return runs.filter((r) => scopeOf(r.repo) === scopeOf(t.repo));
  }
  private async ahead(t: Turn): Promise<string | undefined> {
    for (const run of await this.others(t)) {
      const s = await this.read(run);
      const checks = s.goals.at(-1)?.checks ?? [];
      if (waiting(s).length || [...s.answered].some(([check, option]) => option === 'allow' && !checks.some((c) => c.check === check))) return `the rows of ${run.ask}'s run come first`;
    }
    return undefined;
  }
  private async theirs(t: Turn): Promise<Map<string, string>> {
    const goals = await goalsOf(this.o.raw);
    const theirs = new Map<string, string>();
    for (const { ask } of await this.others(t)) {
      const words = new Map(((await this.o.raw(`SELECT json_extract(data, '$.issue') AS issue, json_extract(data, '$.word') AS word FROM events WHERE kind = 'work.state' AND subject = ? ORDER BY log_pos`, [ask])) as { issue: number; word: string }[]).map((r) => [r.issue, r.word]));
      for (const c of goals.get(ask) ?? []) if (!DONE.includes(words.get(numberOf(c.task)) ?? '')) theirs.set(c.check, `its check is already a task: ${c.task} of ${ask}'s run`);
    }
    return theirs;
  }

  private async read(t: { ask: string; repo: string }): Promise<State> {
    const held = async (kind: string): Promise<unknown[]> => ((await this.o.raw(`SELECT data FROM events WHERE kind = ? AND subject = ? ORDER BY log_pos`, [kind, t.ask])) as { data: string }[]).map((r) => JSON.parse(r.data) as unknown);
    const [passes, goals] = [await held('work.compared') as Pass[], await held('goal.locked') as Goal[]];
    const raised = JSON.stringify(((await this.o.raw(`SELECT 'ask:' || id AS handle FROM events WHERE kind = 'ask.created' AND writer = 'core' AND json_extract(data, '$.pinned_to.ref') = ?`, [proposalsKey(t.ask)])) as { handle: string }[]).map((r) => r.handle));
    const moves = (await this.o.raw(`SELECT log_pos, kind, json_extract(data, '$.ask') AS ask, data FROM events WHERE kind = 'plan.proposed' AND writer = 'core' AND json_extract(data, '$.ask') IN (SELECT value FROM json_each(?))
      UNION ALL SELECT log_pos, kind, subject AS ask, data FROM events WHERE kind IN (${list(MOVES)}) AND subject IN (SELECT value FROM json_each(?)) ORDER BY log_pos`, [raised, raised])) as { kind: string; ask: string; data: string }[];
    const asks = new Map<string, Proposal>();
    for (const e of moves) {
      const d = JSON.parse(e.data) as Obj;
      const a = asks.get(e.ask) ?? { handle: e.ask, open: true, checks: [], option: null, rows: [] };
      asks.set(e.ask, a);
      if (e.kind === 'default.undone') Object.assign(a, { open: true, option: null, rows: [] });
      if (!a.open) continue;
      if (e.kind === 'plan.proposed') a.checks = (d.steps as { changes: string[] }[]).map((step) => step.changes[0]!);
      if (!CLOSES.includes(e.kind)) continue;
      const yours = e.kind === 'ask.answered' && d.verified !== false && d.via !== 'session' && (d.option !== 'allow' || (d.decision === 'allow' && typeof d.token === 'string'));
      a.open = false;
      a.option = yours ? String(d.option ?? 'deny') : e.kind === 'ask.defaulted' ? 'deny' : null;
      a.rows = !a.option ? [] : Array.isArray(d.steps) ? (d.steps as number[]).map((i) => a.checks[i]!) : a.checks;
    }
    const newest = new Map(passes.flatMap((p) => p.candidates).flatMap((c): [string, Candidate][] => (c.check ? [[c.check, c]] : [])));
    return {
      passes, newest, asks: [...asks.values()], goals, kept: await this.kept(t.repo, [...newest.values()].map((c) => c.key)),
      answered: new Map([...asks.values()].flatMap((a) => a.rows.map((check): [string, string] => [check, a.option!]))),
    };
  }

  private async kept(repo: string, keys: string[]): Promise<Map<string, string>> {
    if (!keys.length || this.o.plant === 'difference-proposed-again') return new Map();
    const rows = (await this.o.raw(`SELECT key, 'decision:' || id AS handle FROM decisions WHERE state = 'active' AND scope = ? AND answer = '"keep"' AND key IN (SELECT value FROM json_each(?)) ORDER BY created DESC`, [JSON.stringify(scopeOf(repo)), JSON.stringify(keys)])) as { key: string; handle: string }[];
    return new Map(rows.map((r) => [r.key, r.handle]));
  }

  private async look(t: Turn, s: State, program: string): Promise<void> {
    this.comparing.set(program, t.ask);
    this.waits.set(t.ask, 'its comparison is running');
    const seen = await this.o.head(t.repo, t.space).then((commit) => this.compare(t, s, commit).then((x) => ({ commit, ...x }), (error: unknown) => ({ commit, job: null, run: null, requests: 0, more: 0, refused: shorten(scrubText(said(error)), 4000), candidates: [] }))).catch((error: unknown) => Error(said(error)));
    while (this.turns.has(t.ask)) await this.turns.get(t.ask);
    await this.take(t, async () => {
      if (seen instanceof Error) throw seen;
      if (this.o.closed()) return;
      const tries = seen.refused === null ? 0 : (this.refused.get(t.ask)?.tries ?? 0) + 1;
      const until = this.o.now() + RETRY_MS * 2 ** tries;
      if (tries) this.refused.set(t.ask, { tries, until }); else this.refused.delete(t.ask);
      const asked = this.o.appendCore('work.compared', { ask: t.ask, reference: t.reference.handle, landed: t.landed!, ...seen }, { subject: t.ask, evidence: seen.candidates.flatMap((c) => c.sha256 ?? []) }).then(() => this.raised(t));
      this.asking.set(t.ask, asked.catch(() => undefined));
      await asked;
      if (tries) this.waits.set(t.ask, `it tries again at ${new Date(until).toISOString()}`); else this.waits.delete(t.ask);
    });
    this.jobs.delete(t.ask);
    this.comparing.delete(program);
  }

  onMain(t: Pick<Turn, 'ask' | 'repo' | 'space'>, open: GoalCheck[], landed: string): OnMain | undefined {
    const held = this.main.get(t.ask);
    if (held?.landed === landed && this.o.now() < (held.until ?? Infinity)) return held.ran;
    const next: { landed: string; ran?: OnMain; until?: number } = { landed };
    this.main.set(t.ask, next);
    void this.ranOn(t, open).then((ran) => { next.ran = ran; }, (error: unknown) => {
      next.until = this.o.now() + RETRY_MS;
      if (!this.o.closed()) process.stderr.write(`deep hub: work run ${t.ask}'s checks on main: ${said(error)}\n`);
    });
    return undefined;
  }
  private async ranOn(t: Pick<Turn, 'repo' | 'space'>, open: GoalCheck[]): Promise<OnMain> {
    const commit = await this.o.head(t.repo, t.space);
    const main = await this.checkout(t.repo, commit);
    try {
      const runs = await Promise.all(open.map(async ({ check, sha256, task }) => ({ task, outcome: await this.o.ended(await this.o.run({ claim: main.claim, check, approved: sha256, command: commandOf(check), commit, cwd: main.dir, env: {} })) })));
      return { commit, passed: new Set(runs.filter((r) => r.outcome === 'passed').map((r) => r.task)) };
    } finally {
      await main.ended();
    }
  }

  private async compare(t: Turn, s: State, commit: string): Promise<Seen> {
    const { reference } = t;
    const result = await this.checkout(t.repo, commit);
    const against = reference.kind === 'implementation' ? await this.checkout(t.repo, reference.handle, argvOf(reference.runs!)) : await this.laid(reference, commit);
    try {
      if (reference.kind === 'recording' && this.o.plant === 'difference-compares-by-model') await this.submit(t, commit, against);
      const { job, run, requests, differ, dropped } = await (reference.kind === 'recording' ? this.fromRecording(reference, result) : this.fromJob(t, commit, against));
      const carried = waiting(s);
      const known = new Set([...carried, ...droppedOn(s, commit)].map((c) => c.key));
      const fresh = differ.map((x): Item => ({ x, c: candidateOf(reference.command, x.request, x.answer) })).filter(({ c }) => !known.has(c.key));
      const [kept, theirs] = [await this.kept(t.repo, fresh.map(({ c }) => c.key)), await this.theirs(t)];
      const queue: Item[] = [...carried.map((c) => ({ c })), ...fresh.filter(({ c }) => !left({ ...s, kept }, c) && !theirs.has(c.check!))];
      const candidates = [...dropped, ...fresh.flatMap(({ c }): Candidate[] => (kept.has(c.key) ? [{ ...c, outcome: 'kept', decision: kept.get(c.key)! }] : theirs.has(c.check!) ? [{ ...c, why: theirs.get(c.check!)! }] : []))];
      for (let weighed = 0, rows = 0; queue.length && rows < ROWS && weighed < WEIGHED && !this.o.closed();) {
        const batch = await Promise.all(queue.splice(0, ROWS - rows).map((item) => this.weigh(reference.command, item, result, against)));
        candidates.push(...batch);
        weighed += batch.length;
        rows += batch.filter((c) => c.outcome === 'proposed').length;
      }
      return { job, run, requests, more: queue.length, refused: null, candidates };
    } finally {
      await Promise.all([result.ended(), against.ended()]);
    }
  }

  private async checkout(worktree: string, commit: string, argv?: string[]): Promise<Side> {
    const claim = `claim:${ulid(this.o.now())}`;
    const made = await this.o.checkouts().checkout({ worktree, commit, dependencies: ['node_modules', '.venv'], runs: [claim] });
    return { ...made, claim, argv, ended: () => this.o.checkouts().ended(made, claim) };
  }
  private async laid(reference: Reference, commit: string): Promise<Side> {
    const dir = mkdtempSync(join(this.o.folder, 'reference-'));
    writeApproved(dir, reference.file ?? 'recording.jsonl', await this.o.fetch(reference.handle.slice(3)), 0o500);
    if (reference.kind === 'recording') writeApproved(dir, 'player.mjs', enc.encode(PLAYER), 0o500);
    return { dir, commit, claim: `claim:${ulid(this.o.now())}`, argv: reference.runs ? argvOf(reference.runs) : ['node', 'player.mjs'], ended: async () => rmSync(dir, { recursive: true, force: true }) };
  }

  private async fromRecording(reference: Reference, result: Side): Promise<Found> {
    const read = exchangesIn(await this.o.fetch(reference.handle.slice(3)));
    if (typeof read === 'string') throw Error(`${reference.name} ${read}`);
    const all = [...new Map(read.map((x) => [canonicalize([textOf(x.request), x.answer]), x])).values()];
    const { run, told } = await this.put(result, { argv: reference.command.split(/\s+/), requests: all.map((x) => textOf(x.request)), answers: all.map((x) => x.answer) });
    if (told.compared !== all.length) throw Error(`${run} compared ${String(told.compared)} of ${all.length} requests`);
    return { job: null, run, requests: all.length, differ: (told.differ as number[]).map((i) => all[i]!), dropped: [] };
  }

  private async fromJob(t: Turn, commit: string, against: Side): Promise<Found> {
    const submitted = await this.submit(t, commit, against);
    this.jobs.set(t.ask, submitted.job);
    const rec = submitted.state === 'refused' ? submitted : await this.o.runner().wait(submitted.job);
    if (rec.state !== 'finished') throw Error(`the job ${rec.job} ended ${rec.state}${rec.refused ?? rec.stop ? `: ${rec.refused ?? rec.stop!.cause}` : ''}`);
    const text = rec.result ?? '';
    const read = valueOf(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as unknown;
    if (!isObj(read) || !Array.isArray(read.requests)) throw Error(`the job ${rec.job} answered with no list of requests`);
    const named = read.requests.flatMap((r: unknown) => (isObj(r) && r.request !== undefined ? [r.request as JsonValue] : []));
    const requests = [...new Map(named.map((r) => [textOf(r), r])).values()].slice(0, ROWS);
    if (!requests.length) return { job: rec.job, run: null, requests: 0, differ: [], dropped: [] };
    const { run, told } = await this.put(against, { argv: against.argv!, requests: requests.map(textOf) });
    const answers = (told.answered as { said: string; status: number | null }[]).map((a, i) => ({ ...a, request: requests[i]! }));
    return {
      job: rec.job, run, requests: requests.length, differ: answers.filter((a) => a.status === 0).map((a) => ({ request: a.request, answer: a.said })),
      dropped: answers.filter((a) => a.status !== 0).map((a) => ({ ...candidateOf(t.reference.command, a.request), why: `the reference gave no answer: it ${a.status === null ? 'never exited by itself' : `exited ${a.status}`}` })),
    };
  }

  private submit(t: Turn, commit: string, { dir }: Side): Promise<JobRecord> {
    const { name, command, runs, handle } = t.reference;
    const inputs = [{ kind: 'result', ref: commit }, { kind: 'reference', ref: handle }, ...(this.o.plant === 'difference-reads-transcript' ? [{ kind: 'transcript', ref: `session:${t.session ?? ''}` }] : [])] as JobInput[];
    return this.o.runner().submit({
      kind: 'difference', ...(t.agents.includes('claude-code') ? { agent: 'claude-code', model: 'opus' } : { agent: 'codex' }), prompt: jobPrompt({ commit, command, name, dir, runs: runs ?? command }),
      checkout: { repo: t.repo, commit }, inputs, grant: { read: [dir] }, deadline_ms: JOB_MS,
    });
  }

  private async put(side: Side, asked: { argv: string[]; requests: string[]; answers?: JsonValue[] }): Promise<{ run: string; told: Obj }> {
    writeApproved(side.dir, `${FOLDER}/compare.mjs`, enc.encode(COMPARE), 0o500);
    writeApproved(side.dir, `${FOLDER}/compare.json`, enc.encode(JSON.stringify(asked)), 0o600);
    const run = await this.o.run({ claim: side.claim, check: 'differences', approved: null, command: `node ${FOLDER}/compare.mjs`, commit: side.commit, cwd: side.dir, env: {} });
    const outcome = await this.o.ended(run);
    const told = valueOf((await this.o.output(run)).trim()) as unknown;
    if (!isObj(told)) throw Error(`the comparison ${run} ended ${outcome}${await this.finding(run)} with nothing to read`);
    return { run, told };
  }

  private async weigh(command: string, { c, x }: Item, result: Side, against: Side): Promise<Candidate> {
    const told = JSON.stringify([x?.request, x?.answer]);
    if (scrubText(told) !== told) return { ...c, check: null, why: 'its request or its answer looks like it holds a secret, and a check and its task would show it' };
    const text = x && enc.encode(checkText(x, command.split(/\s+/)));
    if (text && text.length > CHECK_CHARS) return { ...c, check: null, why: 'its request and answer are too long for a check a task can carry' };
    const sha256 = text ? await this.o.keep(text, c.check!) : c.sha256;
    const runs = await Promise.all([result, against].map((side) => this.o.run({ claim: side.claim, check: c.check!, approved: sha256, command: commandOf(c.check!), commit: side.commit, cwd: side.dir, env: side.argv ? { DEEP_REFERENCE: JSON.stringify(side.argv) } : {} })));
    const [on, there] = await Promise.all(runs.map((run) => this.o.ended(run)));
    const read = async (i: number, where: string, outcome: string): Promise<string> => `its check ${outcome === 'passed' ? 'passes' : outcome === 'failed' ? 'fails' : `ended ${outcome}`} on ${where}${/^(passed|failed)$/.test(outcome) ? '' : await this.finding(runs[i]!)}`;
    const both = on === 'passed' && there === 'passed';
    const why = both ? 'its check passes on both' : [...(on === 'failed' ? [] : [await read(0, 'the result', on!)]), ...(there === 'passed' ? [] : [await read(1, 'the reference', there!)])].join(' and ') || null;
    const proposed = why === null || (both && this.o.plant === 'difference-keeps-unreproduced');
    return { ...c, sha256, outcome: proposed ? 'proposed' : 'dropped', why: proposed ? null : why, result: runs[0]!, against: runs[1]! };
  }
  private async finding(run: string): Promise<string> {
    const [row] = (await this.o.raw(`SELECT json_extract(data, '$.findings[0]') AS why FROM events WHERE kind = 'run.finished' AND subject = ? LIMIT 1`, [run])) as { why: string | null }[];
    return row?.why ? ` (${shorten(row.why, 300)})` : '';
  }

  private async propose(t: Turn, s: State): Promise<void> {
    const rows = waiting(s);
    const open = s.asks.filter((a) => a.open);
    if (this.o.plant === 'difference-ask-each') {
      for (const c of rows) if (!open.some((a) => a.checks.includes(c.check!))) await this.raise(t, [c], c.key);
      return;
    }
    if (open.length === 1 && open[0]!.checks.join() === rows.map((c) => c.check).join()) return;
    for (const a of open) await this.o.appendCore('ask.cancelled', { answer: 'cancel', plan_hash: null, decision: 'none' }, { subject: a.handle });
    if (rows.length) await this.raise(t, rows);
  }
  private async raise(t: Turn, rows: Candidate[], key = proposalsKey(t.ask)): Promise<void> {
    await this.o.asks().raise({ writer: 'core', actor: 'you', scope: 'you' }, SOURCE, {
      kind: 'authority', may_answer: 'trusted_path',
      question: shorten(`\`${t.reference.command}\` answers some requests differently from ${t.reference.name}, the reference you named for this run on ${t.slug}. Each row is one request, with a check that fails on the result and passes on the reference. Add the checks to the run's goal and file a task for each, keep the differences, or leave them out of this run?`, 2000),
      options: [{ id: 'allow', label: 'Add the checks and file their tasks', decision: 'allow' }, { id: 'keep', label: 'Keep the difference', decision: 'none' }, { id: 'deny', label: 'Leave them out of this run', decision: 'deny' }],
      recommended: null, deadline: this.o.now() + DAY, fallback: 'you', default: 'deny', provisional: false, owner: 'you', key, pinned_to: { kind: 'evidence', ref: proposalsKey(t.ask) },
    }, {
      steps: rows.map((c) => ({ does: `Add the check that ${quoted(valueOf(c.request))} is answered ${quoted(valueOf(c.answer!))}, as the reference answers it, and file the task that makes it pass`, changes: [c.check!, `a task in ${t.slug}`], undo: 'close the task it filed', public: true, cost: 0 })),
      diff: sha256Hex(canonicalize(rows.map((c) => c.sha256))),
    });
  }

  private async approve(t: Turn, s: State, a: Proposal): Promise<boolean> {
    if (s.goals.some((g) => g.by === a.handle)) return false;
    const { version, checks: had } = s.goals.at(-1) ?? { version: 1, checks: [] };
    const rows = (a.open ? a.checks : a.rows).flatMap((check) => s.newest.get(check) ?? []).filter((c) => !had.some((x) => x.check === c.check));
    if (!rows.length) return false;
    const goals = new Set([...(await goalsOf(this.o.raw)).values()].flat().map((c) => c.task));
    const filed = (await this.filed(t)).filter(({ n }) => !goals.has(`${t.slug}#${n}`));
    const checks = [...had];
    for (const c of rows) {
      const row = `${a.handle} ${c.check!}`;
      const task = this.made.get(row) ?? filed.find((f) => f.text.includes(c.check!))?.n ?? await this.file(t, c);
      this.made.set(row, task);
      checks.push({ check: c.check!, sha256: c.sha256!, request: textOf(valueOf(c.request)) || '""', task: `${t.slug}#${task}` });
    }
    const goal = { ask: t.ask, by: a.handle, version: version + 1, checks };
    await this.o.appendCore('goal.locked', goal, { subject: t.ask, evidence: checks.map((c) => c.sha256) });
    s.goals.push(goal);
    return true;
  }
  private async filed(t: Turn): Promise<{ n: number; text: string }[]> {
    if (t.space) return (await this.o.spaces().tasksOf(t.space)).map((x) => ({ n: x.task, text: x.criteria.join('\n') }));
    const login = await this.o.login();
    const res = await this.forge(t, '?state=open&per_page=100&page=1', { method: 'GET' });
    if (res.status !== 200) throw Error(`the forge answered ${res.status} to ${t.slug}'s issues`);
    return (await res.json() as unknown[]).filter(isObj).filter((i) => !i.pull_request && login !== undefined && isObj(i.user) && i.user.login === login).map((i) => ({ n: Number(i.number), text: String(i.body ?? '') }));
  }
  private async file(t: Turn, c: Candidate): Promise<number> {
    const request = quoted(valueOf(c.request));
    const title = shorten(`Answer ${request} as ${t.reference.name} does`, 240);
    const criterion = `${goalText(request)}, ${quoted(valueOf(c.answer!))}: \`${commandOf(c.check!)}\` passes`;
    if (t.space) return (await this.o.spaces().task(t.space, { title, criteria: [criterion] })).task;
    const body = `\`${t.reference.command}\` answers one request differently from ${t.reference.name}, the reference its work run named, and you approved the check below for it.\n\n## Acceptance criteria\n\n- [ ] ${criterion}\n\n## The check\n\n${theCheck(c.check!, await this.o.fetch(c.sha256!))}`;
    const res = await this.forge(t, '', { method: 'POST', body: { title, body } });
    const made = res.status === 201 ? await res.json() as Obj : {};
    if (typeof made.number !== 'number') throw Error(`the forge answered ${res.status} to the task of ${c.check} in ${t.slug}`);
    return made.number;
  }
  private async forge(t: Turn, query: string, call: { method: string; body?: Obj }): Promise<Response> {
    return this.o.request(this.o.api, `/repos/${t.slug}/issues${query}`, { ...call, token: await this.o.token(), signal: AbortSignal.timeout(30_000) });
  }

  private async keep(t: Turn, s: State, a: Proposal): Promise<void> {
    for (const c of a.rows.flatMap((check) => s.newest.get(check) ?? [])) {
      const made = await this.o.raw(`SELECT 1 FROM events WHERE kind = 'decision.created' AND subject = ? AND json_extract(data, '$.key') = ? LIMIT 1`, [a.handle, c.key]);
      if (!made.length) await this.o.appendCore('decision.created', { key: c.key, scope: scopeOf(t.repo), answer: 'keep', ask: a.handle }, { subject: a.handle });
    }
    this.saved.add(a.handle);
  }

  async page(r: { ask: string; repo: string }, { kind, handle, name, command }: Reference): Promise<Obj> {
    let s: State;
    let asking: Promise<unknown> | undefined;
    do {
      asking = this.asking.get(r.ask);
      await asking;
      s = await this.read(r);
    } while (asking !== this.asking.get(r.ask));
    const last = s.passes.at(-1);
    const { version, checks } = s.goals.at(-1) ?? { version: 1, checks: [] };
    const job = this.jobs.get(r.ask);
    const held = job && (await this.o.runner().status(job)).blocked?.why;
    const placed = (check: string): { ask: string | null; row: number | null } => {
      const a = s.asks.find((x) => x.open && x.checks.includes(check));
      return a ? { ask: a.handle, row: a.checks.indexOf(check) + 1 } : { ask: null, row: null };
    };
    return {
      reference: { kind, handle, name, command }, goal: { version, checks }, waits_on: held ? `its job waits: ${held}` : this.waits.get(r.ask) ?? null,
      differences: last ? {
        commit: last.commit, requests: last.requests, more: last.more, refused: last.refused, job: last.job, run: last.run,
        proposed: waiting(s).map((c) => ({ request: valueOf(c.request), answer: valueOf(c.answer!), check: c.check, sha256: c.sha256, ...placed(c.check!), result: c.result, reference: c.against })),
        dropped: droppedOn(s, last.commit).map((c) => ({ request: valueOf(c.request), why: c.why, result: c.result, reference: c.against })),
        left_out: [...s.newest.values()].flatMap((c) => { const a = s.asks.find((x) => x.option === 'deny' && x.rows.includes(c.check!)); return a ? [{ request: valueOf(c.request), ask: a.handle }] : []; }),
        kept: last.candidates.flatMap((c) => { const decision = c.outcome === 'dropped' ? undefined : c.decision ?? s.kept.get(c.key); return decision ? [{ request: valueOf(c.request), decision }] : []; }),
      } : null,
    };
  }
}
