// The job API's hub side (#1922): deep_job lists the job kinds installed packages hold, each with the tools that passed
// its qualification and their builds, and runs a kind on a pinned tool as one runner job outside the hub's process.
// The job reads its inputs' bytes, never their paths, names or times; it changes no document, and its result is a
// reading with a receipt, never a verdict.
//
// A run is keyed by hash(tool@version, params, input hashes): the params canonical (keys sorted, every default written
// out, −0 as +0) and each input by its bytes' hash, so a rerun with the same key is a cache hit that reads the stored
// outputs and starts no process. On a miss the tool runs once, and its outputs reach the store, the cache and so an
// item only once every output check of the kind passes; a failed check returns that failure, naming the check, and
// keeps nothing. A paid tool's call waits for one authority ask, whose yes covers that call, or your standing rule for
// that tool up to a price per run; the list names each tool's price (#509). After that gate the run reserves its price
// against every budget that covers it, its tool's budget among them, and is charged once its call starts; a covering
// budget without room holds it BLOCKED with that budget's raise ask. A run its tool's host holds, such as a word an
// engine can't say, is BLOCKED with the host's cause and no ask: you change its inputs, not the host.
//
// A tool that runs off the machine (#1924) takes files only by hash from the evidence store, never by path, under each
// file's origin rule: one an agent put there waits for one ask naming its hash and the tool's host, asked once for that
// pair, and the receipt lists every file sent, by hash and host. One that runs an open model declares its weight files
// by hash and the capabilities its call needs; before each call its host reports both, a mismatch is BLOCKED with an
// unblock ask naming the file or the capability and nothing is sent, and the weight hashes are part of the key.
//
// A tool that calls a provider is never run twice for one key (#1923). It appends its submission key to the key's call
// journal before its request leaves and the provider's task ID when it answers; the hub reads that journal and never
// writes it. A key whose journal holds a call and whose outputs aren't kept made a call the hub can't know the fate
// of: a retry makes no call and is BLOCKED with one unblock ask naming the provider and the key. While a job runs, a
// second request with its key joins it, starting nothing, and a request that is cancelled leaves it; the job stops
// only once no request waits on it. A request whose session closed leaves it too, but the job runs on (#1925).
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import type { PlanInput, PlanStep } from '@deepbuild/asks';
import type { BudgetInput, Outcome, RunRequest } from '@deepbuild/budget';
import { isRecord as isObj, canonicalize, sha256Hex, type JsonValue } from '@deepbuild/contracts';
import type { License, SendBoundary, SendRequest, Receipt } from '@deepbuild/evidence';
import { kept, type ExtensionHost, type JobBytes, type JobFile } from '@deepbuild/extension-host';
import { ulid } from '@deepbuild/record';
import type { Used } from '@deepbuild/supervisor';
import type { RunningJob } from './rows.js';
import { authorityAsk } from './authority-ask.js';
import { tableRecord } from './table-record.js';

type Obj = Record<string, unknown>;
type Host = Pick<ExtensionHost, 'jobs' | 'jobParams' | 'runJobTool' | 'jobHostReport' | 'jobSecretMissing' | 'runCheck'>;
type HeldKind = ReturnType<ExtensionHost['jobs']>[number];
export function servedData(held: HeldKind, kinds: readonly HeldKind[]): Record<string, { sha256: string; value: JsonValue }> | string {
  const data: Record<string, { sha256: string; value: JsonValue }> = {};
  for (const [name, d] of Object.entries(held.descriptor.data ?? {})) {
    const served = typeof d === 'object' && 'kind' in d ? kinds.find((k) => k.kind === d.kind)?.descriptor.data?.[d.name] : d;
    if (typeof served !== 'object' || !('sha256' in served)) return `${held.kind} reads ${typeof d === 'object' && 'kind' in d ? `the job kind ${d.kind}'s data ${d.name}` : `its data ${name}`} as ${name}, which no installed package serves`;
    data[name] = { sha256: served.sha256, value: served.value };
  }
  return data;
}
type CheckSpec = Parameters<Host['runCheck']>[1];
type JobOutput = Uint8Array | { file: string };
/** Each input's hash by name, a list input's as a list in its order (#154). */
const isStored = (x: Uint8Array | JobFile): x is JobFile => 'sha256' in x;
const shaOf = (x: Uint8Array | JobFile): string => (isStored(x) ? x.sha256 : sha256Hex(x));
const bytesOf = (o: JobOutput): Uint8Array => ('file' in o ? readFileSync(o.file) : o);
const hashes = (bytes: JobBytes): Record<string, string | string[]> =>
  Object.fromEntries(Object.entries(bytes).map(([n, b]) => [n, Array.isArray(b) ? b.map(shaOf) : shaOf(b)]));
const madeWith = (tool: string, bytes: JobBytes): { tool: string; version: string; input: Record<string, string | string[]> } => ({ tool: tool.slice(0, tool.indexOf('@')), version: tool.slice(tool.indexOf('@') + 1), input: givenHashes(bytes) });
const givenHashes = (bytes: JobBytes): Record<string, string | string[]> =>
  Object.fromEntries(Object.entries(hashes(bytes)).filter(([, h]) => !Array.isArray(h) || h.length > 0));
const JOB_OUTPUT: License = { name: 'job output', allows: [] };
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const paidIssue = (kind: string, key: string): string => `deep_job ${kind} ${key}`;
/** A tool pinned by name@version: no range, tag or bare name. */
const PINNED = /^[a-z0-9][a-z0-9_-]*@\d+\.\d+\.\d+$/;
const HASH = /^[0-9a-f]{64}$/;
const DAY = 86_400_000;
/** How long the kind's output checks may take, each. */
const CHECK_MS = 60_000;
/** The planted hub job-speech-tools-enum's list of speech's tools in code (#509): the three first-party names, no other. */
const SPEECH_ENUM = ['kokoro@0.9.4', 'platform-say@1.0.0', 'azure-speech@1.0.0'];
const EU = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE'];
const OWNED = ['tool', 'version', 'input'];

interface JobDeps {
  /** The hub's folder: jobs.json keeps the cache, by key, and your standing rules. */
  root: string;
  now(): number;
  host(): Host | undefined;
  /** Puts an output's bytes in the evidence store as a DeepBuild job's, recorded: their hash. */
  keep(bytes: Uint8Array, source: string, license?: License): Promise<string>;
  files?: { keep(file: string, source: string, license?: License): Promise<string>; adopt(file: string, sha256: string): Promise<string>; at(sha: string): string };
  licenseOf(sha: string): Promise<License | undefined>;
  /** Whether the evidence store still holds a hash. */
  has(sha: string): Promise<boolean>;
  /** A file's bytes from the evidence store, by hash, checked against it. */
  read(sha: string): Promise<Uint8Array>;
  /** Records in the evidence store, as an agent's, a file it holds with no record: its origin is unknown. */
  adopt(bytes: Uint8Array): Promise<void>;
  /** The evidence store's send: files by hash only, each under its origin rule, its yes kept per file and destination. */
  send(request: SendRequest, boundary: SendBoundary): Promise<Receipt>;
  /** Raises an ask from one of the job API's sources: its handle. */
  raise(source: 'job.paid' | 'job.send' | 'job.unblock' | 'job.reencode' | 'job.pick', ask: Obj, plan?: PlanInput): Promise<string>;
  /** Shows a running job's row as it now reads (#1925), or takes it off the list once its tool's run has ended. */
  row(job: RunningJob, running: boolean): void;
  /** The ledger's reserve of a paid run's price against every budget that covers it (#509), none when none does. */
  reserve(run: RunRequest, usd: number, step: PlanStep): Promise<Outcome>;
  /** The ledger's charge of a reserved run's price, once its call starts. */
  charge(run: string, usd: number): Promise<void>;
  /** Your yes to a paid run's ask, approving a budget of that run's price for its tool (#509). */
  approve(ask: string, budget: BudgetInput): Promise<unknown>;
  fetched?(sha: string): { url: string; fetched: number } | undefined;
  readTable?(sha: string): Obj | undefined;
  table?(sha: string, record: Record<string, unknown>): Promise<void>;
  triple: string;
  plant?: string | undefined;
}
interface Cached { outputs: Record<string, string>; build: string | null; triple?: string; base?: string; kind?: string; tool?: string; readings?: Record<string, number>; identifiers?: 'keep'; made?: Obj; pick?: string; candidates?: Record<string, { outputs: Record<string, string>; made: Obj; readings: Record<string, number> }>; picked?: string; taken?: boolean; chain?: Obj[] }
interface Upstream { kind: string; tool: string; key: string | null; status: string; reason: string; check: string | null }
interface Qualification { build: string | null; fixtures: Record<string, Record<string, string>> }
interface BytesDiffer { code: 'bytes_differ'; kind: string; tool: string; key: string; held: { triple: string | null; build: string | null; outputs: Record<string, string> }; rerun: { triple: string | null; build: string | null; outputs: Record<string, string> } }
type Tool = ReturnType<Host['jobs']>[number]['tools'][number];
/** A job running for its key (#1923): what it will answer, the requests waiting on it, and its stop. */
interface Running { result: Promise<Obj>; callers: Set<string>; stop: AbortController }
interface Paid { decision: 'allow' | 'deny' | null; kind: string; key: string; usd: number; issue: string }
interface Saved { cache: Record<string, Cached>; rules: Record<string, number>; qualified?: Record<string, Record<string, Qualification>>; made?: Record<string, Obj>; paid?: Record<string, Paid> }
const digest = (v: JsonValue): string => sha256Hex(canonicalize(v));
const base64Of = (bytes: JobBytes): Record<string, string | string[]> => Object.fromEntries(Object.entries(bytes).filter(([, b]) => ![b].flat().some(isStored)).map(([n, b]) => [n, Array.isArray(b) ? b.map((x) => Buffer.from(x as Uint8Array).toString('base64')) : Buffer.from(b as Uint8Array).toString('base64')]));
const sameOutputs = (a: Record<string, string>, b: Record<string, string>): boolean => digest(a) === digest(b);
function claimed(t: Tool): string[] {
  const q = t.descriptor.qualification;
  return isObj(q) && q.same_bytes === true && Array.isArray(q.triples) ? [...new Set(q.triples.filter((x): x is string => typeof x === 'string' && !!x))].sort() : [];
}

export class Jobs {
  private saved: Saved;
  /** The authority ask each paid call waits on, by the call's key. */
  private readonly asked = new Map<string, string>();
  /** The ask each file waits on to leave for a tool's host, by its file and destination, and the pair each ask is for. */
  private readonly sendAsks = new Map<string, string>();
  private readonly sendHeld = new Map<string, string>();
  /** The pairs your yes or no answered, until the store keeps the yes or the job is refused on the no. */
  private readonly sendYes = new Set<string>();
  private readonly sendNo = new Set<string>();
  /** The unblock ask each cause raised, so one cause asks once. */
  private readonly unblocks = new Map<string, string>();
  /** The jobs running, by key: a second request with a running job's key joins it and starts nothing (#1923). */
  private readonly running = new Map<string, Running>();
  /** How each waiting request leaves its job when its caller cancels. */
  private readonly leaving = new Map<string, () => void>();
  /**
   * A paid run's ledger run by its key until its call starts, so the room your yes to a raise holds is its own, and the
   * raise ask it waits on until you answer it, so a retry asks nothing again.
   */
  private readonly spending = new Map<string, { run: string; ask?: string; budget?: string }>();
  private readonly approving = new Map<string, Promise<unknown>>();
  private readonly reencodeAsks = new Map<string, string>();
  private readonly reencodeHeld = new Map<string, string>();
  private readonly reencodeYes = new Set<string>();
  private readonly reencodeNo = new Set<string>();
  private anonymous = 0;

  constructor(private readonly d: JobDeps) {
    const file = join(d.root, 'jobs.json');
    this.saved = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Saved : { cache: {}, rules: {} };
  }
  private save(): void {
    const file = join(this.d.root, 'jobs.json');
    writeFileSync(`${file}.tmp`, `${JSON.stringify(this.saved, null, 2)}\n`);
    renameSync(`${file}.tmp`, file);
  }

  /** deep_job's list: each kind, the package that holds it, its params schema as the package installed it (#5086), and its tools, each with its package, build and price per run (#509), 0 when free. */
  list(): Obj {
    return { kinds: this.kinds().map((k) => ({ kind: k.kind, plugin: k.plugin, params: k.descriptor.schema.params, tools: k.tools.map((t) => ({ tool: t.tool, plugin: t.plugin, build: t.build, cost: { usd: t.descriptor.cost?.usd ?? 0 }, license: t.descriptor.license, same_bytes: this.sameBytes(k.kind, t), triples: Object.keys(this.records(k.kind, t)).sort() })) })) };
  }
  private records(kind: string, t: Tool): Record<string, Qualification> {
    const own = t.qualified?.triple === this.d.triple ? { [this.d.triple]: { build: t.build, fixtures: t.qualified.fixtures } } : {};
    return { ...this.saved.qualified?.[`${kind} ${t.tool}`], ...own };
  }
  private sameBytes(kind: string, t: Tool): boolean {
    const claims = claimed(t);
    if (claims.length < 2 || !claims.includes(this.d.triple)) return false;
    const held = this.records(kind, t);
    const ran = claims.filter((c) => held[c]);
    if (this.d.plant === 'job-same-bytes-one-triple') return ran.length > 0;
    if (ran.length < claims.length) return false;
    if (this.d.plant === 'job-same-bytes-unchecked') return true;
    const first = digest(held[claims[0]!]!.fixtures);
    return ran.every((c) => digest(held[c]!.fixtures) === first);
  }
  /** The kinds installed packages hold, with their qualified tools; the planted hub keeps speech's as a list in code. */
  private kinds(): ReturnType<Host['jobs']> {
    const all = this.d.host()?.jobs() ?? [];
    return this.d.plant === 'job-speech-tools-enum' ? all.map((k) => (k.kind === 'speech' ? { ...k, tools: k.tools.filter((t) => SPEECH_ENUM.includes(t.tool)) } : k)) : all;
  }
  /** `job.rule`: your standing rule for a paid tool, the most a run of it may cost with no ask. */
  rule(tool: string, usd: number): Obj {
    this.saved.rules[tool] = usd;
    this.save();
    return { tool, usd };
  }
  async exportTo(folder: string): Promise<Obj> {
    const files = join(folder, 'files');
    mkdirSync(files, { recursive: true });
    const outputs: (Cached & { key: string })[] = [];
    for (const [key, c] of Object.entries(this.saved.cache)) {
      if (c.base === undefined || !(await Promise.all(Object.values(c.outputs).map((sha) => this.d.has(sha)))).every(Boolean)) continue;
      for (const sha of Object.values(c.outputs)) writeFileSync(join(files, sha), await this.d.read(sha));
      outputs.push({ key, ...c });
    }
    const qualified: Record<string, Record<string, Qualification>> = { ...this.saved.qualified };
    for (const k of this.kinds()) for (const t of k.tools) qualified[`${k.kind} ${t.tool}`] = this.records(k.kind, t);
    writeFileSync(join(folder, 'jobs.json'), `${JSON.stringify({ v: 1, triple: this.d.triple, outputs, qualified }, null, 2)}\n`);
    return { folder, outputs: outputs.length, qualified: Object.values(qualified).reduce((n, r) => n + Object.keys(r).length, 0) };
  }
  async importFrom(folder: string): Promise<Obj> {
    let given: { outputs?: unknown; qualified?: unknown };
    try { given = JSON.parse(readFileSync(join(folder, 'jobs.json'), 'utf8')) as typeof given; } catch (e) { return { status: 'refused', reason: `${folder} holds no job export (jobs.json): ${message(e)}` }; }
    let records = 0;
    const qualified = (this.saved.qualified ??= {});
    for (const [tool, byTriple] of Object.entries(isObj(given.qualified) ? given.qualified : {})) {
      if (!isObj(byTriple)) continue;
      for (const [triple, q] of Object.entries(byTriple)) {
        if (triple === this.d.triple || qualified[tool]?.[triple] || !isObj(q) || !isObj(q.fixtures)) continue;
        (qualified[tool] ??= {})[triple] = { build: typeof q.build === 'string' ? q.build : null, fixtures: q.fixtures as Qualification['fixtures'] };
        records++;
      }
    }
    const notices: BytesDiffer[] = [];
    let taken = 0;
    const refused: string[] = [];
    for (const o of Array.isArray(given.outputs) ? given.outputs.filter(isObj) : []) {
      const { base, kind, tool, triple } = o;
      const pinned = this.kinds().find((k) => k.kind === kind)?.tools.find((t) => t.tool === tool);
      const unpinned = this.d.plant === 'job-key-no-triple' || (!!pinned && this.sameBytes(String(kind), pinned) && this.d.plant !== 'job-key-keeps-triple');
      const key = unpinned && typeof base === 'string' ? base : o.key;
      const outputs = isObj(o.outputs) ? o.outputs : {};
      const build = typeof o.build === 'string' ? o.build : null;
      if (typeof key !== 'string' || typeof base !== 'string' || typeof kind !== 'string' || typeof tool !== 'string' || typeof triple !== 'string' || !Object.keys(outputs).length) { refused.push(`${String(key)}: not an exported output`); continue; }
      const kept: Record<string, string> = {};
      for (const [name, sha] of Object.entries(outputs)) {
        let bytes: Uint8Array | undefined;
        try { bytes = typeof sha === 'string' && HASH.test(sha) ? new Uint8Array(readFileSync(join(folder, 'files', sha))) : undefined; } catch { bytes = undefined; }
        if (!bytes || sha256Hex(bytes) !== sha) { refused.push(`${key}: its ${name}'s bytes don't match ${String(sha)}`); break; }
        kept[name] = sha;
      }
      if (Object.keys(kept).length !== Object.keys(outputs).length) continue;
      const entry: Cached = { outputs: kept, build, triple, base, kind, tool };
      const rerun = { triple, build, outputs: kept };
      const held = Object.entries(this.saved.cache).filter(([k, c]) => (k === key || c.base === base) && !sameOutputs(c.outputs, kept));
      const swapped = this.d.plant === 'job-rerun-swapped';
      if (!swapped) for (const [, c] of held) notices.push({ code: 'bytes_differ', kind, tool, key, held: { triple: c.triple ?? null, build: c.build, outputs: c.outputs }, rerun });
      const holds = this.saved.cache[key];
      if (holds && (sameOutputs(holds.outputs, kept) || !swapped)) continue;
      for (const [name, sha] of Object.entries(kept)) {
        if (await this.d.keep(readFileSync(join(folder, 'files', sha)), `job:${kind}/${tool}#${name}`) !== sha) throw Error(`the evidence store kept ${name} of ${key} under another hash`);
      }
      this.saved.cache[key] = entry;
      if (swapped) for (const [k, c] of held) this.saved.cache[k] = { ...c, outputs: kept };
      taken++;
    }
    this.save();
    return { folder, taken, records, differed: notices.length, refused, ...(notices.length ? { notices } : {}) };
  }
  /** Your answer to a paid call's authority ask: true when it was one. A yes lets that call run once. */
  answered(ask: string, decision: string, option: string | null = null): boolean {
    if (option === 'done') for (const [cause, open] of this.unblocks) if (open === ask) this.unblocks.delete(cause);
    const picking = Object.values(this.saved.cache).find((c) => c.candidates && c.pick === ask);
    if (picking) {
      const outputs = option === null ? undefined : picking.candidates![option]?.outputs;
      if (outputs) {
        picking.picked = option!;
        picking.outputs = outputs;
        this.save();
      }
      return true;
    }
    const single = Object.values(this.saved.cache).find((c) => !c.candidates && c.pick === ask);
    if (single) {
      single.taken = option === 'take';
      this.save();
      return true;
    }
    const reencode = this.reencodeHeld.get(ask);
    if (reencode !== undefined) {
      this.reencodeHeld.delete(ask);
      this.reencodeAsks.delete(reencode);
      (decision === 'allow' ? this.reencodeYes : this.reencodeNo).add(reencode);
      return true;
    }
    const pair = this.sendHeld.get(ask);
    if (pair !== undefined) {
      this.sendHeld.delete(ask);
      this.sendAsks.delete(pair);
      (decision === 'allow' ? this.sendYes : this.sendNo).add(pair);
      return true;
    }
    // A raise a paid run waits on: the ledger reads your answer from the record, and the run's retry reserves again.
    const raised = [...this.spending.values()].find((s) => s.ask === ask);
    if (raised) {
      delete raised.ask;
      return true;
    }
    const paid = this.saved.paid?.[ask];
    if (!paid) return false;
    const { key } = paid;
    paid.decision = decision === 'allow' ? 'allow' : 'deny';
    this.save();
    // #509: your yes to a paid run approves a budget of its price for that run's key alone, which its reserve then holds.
    if (decision === 'allow' && paid.issue === paidIssue(paid.kind, key)) {
      this.approving.set(key, this.d.approve(ask, { scope: { kind: 'issue', ref: paidIssue(paid.kind, key) }, runs: 1, cap_usd: paid.usd, ends: this.d.now() + DAY }).catch(() => undefined));
    }
    return true;
  }

  /**
   * A request's caller gone (#1923): it leaves the job it waits on. A cancelled request's job stops only once no
   * request waits on it, so a joiner's cancel never stops the job for the request that started it. A request whose
   * connection `closed`, its session gone, stops nothing: the job runs on and its row keeps counting (#1925).
   */
  gone(caller: string, closed = false): void {
    this.leaving.get(caller)?.();
    for (const job of this.running.values()) {
      if (!job.callers.delete(caller) || closed) continue;
      if (job.callers.size === 0 || this.d.plant === 'job-joiner-cancels-job') job.stop.abort();
    }
  }

  /** deep_job's run: done with its outputs by hash and a receipt, held on an ask, refused, BLOCKED, or failed naming why. */
  async run(args: Obj, caller: string = `anonymous#${++this.anonymous}`, task?: string): Promise<Obj> {
    const host = this.d.host();
    const refused = (reason: string): Obj => ({ status: 'refused', reason });
    if (!host) return refused('the hub has no extension host yet; try again once it is ready');
    const { kind, tool, params: text, inputs } = args;
    const held = this.kinds().find((k) => k.kind === kind);
    if (typeof kind !== 'string' || !held) return refused(`no installed package registers the job kind ${String(kind)}`);
    const pinned = held.tools.find((t) => t.tool === tool);
    if (typeof tool === 'string' && PINNED.test(tool) && !pinned && held.descriptor.runner) {
      return this.blocked(`runner ${kind} ${tool}`, {
        cause: `${kind} runs ${tool} only through the private runner, and no runner plug-in that holds ${tool} is installed`,
        question: `${tool} can't run for ${kind}: it runs only through the private runner, and none that holds it is installed. Install the runner?`,
        steps: [`Install the private runner's plug-in, kept outside the public repo, with ${tool} for ${kind}`, `Run the job on ${tool} again`],
        where: 'the private runner, outside the public repo', why: `${kind} runs an outside tool only through the private runner`, proves: `deep_job listing ${tool} for ${kind}`,
      });
    }
    if (typeof tool === 'string' && PINNED.test(tool) && !pinned && held.descriptor.outside) {
      return this.blocked(`outside ${kind} ${tool}`, {
        cause: `${kind} runs ${tool} as a tool you install, which DeepBuild never bundles or downloads, and no installed package holds ${tool}; nothing ran`,
        question: `${tool} can't run for ${kind}: no installed package holds it, and DeepBuild never bundles or downloads it. Install it?`,
        steps: [`Install ${tool} on this machine, with a package that joins it to ${kind} through deep.registerJobTool`, `Run the job on ${tool} again`],
        where: 'this machine', why: `${kind} runs only a tool you install, as its own process`, proves: `deep_job listing ${tool} for ${kind}`,
      });
    }
    if (typeof tool !== 'string' || !PINNED.test(tool) || !pinned) {
      return refused(`deep_job runs only a tool of ${kind} pinned by name@version as its list names one (${held.tools.map((t) => t.tool).join(', ') || 'none qualified'}); ${JSON.stringify(tool)} isn't one, and nothing ran`);
    }
    let params: Record<string, JsonValue>;
    try {
      params = host.jobParams(kind, text === null || text === undefined ? {} : JSON.parse(String(text)));
    } catch (e) {
      return refused(`${kind}'s params: ${message(e)}`);
    }
    const unstated = (held.descriptor.honoured ?? []).find((f) => [params[f]].flat().some((v) => v !== undefined && v !== null) && !(pinned.descriptor.honours ?? []).includes(f));
    if (unstated) return refused(`${tool} doesn't state that it honours ${unstated}, which this job of ${kind} sets; it never runs with ${unstated} dropped, and nothing ran`);
    const declared = Object.keys(held.descriptor.schema.inputs);
    // An input declared `many` (#154) takes its name once per file, in order, and none at all for an empty list.
    const many = (name: string): boolean => held.descriptor.schema.inputs[name]?.many === true;
    let given = Array.isArray(inputs) ? inputs.filter(isObj) : [];
    if (held.descriptor.expand) {
      const planned = await this.plan(host, kind, tool, params, given);
      if (!Array.isArray(planned)) return planned;
      given = [...given, ...planned.filter((p) => !given.some((g) => g.name === p.name))];
    }
    const url = 'url' in pinned.descriptor.run ? pinned.descriptor.run.url : undefined;
    const where = pinned.host ?? '';
    // Off the machine a file goes only by hash: an input naming a path is refused before any file is read.
    if (url && given.some((i) => i.path !== undefined && i.path !== null)) return refused(`${tool} runs off the machine on ${where}, so it takes files only by hash from the evidence store, as inputs [{name, sha256}], never by path; nothing was read or sent`);
    const bytes: JobBytes = Object.fromEntries(declared.filter(many).map((n) => [n, []]));
    const chained: { name: string; upstream: Upstream; passed: string | null; fed: string }[] = [];
    const chain: Obj[] = [];
    for (const i of given) {
      const name = String(i.name);
      if (!declared.includes(name) || (bytes[name] && !many(name))) return refused(`${kind} takes the inputs ${declared.join(', ')}, each once; ${JSON.stringify(i.name)} isn't one of them, or comes twice`);
      let file: Uint8Array | JobFile;
      if (held.descriptor.schema.inputs[name]?.by_file) {
        const { files } = this.d;
        const named = typeof i.sha256 === 'string' && HASH.test(i.sha256) ? i.sha256 : undefined;
        if (!files || (!named && !(typeof i.path === 'string' && isAbsolute(i.path)))) return refused(`the input ${name} is given by file, by its SHA-256 in the evidence store or its absolute path`);
        let sha: string;
        try { sha = named ?? await this.storedFile(String(i.path), files); } catch (e) { return refused(`the input ${name} can't be read: ${message(e)}`); }
        if (!(await this.d.has(sha)) || !existsSync(files.at(sha))) return refused(`the input ${name}: the evidence store holds no whole file ${sha}`);
        file = { file: files.at(sha), sha256: sha };
      } else if (isObj(i.job)) {
        if (url) return refused(`${tool} runs off the machine on ${where}, so it takes files only by hash from the evidence store, never another job's output in a chain; nothing was read or sent`);
        const up = await this.run(i.job, caller, task);
        const upstream = this.upstreamOf(i.job, up);
        const out = isObj(up.outputs) ? up.outputs[String(i.output)] : undefined;
        let sha = up.status === 'done' && isObj(out) && typeof out.sha256 === 'string' ? out.sha256 : undefined;
        if (up.status === 'done' && !sha) return refused(`the input ${name} names the output ${JSON.stringify(i.output)} of ${upstream.kind}, which writes ${Object.keys(isObj(up.outputs) ? up.outputs : {}).join(', ')}`);
        const passed = sha ?? null;
        if (!sha && this.d.plant === 'job-chain-last-output') sha = this.lastStored(upstream.kind, String(i.output));
        if (!sha) return this.waitsOn(isObj(up.on) ? up.on as unknown as Upstream : upstream);
        try { file = await this.d.read(sha); } catch (e) { return refused(`the input ${name}: ${message(e)}`); }
        chained.push({ name, upstream, passed, fed: sha256Hex(file) });
        chain.push(...(this.saved.cache[upstream.key ?? '']?.chain ?? []).map((c) => ({ ...c, input: `${name}/${String(c.input)}` })), { input: name, kind: upstream.kind, tool: upstream.tool, key: upstream.key, sha256: sha });
      } else if (typeof i.sha256 === 'string') {
        if (!HASH.test(i.sha256)) return refused(`the input ${name} names a file by its SHA-256, 64 hex digits`);
        try { file = await this.d.read(i.sha256); } catch (e) { return refused(`the input ${name}: ${message(e)}`); }
        // A file in the store's folder with no record of who put it there, such as the PCM a bake keeps (#1819), is of
        // unknown origin, so the store takes it as an agent's: off the machine it goes only after your yes.
        if (url && !(await this.d.has(i.sha256))) await this.d.adopt(file);
      } else {
        if (typeof i.path !== 'string' || !isAbsolute(i.path)) return refused(`the input ${name} is a file, by its SHA-256 in the evidence store or its absolute path`);
        try { file = new Uint8Array(await readFile(i.path)); } catch (e) { return refused(`the input ${name} can't be read: ${message(e)}`); }
      }
      try { if (!isStored(file)) file = kept(held.descriptor.schema.inputs[name]?.keep, file); } catch (e) { return refused(`the input ${name}: ${message(e)}`); }
      if (many(name)) (bytes[name] as (Uint8Array | JobFile)[]).push(file);
      else bytes[name] = file;
    }
    const missing = declared.filter((n) => !bytes[n]);
    if (missing.length) return refused(`${kind} takes the inputs ${declared.join(', ')}; give ${missing.join(', ')}`);
    for (const check of held.descriptor.refusals ?? []) {
      const spec = { kind: check, runner: tool, inputs: [], depth: 'job', oracle: 'code', contract: null, outputs: {}, job: { params, inputs: base64Of(bytes), ...(this.d.plant && { plant: this.d.plant }) } } as CheckSpec;
      const ran = await host.runCheck(check, spec, { checkout: this.dir(), deadline: CHECK_MS });
      if (ran.outcome !== 'passed') return refused(`${kind} refuses the job (${check}, ${ran.outcome}: ${ran.failures.map((f) => f.message).join('; ') || 'no reason given'}); ${tool} didn't run`);
    }
    const tables = held.descriptor.schema.tables;
    if (tables !== undefined) {
      const named = params[tables];
      if (given.length) return refused(`${kind} reads its tables by hash from its params' ${tables}, never as inputs; nothing was read`);
      if (!isObj(named) || !Object.keys(named).length) return refused(`${kind}'s params name its tables in ${tables}, {name: SHA-256}`);
      const meta: Record<string, { key: unknown; units: Record<string, unknown> }> = {};
      for (const name of Object.keys(named).sort()) {
        const sha = named[name];
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || typeof sha !== 'string' || !HASH.test(sha)) return refused(`${kind}'s ${tables} names each table by a name of letters, digits and _, and its SHA-256`);
        const probed = this.d.readTable?.(sha)?.probe;
        const probe = isObj(probed) && isObj(probed.table) ? probed.table : undefined;
        if (!probe) return refused(`the input ${name} names ${sha}, which is no table asset the evidence store holds a record of`);
        try { bytes[name] = await this.d.read(sha); } catch (e) { return refused(`the input ${name}: ${message(e)}`); }
        const columns = Array.isArray(probe.columns) ? probe.columns.filter(isObj) : [];
        meta[name] = { key: probe.key, units: Object.fromEntries(columns.filter((c) => typeof c.unit === 'string').map((c) => [String(c.name), c.unit])) };
      }
      bytes['#tables'] = new TextEncoder().encode(JSON.stringify(meta));
    }
    if (held.descriptor.expand && this.d.plant) bytes['#plant'] = new TextEncoder().encode(this.d.plant);
    const weights = pinned.descriptor.weights;
    const served = servedData(held, this.kinds());
    if (typeof served === 'string') return refused(`${served}; ${tool} didn't run`);
    const data = held.descriptor.data && Object.fromEntries(Object.entries(served).map(([name, d]) => [name, d.sha256]));
    const same = this.sameBytes(kind, pinned);
    const { key, base } = this.keyOf(kind, tool, String(text ?? ''), params, bytes, weights, same, pinned.build, data);
    let sent: { sha256: string; host: string }[] = [];
    const receipt = (build: string | null, cache: 'hit' | 'miss'): Obj => ({
      kind, tool, key, build, cache, inputs: hashes(bytes), triple: this.d.triple, same_bytes: same,
      ...(url && { sent: cache === 'hit' ? [] : sent }), ...(weights && { weights }), ...(data && { data }), ...(held.descriptor.expand && { chain }),
    });
    const madeBy = madeWith(tool, bytes);
    const license = await this.inheritedLicense(bytes, pinned.descriptor.license);
    const done = (outputs: Record<string, string>, build: string | null, cache: 'hit' | 'miss', readings: Record<string, number> = {}, made: Obj = {}, pick?: string): Obj => ({ status: 'done', outputs: Object.fromEntries(Object.entries(outputs).map(([n, sha]) => [n, { sha256: sha, made_by: { ...made, ...madeBy }, license: { name: license.name, allows: [...license.allows] } }])), receipt: { ...readings, ...receipt(build, cache) }, ...(pick && { pick }) });

    const terms = this.d.plant === 'gen-terms-unchecked' ? undefined : await this.termsRefusal(pinned.descriptor.terms, params, tool, kind);
    if (terms) return terms;
    const madeOf = Object.fromEntries(Object.entries(hashes(bytes)).filter(([n]) => !n.startsWith('#')).map(([n, h]) => [n, Array.isArray(h) ? h.map((x) => this.madeWithPick(x)) : this.madeWithPick(h)]));
    for (const check of held.descriptor.input_checks ?? []) {
      const spec = { kind: check, runner: tool, inputs: [], depth: 'job', oracle: 'code', contract: null, outputs: {}, job: { params, inputs: base64Of(bytes), made_by: madeOf, ...(this.d.plant && { plant: this.d.plant }) } } as CheckSpec;
      const ran = await host.runCheck(check, spec, { checkout: this.dir(), deadline: CHECK_MS });
      if (ran.outcome === 'passed') continue;
      const why = ran.failures.map((f) => f.message).join('; ');
      if (ran.outcome === 'missing') return { status: 'BLOCKED', check, cause: `${kind}'s input check ${check} holds the run${why ? `: ${why}` : ''}; nothing was sent and ${tool} didn't run`, receipt: receipt(pinned.build, 'miss') };
      return { status: 'failed', check, outcome: ran.outcome, reason: `${kind}'s input check ${check} fails (${ran.outcome}${why ? `: ${why}` : ''}); nothing was sent and ${tool} didn't run`, receipt: receipt(pinned.build, 'miss') };
    }
    const generated = declared.filter((n) => held.descriptor.schema.inputs[n]?.reencode).flatMap((n) => [bytes[n]!].flat().map((b) => ({ name: n, sha: shaOf(b) })))
      .map((f) => ({ ...f, by: this.generatedUnderTerms(f.sha) })).find((f) => f.by !== undefined);
    if (generated && this.d.plant !== 'job-reencode-no-ask') {
      if (this.reencodeNo.delete(key)) return refused(`re-encoding ${generated.sha} closed without a yes: ${generated.by} generated it under terms that forbid altering identifiers it embeds; nothing ran`);
      if (!this.reencodeYes.has(key)) return { status: 'held', ask: this.reencodeAsks.get(key) ?? (await this.askReencode(generated.sha, generated.by!, kind, tool, key)) };
    }

    const cached = this.saved.cache[key];
    const unpassed = chained.some((c) => c.passed === null);
    const again = this.d.plant === 'gen-downloads-again';
    if (cached?.candidates && !unpassed && !again) return this.chosen(cached, done);
    if (cached && !unpassed && !again && (await Promise.all(Object.values(cached.outputs).map((sha) => this.d.has(sha)))).every(Boolean)) return done(cached.outputs, cached.build, 'hit', cached.readings, cached.made, cached.pick);

    // A running job with this key: this request joins it, passes no gate, sends nothing and starts nothing. The
    // planted runner job-second-call runs the tool again.
    const running = this.running.get(key);
    if (running && this.d.plant !== 'job-second-call') return this.wait(running, caller, true);
    // A call made for this key, with no job running it and no outputs kept: its answer was lost, and it isn't made again.
    const made = pinned.provider && !running && !again ? this.called(key) : undefined;
    if (made) {
      const journal = this.journal(key);
      return this.blocked(`lost ${key}`, {
        cause: `${tool} sent a paid call for ${kind} to ${made.provider} under the submission key ${key}, and ${made.task ? `${made.provider} answered it as task ${made.task}, but no output of it was kept` : 'its answer never reached DeepBuild'}, so it isn't made again`,
        question: `${tool} sent a paid call for ${kind} to ${made.provider} under the submission key ${key}, and its outputs never reached DeepBuild, so it isn't made again. Find that call at ${made.provider}?`,
        steps: [`Find the call at ${made.provider} by its submission key ${key}, which it was sent with as its Idempotency-Key`, `To pay for it again instead, delete the call journal ${journal} and run the job again`],
        where: `${made.provider}, and this machine's ${journal}`, why: 'a paid call is never made twice, and this one may have run', proves: `the call journal for ${key} deleted`,
      });
    }

    if (url) {
      // The planted hub sends the files before any answer of yours.
      if (this.d.plant === 'job-host-sends-early') await host.runJobTool(tool, kind, params, bytes).catch(() => undefined);
      const gate = await this.gate([...new Set(Object.values(bytes).flat().map(shaOf))], where, tool, kind, key);
      if ('reply' in gate) return gate.reply;
      sent = gate.sent;
    }

    const needs = pinned.descriptor.needs ?? [];
    if (url && (weights?.length || needs.length) && this.d.plant !== 'job-weights-call-anyway') {
      let report: Awaited<ReturnType<Host['jobHostReport']>>;
      try {
        report = await host.jobHostReport(tool, kind);
      } catch (e) {
        // A host that can't be reached can't start the job (#1819): BLOCKED, naming the tool, never a result. The
        // planted runner calls it done, each output an empty record.
        if (this.d.plant === 'job-host-down-done') {
          const kept: Record<string, string> = {};
          for (const n of Object.keys(held.descriptor.outputs)) kept[n] = await this.d.keep(new TextEncoder().encode('{}'), `job:${kind}/${tool}#${n}`);
          return done(kept, pinned.build, 'miss');
        }
        return this.blocked(`report ${tool} ${where}`, {
          cause: `${tool} can't start: its host ${where} gave no report of its weights and capabilities (${message(e)})`,
          question: `${tool} can't start for ${kind}: its host ${where} doesn't answer. Start the host?`,
          steps: [`Start ${tool}'s host on ${where}`, `Run the job on ${tool} again`],
          where, why: `${tool} runs only on its host, after the host reports its weights`, proves: `${where} answering /report`,
        });
      }
      const wrong = (weights ?? []).find((w) => !report.weights.some((r) => r.name === w.name && r.sha256 === w.sha256));
      if (wrong) {
        const has = report.weights.find((r) => r.name === wrong.name)?.sha256;
        return this.blocked(`weight ${tool} ${where} ${wrong.name} ${has ?? 'none'}`, {
          cause: `${tool}'s host ${where} ${has ? `holds ${wrong.name} as ${has}` : `holds no ${wrong.name}`}, where ${tool} declares ${wrong.sha256}`,
          question: `${tool} can't run on ${where}: its weight file ${wrong.name} there ${has ? `is ${has}` : 'is missing'}, and ${tool} declares ${wrong.sha256}. Put that file on the host?`,
          steps: [`Put ${wrong.name} with SHA-256 ${wrong.sha256} on ${where}`, `Run the job on ${tool} again`],
          where: where, why: `${tool} runs only the weights it declares, by hash`, proves: `${wrong.name} ${wrong.sha256} on ${where}`,
        });
      }
      const lack = needs.find((n) => !report.capabilities.includes(n));
      if (lack) {
        return this.blocked(`capability ${tool} ${where} ${lack}`, {
          cause: `${tool}'s host ${where} doesn't report the capability ${lack}, which its call needs`,
          question: `${tool} can't run on ${where}: its call needs the capability ${lack}, which the host doesn't report. Give the host ${lack}?`,
          steps: [`Give ${where} the capability ${lack}`, `Run the job on ${tool} again`],
          where: where, why: `${tool}'s call needs ${lack}`, proves: `${lack} on ${where}`,
        });
      }
    }

    const secret = pinned.provider ? await host.jobSecretMissing(tool, kind) : undefined;
    if (secret) {
      return this.blocked(`secret ${pinned.plugin} ${secret}`, {
        cause: `${tool} calls ${pinned.provider} with the secret ${secret}, which isn't set`,
        question: `${tool} can't call ${pinned.provider} for ${kind}: its secret ${secret} isn't set. Enter it?`,
        steps: [`Enter ${pinned.plugin}'s secret ${secret}`, `Run the job on ${tool} again`],
        where: 'this machine', why: `${tool} reaches ${pinned.provider} only with its secret`, proves: `${pinned.plugin}'s secret ${secret} set`,
      });
    }

    // The paid gate comes after the host's report, so your yes isn't spent on a call that can't start; it is spent
    // only once the call does, after its price is reserved.
    const usd = (pinned.descriptor.cost?.usd ?? 0) * (pinned.model !== undefined && Number.isSafeInteger(params.frames) ? (params.frames as number) : 1);
    let spend: { run: string; usd: number } | undefined;
    const issue = task && this.d.plant !== 'gen-skips-issue-budget' ? task : paidIssue(kind, key);
    if (usd > 0) {
      const ruled = (this.saved.rules[tool] ?? -1) >= usd;
      const [ask, paid] = Object.entries(this.saved.paid ?? {}).findLast(([, p]) => p.key === key && p.usd === usd) ?? [];
      if (!ruled && paid?.decision === 'deny') return refused(`${ask} closed without a yes, so ${tool} didn't run; go on without it`);
      if (!ruled && paid?.decision !== 'allow') {
        if (this.d.plant === 'gen-calls-while-held' && pinned.provider) void host.runJobTool(tool, kind, params, bytes, { key, journal: join(this.dir(), 'calls', 'planted', key, 'journal.jsonl') }).catch(() => undefined);
        return { status: 'held', ask: ask && this.asked.get(key) === ask ? ask : await this.ask(kind, tool, usd, key, issue) };
      }
      await this.approving.get(key);
      this.approving.delete(key);
      const reserved = await this.reserve(kind, tool, usd, key, issue);
      if ('reply' in reserved) return reserved.reply;
      if (!ruled) {
        delete this.saved.paid![ask!];
        this.save();
      }
      // A run no budget covers has nothing reserved, so nothing to charge.
      if (reserved.reserved) spend = { run: reserved.run, usd };
    }

    const stop = new AbortController();
    const out: { remove?: () => void } = {};
    const job: Running = { callers: new Set(), stop, result: this.call(host, held, pinned, { key, base }, params, bytes, receipt, done, stop.signal, spend, chained, license, chain, out).finally(() => out.remove?.()) };
    this.running.set(key, job);
    void job.result.finally(() => { if (this.running.get(key) === job) this.running.delete(key); });
    return this.wait(job, caller, false);
  }
  private async termsRefusal(terms: Tool['descriptor']['terms'], params: Record<string, JsonValue>, tool: string, kind: string): Promise<Obj | undefined> {
    if (terms?.regions) {
      const config = join(this.d.root, 'config.json');
      let region: unknown;
      try { region = (JSON.parse(readFileSync(config, 'utf8')) as Obj).region; } catch { region = undefined; }
      if (typeof region !== 'string' || !/^[A-Z]{2}$/.test(region)) {
        return { ...(await this.blocked(`region ${tool}`, {
          cause: `${tool}'s provider licenses its output by region ("${terms.regions.clause}"), and config.json (${config}) names no region`,
          question: `${tool} licenses what it makes by region, and DeepBuild doesn't know yours. Set region in config.json?`,
          steps: [`Set "region" in ${config} to your ISO 3166-1 alpha-2 code, such as "US"`, `Run the job on ${tool} again`],
          where: config, why: `${tool}'s output isn't licensed everywhere`, proves: `region in ${config}`,
        })), config: 'region' };
      }
      const excluded = terms.regions.excluded.some((r) => r === region || (r === 'EU' && EU.includes(region)));
      if (excluded) return { status: 'refused', reason: `${tool}'s provider doesn't license its output in ${region}: "${terms.regions.clause}"; nothing was sent`, terms: { clause: terms.regions.clause, region } };
    }
    const use = typeof params.use === 'string' ? params.use : 'ship';
    if (terms?.use && !terms.use.only.includes(use)) {
      return { status: 'refused', reason: `${tool}'s provider licenses its output for ${terms.use.only.join(' or ')} only, and this ${kind} job is for ${use}: "${terms.use.clause}"; nothing was sent`, terms: { clause: terms.use.clause, use } };
    }
    return undefined;
  }
  private async storedFile(path: string, files: NonNullable<JobDeps['files']>): Promise<string> {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
    const sha = hash.digest('hex');
    return (await this.d.has(sha)) && existsSync(files.at(sha)) ? sha : files.adopt(path, sha);
  }
  private store(output: JobOutput, source: string, license?: License): Promise<string> {
    return 'file' in output ? this.d.files!.keep(output.file, source, license) : this.d.keep(output, source, license);
  }
  private async inheritedLicense(bytes: JobBytes, own?: License): Promise<License> {
    const files = Object.entries(bytes).filter(([n]) => !n.startsWith('#')).flatMap(([, b]) => [b].flat());
    const held = await Promise.all(files.map((f) => this.d.licenseOf(shaOf(f))));
    if (own && !held.length) return own;
    if (!held.length || held.some((l) => l === undefined)) return JOB_OUTPUT;
    const all = [...held as License[], ...(own ? [own] : [])];
    return { name: [...new Set(all.map((l) => l.name))].sort().join(' + '), allows: all[0]!.allows.filter((via) => all.every((l) => l.allows.includes(via))) };
  }
  /** A request waiting on its job: the job's answer, its receipt saying so when it joined, or `cancelled` once its caller is gone. */
  private wait(job: Running, caller: string, joined: boolean): Promise<Obj> {
    job.callers.add(caller);
    const left = new Promise<Obj>((resolve) => this.leaving.set(caller, () => resolve({ status: 'cancelled', reason: 'the request was cancelled; the job runs on for any other request waiting on it' })));
    const answer = joined ? job.result.then((r) => (isObj(r.receipt) ? { ...r, receipt: { ...r.receipt, joined: true } } : r)) : job.result;
    return Promise.race([answer, left]).finally(() => { this.leaving.delete(caller); job.callers.delete(caller); });
  }
  private async plan(host: Host, kind: string, tool: string, params: Record<string, JsonValue>, given: Obj[]): Promise<Obj[] | Obj> {
    const files: Record<string, Uint8Array> = {};
    for (const i of given) {
      if (typeof i.sha256 === 'string' && HASH.test(i.sha256)) files[String(i.name)] = await this.d.read(i.sha256).catch(() => new Uint8Array());
      else if (typeof i.path === 'string' && isAbsolute(i.path)) files[String(i.name)] = await readFile(i.path).then((b) => new Uint8Array(b), () => new Uint8Array());
    }
    files['#plan'] = new TextEncoder().encode(JSON.stringify({ given: Object.fromEntries(given.map(({ name, ...spec }) => [String(name), spec])), ...(this.d.plant && { plant: this.d.plant }) }));
    let plan: unknown;
    try {
      const wrote = await host.runJobTool(tool, kind, params, files);
      plan = wrote.plan ? JSON.parse(Buffer.from(wrote.plan).toString('utf8')) : undefined;
    } catch (e) {
      return { status: 'failed', reason: `${tool}'s plan for ${kind} failed: ${message(e)}; nothing ran` };
    }
    if (!Array.isArray(plan) || !plan.every(isObj)) return { status: 'failed', reason: `${tool}'s plan for ${kind} isn't a list of inputs {name, job, output} or {name, sha256}; nothing ran` };
    return plan;
  }
  private upstreamOf(job: Obj, up: Obj): Upstream {
    const why = up.reason ?? up.cause ?? (up.ask ? `it waits on the ask ${String(up.ask)}` : up.status);
    return {
      kind: String(job.kind), tool: String(job.tool), key: isObj(up.receipt) && typeof up.receipt.key === 'string' ? up.receipt.key : null,
      status: String(up.status), reason: typeof why === 'string' ? why : JSON.stringify(why), check: typeof up.check === 'string' ? up.check : null,
    };
  }
  private waitsOn(on: Upstream): Obj {
    return { status: 'BLOCKED', on, cause: `waits on ${on.kind} on ${on.tool}${on.key ? ` (key ${on.key})` : ''}, which ${on.status === 'failed' ? 'failed' : `answered ${on.status}`}: ${on.reason}; nothing ran` };
  }
  private lastStored(kind: string, output: string): string | undefined {
    return Object.values(this.saved.cache).filter((c) => c.kind === kind && c.outputs[output]).at(-1)?.outputs[output];
  }
  private generatedUnderTerms(sha: string): string | undefined {
    return Object.values(this.saved.cache).find((c) => c.identifiers === 'keep' && Object.values(c.outputs).includes(sha))?.tool;
  }
  private async askReencode(sha: string, by: string, kind: string, tool: string, key: string): Promise<string> {
    const question = `Re-encode the texture ${sha}, which ${by} generated under terms that forbid altering identifiers it embeds, with ${tool} for ${kind}?`;
    const ask = await this.d.raise('job.reencode', authorityAsk(question, ['reencode', 'Re-encode it'], ['decline', "Don't re-encode it"], this.d.now() + DAY, key, sha), { steps: [{ does: `Re-encode the generated texture ${sha} with ${tool} for ${kind}, which may alter identifiers its provider's terms keep`, changes: [], undo: null, public: false, cost: 0 }], diff: key });
    this.reencodeAsks.set(key, ask);
    this.reencodeHeld.set(ask, key);
    return ask;
  }
  /** The key's call journal, which its tool appends to and the hub only reads. */
  private journal(key: string): string {
    return join(this.dir(), 'calls', key, 'journal.jsonl');
  }
  /** The call the key's journal says went out, if one did: its provider, and the provider's task ID once it answered. */
  private called(key: string): { provider: string; task?: string } | undefined {
    let text: string;
    try { text = readFileSync(this.journal(key), 'utf8'); } catch { return undefined; }
    let made: { provider: string; task?: string } | undefined;
    for (const line of text.split('\n')) {
      let v: unknown;
      try { v = JSON.parse(line); } catch { continue; }
      if (!isObj(v) || v.key !== key || typeof v.provider !== 'string') continue;
      made = typeof v.task === 'string' ? { provider: v.provider, task: v.task } : made ?? { provider: v.provider };
    }
    return made;
  }
  /**
   * A paid run's price reserved by the ledger against every budget that covers it (#509): a run names its tool as its
   * resource, so a budget for that tool covers it, and it keeps one ledger run for its key until its call starts. A
   * covering budget without room holds it BLOCKED with that budget's raise ask, asked once.
   */
  private async reserve(kind: string, tool: string, usd: number, key: string, issue: string): Promise<{ run: string; reserved: boolean } | { reply: Obj }> {
    const spend = this.spending.get(key) ?? { run: `run:${ulid(this.d.now())}` };
    this.spending.set(key, spend);
    const short = (budget: string | undefined, ask: string): Obj => ({ status: 'BLOCKED', cause: `${tool}'s price, $${usd} a run, doesn't fit what's left of the budget ${budget ?? 'that covers it'}, counting what's reserved and not yet charged; nothing was sent`, budget: budget ?? null, ask });
    if (spend.ask) return { reply: short(spend.budget, spend.ask) };
    let out: Outcome;
    try {
      out = await this.d.reserve({ run: spend.run, check: `${kind} on ${tool}`, inputs: key, issue, resource: tool }, usd, { does: `Run the paid tool ${tool} once for ${kind}, at $${usd}`, changes: [], undo: null, public: false, cost: usd });
    } catch (e) {
      return { reply: { status: 'refused', reason: `${tool}'s price couldn't be reserved: ${message(e)}; nothing ran` } };
    }
    if (out.status === 'started') {
      this.spending.delete(key);
      return { run: spend.run, reserved: out.reserved.length > 0 };
    }
    if (out.status === 'BLOCKED' && out.cause === 'budget') {
      Object.assign(spend, { ask: out.ask, budget: out.budget });
      return { reply: short(out.budget, out.ask) };
    }
    return { reply: { status: 'BLOCKED', cause: `${tool}'s price wasn't reserved: ${JSON.stringify(out)}; nothing was sent`, ...('ask' in out ? { ask: out.ask } : {}) } };
  }
  /** The tool's one run for a key, its outputs held until the kind's output checks pass, then kept and cached. */
  private async call(host: Host, held: ReturnType<Host['jobs']>[number], pinned: Tool, { key, base }: { key: string; base: string }, params: Record<string, JsonValue>, bytes: JobBytes, receipt: (build: string | null, cache: 'hit' | 'miss') => Obj, done: (outputs: Record<string, string>, build: string | null, cache: 'hit' | 'miss', readings?: Record<string, number>, made?: Obj, pick?: string) => Obj, stop: AbortSignal, spend?: { run: string; usd: number }, chained: { name: string; upstream: Upstream; passed: string | null; fed: string }[] = [], license?: License, chain: Obj[] = [], out: { remove?: () => void } = {}): Promise<Obj> {
    const { kind } = held;
    const { tool } = pinned;
    // While its tool runs, the job has a row that counts from the tool's own counters (#1925). Nothing here waits on
    // the caller, so the job runs on when the app or the session that asked for it closes.
    const job: RunningJob = { key, kind, tool, started: this.d.now() };
    this.d.row(job, true);
    let wrote: Record<string, JobOutput>;
    let used: Used | undefined;
    try {
      // A paid call is charged its price as it starts: from here it may be spent, whatever it answers.
      if (spend) await this.d.charge(spend.run, spend.usd);
      const left: Record<string, JobOutput> = {};
      wrote = await host.runJobTool(tool, kind, params, bytes, pinned.provider ? { key, journal: this.journal(key), ...(this.d.plant && { plant: this.d.plant }) } : undefined, stop, (counter) => {
        job.counter = counter;
        job.at = this.d.now();
        this.d.row(job, true);
      }, (u) => { used = u; }, this.d.files && ((files, remove) => {
        out.remove = remove;
        for (const [n, file] of Object.entries(files)) left[n] = { file };
      }));
      wrote = { ...wrote, ...left };
    } catch (e) {
      // The host holds the run on its inputs (#509), such as a word its engine can't say: BLOCKED with its cause, no ask.
      const blocked = e instanceof Error && e.name === 'JobBlocked' ? (e as { blocked?: unknown }).blocked : undefined;
      if (isObj(blocked)) return { status: 'BLOCKED', cause: blocked, receipt: receipt(pinned.build, 'miss') };
      // An input the tool refuses, such as an unknown voice: refused, naming it.
      if (e instanceof Error && e.name === 'JobRefused') return { status: 'refused', reason: e.message, receipt: receipt(pinned.build, 'miss') };
      return { status: 'failed', reason: `${tool} failed: ${message(e)}; nothing was kept`, receipt: receipt(pinned.build, 'miss') };
    } finally {
      this.d.row(job, false);
    }
    for (const c of chained) {
      if (c.fed === c.passed) continue;
      return { status: 'failed', check: 'job.chain', reason: `the input ${c.name} is ${c.fed}, which no passing run of ${c.upstream.kind} on ${c.upstream.tool} wrote in this chain (it answered ${c.upstream.status}: ${c.upstream.reason}); nothing was kept`, receipt: receipt(pinned.build, 'miss') };
    }
    const count = this.candidates(held, params);
    if (count > 1) return this.choose(host, held, pinned, { key, base }, params, bytes, wrote, count, receipt, done, license);
    const judged = await this.judged(host, held, pinned, params, bytes, wrote, receipt);
    if ('reply' in judged) return judged.reply;
    const { outputs, readings } = judged;
    const tables = held.descriptor.schema.tables;
    let record: unknown;
    if (tables !== undefined) {
      try { record = JSON.parse(Buffer.from(bytesOf(wrote.record!)).toString('utf8')); } catch { record = undefined; }
      if (!isObj(record)) return { status: 'failed', reason: `${tool}'s record of its table isn't a JSON object; nothing was kept`, receipt: receipt(pinned.build, 'miss') };
    }
    const made = this.recordedMadeBy(wrote.record);
    const kept: Record<string, string> = {};
    for (const n of outputs) kept[n] = await this.store(wrote[n]!, `job:${kind}/${tool}#${n}`, license);
    const madeBy = { ...made, ...madeWith(tool, bytes) };
    for (const sha of Object.values(kept)) (this.saved.made ??= {})[sha] = madeBy;
    const pick = await this.pick(held, params, kept, tool, kind, key, bytes);
    if (tables !== undefined && isObj(record)) {
      await this.d.table?.(kept.table!, { ...record, sha256: kept.table!, kind: 'table', source: { job: { kind, tool, input: params[tables] ?? null, params } }, lineage: kept.lineage! });
    } else if (kept['table']) {
      const input = Object.fromEntries(Object.entries(hashes(bytes)).map(([n, h]) => [n, (Array.isArray(h) ? h : [h]).map((sha) => ({ sha256: sha, ...(this.d.fetched?.(sha) ?? { origin: 'agent' }) }))]));
      const tableRec = tableRecord(kept['table'], bytesOf(wrote['table']!), params['key'], { job: { kind, tool, input } });
      if (tableRec) await this.d.table?.(kept['table'], tableRec);
    }
    const rerun = { triple: this.d.triple, build: pinned.build, outputs: kept };
    const notices = Object.entries(this.saved.cache).filter(([k, c]) => k !== key && c.base === base && !sameOutputs(c.outputs, kept))
      .map(([, c]): BytesDiffer => ({ code: 'bytes_differ', kind, tool, key, held: { triple: c.triple ?? null, build: c.build, outputs: c.outputs }, rerun }));
    this.saved.cache[key] = { outputs: kept, build: pinned.build, triple: this.d.triple, base, kind, tool, ...(Object.keys(readings).length && { readings }), ...(pinned.descriptor.terms?.identifiers && { identifiers: pinned.descriptor.terms.identifiers }), ...(Object.keys(made).length && { made }), ...(pick && { pick }), ...(chain.length && { chain }) };
    this.save();
    const answer = done(kept, pinned.build, 'miss', readings, made, pick);
    if (used && isObj(answer.receipt)) answer.receipt.used = used;
    return notices.length ? { ...answer, notices } : answer;
  }
  private async judged(host: Host, held: ReturnType<Host['jobs']>[number], pinned: Tool, params: Record<string, JsonValue>, bytes: JobBytes, wrote: Record<string, JobOutput>, receipt: (build: string | null, cache: 'hit' | 'miss') => Obj, candidate?: string): Promise<{ reply: Obj } | { outputs: string[]; readings: Record<string, number> }> {
    const { kind } = held;
    const { tool } = pinned;
    const of = candidate ? ` for its candidate ${candidate}` : '';
    const declared = (pinned.descriptor.outputs ?? Object.keys(held.descriptor.outputs)).filter((n) => { const when = held.descriptor.outputs[n]?.when; return when === undefined || [when].flat().some((w) => params[w] === true || isObj(params[w]) || typeof params[w] === 'string'); });
    const named = declared.filter((n) => !n.endsWith('.*'));
    const absent = named.filter((n) => !wrote[n]);
    const each = declared.filter((n) => n.endsWith('.*')).flatMap((n) => Object.keys(wrote).filter((w) => w.startsWith(n.slice(0, -1))).sort());
    const written = (pinned.descriptor.may_write ?? []).filter((n) => wrote[n]);
    const outputs = [...named, ...written, ...each];
    if (absent.length) return { reply: { status: 'failed', reason: `${tool} wrote no ${absent.join(', ')}${of}, which ${kind} declares; nothing was kept`, receipt: receipt(pinned.build, 'miss') } };
    // Its outputs are held here until every output check passes: before that, no store, no cache, nothing an item can name.
    const encoded: Record<string, string> = {};
    const encodedOnRead = Object.defineProperties({}, Object.fromEntries(outputs.map((n) => [n, { enumerable: true, get: () => (encoded[n] ??= Buffer.from(bytesOf(wrote[n]!)).toString('base64')) }])));
    let read: Record<string, string | string[]> | undefined;
    const { chain } = receipt(pinned.build, 'miss');
    const readings: Record<string, number> = {};
    const served = held.descriptor.data && servedData(held, this.kinds());
    const data = typeof served === 'object' && Object.fromEntries(Object.entries(served).map(([name, d]) => [name, d.value]));
    for (const check of held.descriptor.output_checks) {
      const when = held.descriptor.checks_when?.[check];
      if (when !== undefined && params[when] !== true && !isObj(params[when])) continue;
      const spec = { kind: check, runner: tool, inputs: [], depth: 'job', oracle: 'code', contract: null, outputs: encodedOnRead, job: { params, inputs: (read ??= base64Of(bytes)), plant: process.env.DEEP_454_PLANT ?? this.d.plant, ...(chain !== undefined && { chain }), ...(data && { data }) } } as CheckSpec;
      const ran = await host.runCheck(check, spec, { checkout: this.dir(), deadline: CHECK_MS });
      Object.assign(readings, ran.readings);
      if (ran.outcome !== 'passed') {
        const why = ran.failures.map((f) => f.message).join('; ');
        return { reply: { status: 'failed', check, outcome: ran.outcome, ...(candidate && { candidate }), reason: `${tool}'s output${of} fails ${kind}'s output check ${check} (${ran.outcome}${why ? `: ${why}` : ''}); nothing was kept, so no item can name it`, receipt: { ...readings, ...receipt(pinned.build, 'miss') } } };
      }
    }
    return { outputs, readings };
  }
  private candidates(held: ReturnType<Host['jobs']>[number], params: Record<string, JsonValue>): number {
    const field = held.descriptor.candidates;
    const n = field === undefined ? 1 : params[field];
    return typeof n === 'number' && Number.isSafeInteger(n) && n > 1 ? n : 1;
  }
  private async choose(host: Host, held: ReturnType<Host['jobs']>[number], pinned: Tool, { key, base }: { key: string; base: string }, params: Record<string, JsonValue>, bytes: JobBytes, wrote: Record<string, JobOutput>, count: number, receipt: (build: string | null, cache: 'hit' | 'miss') => Obj, done: (outputs: Record<string, string>, build: string | null, cache: 'hit' | 'miss', readings?: Record<string, number>, made?: Obj) => Obj, license?: License): Promise<Obj> {
    const { kind } = held;
    const { tool } = pinned;
    const groups = Array.from({ length: count }, (_, i) => `c${i + 1}`).map((c) => [c, Object.fromEntries(Object.entries(wrote).filter(([n]) => n.startsWith(`${c}/`)).map(([n, b]) => [n.slice(c.length + 1), b]))] as const);
    const judged: Record<string, { outputs: string[]; readings: Record<string, number> }> = {};
    for (const [c, group] of groups) {
      const j = await this.judged(host, held, pinned, params, bytes, group, receipt, c);
      if ('reply' in j) return j.reply;
      judged[c] = j;
    }
    const candidates: NonNullable<Cached['candidates']> = {};
    for (const [c, group] of groups) {
      const made = this.recordedMadeBy(group.record);
      const kept: Record<string, string> = {};
      for (const n of judged[c]!.outputs) kept[n] = await this.store(group[n]!, `job:${kind}/${tool}#${c}/${n}`, license);
      const madeBy = { ...made, ...madeWith(tool, bytes) };
      for (const sha of Object.values(kept)) (this.saved.made ??= {})[sha] = madeBy;
      candidates[c] = { outputs: kept, made, readings: judged[c]!.readings };
    }
    const ask = await this.askPick(kind, tool, key, params, candidates);
    this.saved.cache[key] = { outputs: {}, build: pinned.build, triple: this.d.triple, base, kind, tool, candidates, pick: ask };
    this.save();
    return this.chosen(this.saved.cache[key]!, done);
  }
  private chosen(cached: Cached, done: (outputs: Record<string, string>, build: string | null, cache: 'hit' | 'miss', readings?: Record<string, number>, made?: Obj) => Obj): Obj {
    const all = cached.candidates!;
    const picked = cached.picked !== undefined ? all[cached.picked] : undefined;
    if (picked) {
      const answer = done(picked.outputs, cached.build, 'hit', picked.readings, picked.made);
      return { ...answer, receipt: { ...(answer.receipt as Obj), pick: { candidate: cached.picked, sha256: digest(picked.outputs) } } };
    }
    return { status: 'held', ask: cached.pick, candidates: Object.fromEntries(Object.entries(all).map(([c, x]) => [c, { sha256: digest(x.outputs), outputs: done(x.outputs, cached.build, 'miss', x.readings, x.made).outputs }])) };
  }
  private async askPick(kind: string, tool: string, key: string, params: Record<string, JsonValue>, candidates: NonNullable<Cached['candidates']>): Promise<string> {
    const listed = Object.entries(candidates).map(([candidate, x]) => ({ candidate, sha256: digest(x.outputs), outputs: x.outputs }));
    const manifest = await this.d.keep(new TextEncoder().encode(JSON.stringify({ candidates: listed })), `job:${kind}/${tool}#pick`);
    const prompt = typeof params.prompt === 'string' ? ` for the prompt ${JSON.stringify(params.prompt)}` : '';
    const option = (c: string) => ({ id: c, label: `Candidate ${c.slice(1)}`, decision: 'none' });
    const raise = (options: Obj[], ref: string, question: string) => this.d.raise('job.pick', {
      kind: 'taste', may_answer: 'verified_channel', question,
      options, recommended: null, deadline: this.d.now() + DAY, fallback: 'you', default: options[0]!.id, provisional: false, owner: 'you', key: sha256Hex(new TextEncoder().encode(`pick ${key}${ref}`)), pinned_to: { kind: 'evidence', ref: manifest },
    });
    if (this.d.plant === 'gen-asks-per-candidate') {
      const asks: string[] = [];
      for (const l of listed) asks.push(await raise([option(l.candidate), { id: 'skip', label: 'Not this one', decision: 'none' }], ` ${l.candidate}`, `Do you keep candidate ${l.candidate} that ${tool} made for ${kind}${prompt}? Its outputs are listed by hash in the evidence store's ${manifest}.`));
      return asks[0]!;
    }
    return raise(listed.map((l) => option(l.candidate)), '', `Which of the ${listed.length} candidates ${tool} made for ${kind}${prompt} do you keep? Each is listed by hash in the evidence store's ${manifest}; the one you pick is the result from now on.`);
  }
  /**
   * The key: the tool's name@version, the canonical params and each input's hash, and an open model's weight files by
   * hash, so new weights under the same name and version never hit an earlier result, nor a kind's changed data files (#1822).
   */
  private keyOf(kind: string, tool: string, text: string, params: Record<string, JsonValue>, bytes: JobBytes, weights: { name: string; sha256: string }[] | undefined, same: boolean, build: string | null, data?: Record<string, string>): { key: string; base: string } {
    const parts = {
      kind,
      tool: this.d.plant === 'job-key-no-version' ? tool.slice(0, tool.indexOf('@')) : tool,
      params: this.d.plant === 'job-key-params-text' ? text : params,
      inputs: hashes(bytes),
      ...(weights && this.d.plant !== 'job-weights-not-keyed' && { weights: Object.fromEntries(weights.map((w) => [w.name, w.sha256])) }),
      ...(data && this.d.plant !== 'job-key-no-data' && { data }),
    };
    const base = digest(parts as JsonValue);
    const pinned = build !== null && (this.d.plant === 'job-key-keeps-triple' || (!same && this.d.plant !== 'job-key-no-triple'));
    return { key: pinned ? digest({ ...parts, triple: this.d.triple, ...(this.d.plant !== 'job-key-no-build' && { build }) } as JsonValue) : base, base };
  }
  /**
   * The files of a job off the machine through the evidence store's send, each under its origin rule: one an agent put
   * there waits on one ask naming its hash and the host, and your yes is the store's to keep for that pair. Nothing goes
   * here: the files are only collected, and sent by the call once every one may go. The planted hub keeps a yes for one
   * job only, as if each job were its own destination.
   */
  private async gate(files: string[], where: string, tool: string, kind: string, key: string): Promise<{ sent: { sha256: string; host: string }[] } | { reply: Obj }> {
    const destination = this.d.plant === 'job-host-asks-again' ? `${where} ${key}` : where;
    let ask: string | undefined;
    let no: string | undefined;
    const sent: { sha256: string; host: string }[] = [];
    const receipt = await this.d.send({ files, via: 'job', destination }, {
      ask: async (q) => {
        const pair = `${q.sha256} ${destination}`;
        if (this.sendYes.delete(pair)) return true;
        if (this.sendNo.has(pair)) no ??= q.sha256;
        else ask ??= this.sendAsks.get(pair) ?? (await this.askSend(q.sha256, where, tool, kind, pair));
        return false;
      },
      deliver: async (file) => { sent.push({ sha256: file.sha256, host: where }); },
    });
    if (no) return { reply: { status: 'refused', reason: `sending ${no} to ${where}, where ${tool} runs, closed without a yes; nothing was sent` } };
    if (ask) return { reply: { status: 'held', ask } };
    if (receipt.withheld.length) return { reply: { status: 'refused', reason: `${receipt.withheld.map((w) => `${w.sha256}: ${w.reason}`).join('; ')}; nothing was sent` } };
    return { sent };
  }
  private async askSend(sha: string, where: string, tool: string, kind: string, pair: string): Promise<string> {
    const ref = sha256Hex(new TextEncoder().encode(pair));
    const question = `Send the file ${sha}, which an agent put in the evidence store, to ${where} for ${tool} (${kind})?`;
    const ask = await this.d.raise('job.send', authorityAsk(question, ['send', 'Send it'], ['decline', "Don't send it"], this.d.now() + DAY, ref, sha), { steps: [{ does: `Send the file ${sha}, which an agent put in the evidence store, to ${where}, where ${tool} runs, for this and every later job there`, changes: [], undo: null, public: false, cost: 0 }], diff: ref });
    this.sendAsks.set(pair, ask);
    this.sendHeld.set(ask, pair);
    return ask;
  }
  /** BLOCKED, with one unblock ask for its cause: nothing was sent, and no call made. */
  private async blocked(id: string, a: { cause: string; question: string; steps: string[]; where: string; why: string; proves: string }): Promise<Obj> {
    let ask = this.unblocks.get(id);
    if (!ask) {
      const ref = sha256Hex(new TextEncoder().encode(id));
      ask = await this.d.raise('job.unblock', {
        kind: 'unblock', may_answer: 'verified_channel', question: a.question, options: [{ id: 'done', label: 'I did it', decision: 'none' }], recommended: 'done', default: 'wait', deadline: this.d.now() + DAY,
        steps: a.steps, where: a.where, why: a.why, unblocks: [`req:${ref.slice(0, 16)}`], proves: a.proves,
        fallback: 'you', provisional: false, owner: 'you', key: ref, pinned_to: { kind: 'evidence', ref },
      });
      this.unblocks.set(id, ask);
    }
    return { status: 'BLOCKED', cause: `${a.cause}; nothing was sent`, ask };
  }
  private recordedMadeBy(record: JobOutput | undefined): Obj {
    let doc: unknown;
    try { doc = record ? JSON.parse(Buffer.from(bytesOf(record)).toString('utf8')) : undefined; } catch { doc = undefined; }
    const made = isObj(doc) && isObj(doc.made_by) ? doc.made_by : {};
    return Object.fromEntries(Object.entries(made).filter(([k]) => !OWNED.includes(k)));
  }
  private madeWithPick(sha: string): Obj | null {
    const made = this.saved.made?.[sha];
    if (!made) return null;
    const asked = Object.values(this.saved.cache).find((c) => !c.candidates && c.pick && Object.values(c.outputs).includes(sha));
    return asked ? { ...made, pick: { ask: asked.pick!, answer: asked.taken === undefined ? null : asked.taken ? 'take' : 'redo' } } : made;
  }
  private async pick(held: ReturnType<Host['jobs']>[number], params: Record<string, JsonValue>, kept: Record<string, string>, tool: string, kind: string, key: string, inputs: JobBytes): Promise<string | undefined> {
    const pick = held.descriptor.pick;
    if (!pick || (pick.when !== undefined && !(params[pick.when] === true || isObj(params[pick.when])))) return undefined;
    const given = Object.values(inputs).flat().flatMap((b) => (isStored(b) ? [] : [b]));
    const besides = await Promise.all(Object.entries(pick.beside ?? {}).map(async ([name, path]) => {
      const sha = path.split('.').reduce<JsonValue | undefined>((v, k) => (isObj(v) ? v[k] : undefined), params);
      const file = given.find((b) => sha256Hex(b) === sha);
      if (typeof sha !== 'string' || !file) return undefined;
      if (!(await this.d.has(sha))) await this.d.keep(file, `job:${kind}/${tool}#${name}`);
      return { name, sha256: sha, size: file.length };
    }));
    const pictures = [...await Promise.all(pick.pictures.filter((n) => kept[n]).map(async (n) => ({ name: n, sha256: kept[n]!, size: (await this.d.read(kept[n]!)).length }))), ...besides.filter((b) => b !== undefined)];
    const manifest = await this.d.keep(new TextEncoder().encode(JSON.stringify({ pictures })), `job:${kind}/${tool}#pick`);
    if (this.d.plant === 'edit-asks-whole-figure' && kept['frame.0']) await this.wholeFigure(kept['frame.0'], kind, tool, key);
    return this.d.raise('job.pick', {
      kind: 'taste', may_answer: 'verified_channel', question: `${pick.question} ${tool} made it for ${kind}; ${pictures.map((p) => p.name).join(' is shown beside the ')}.`,
      options: [{ id: 'take', label: 'Take it', decision: 'none' }, { id: 'redo', label: "Don't take it", decision: 'none' }],
      recommended: null, deadline: this.d.now() + DAY, fallback: 'you', default: 'redo', provisional: false, owner: 'you', key: sha256Hex(new TextEncoder().encode(`pick ${key}`)), pinned_to: { kind: 'evidence', ref: manifest },
    });
  }
  private async wholeFigure(sha: string, kind: string, tool: string, key: string): Promise<void> {
    const manifest = await this.d.keep(new TextEncoder().encode(JSON.stringify({ pictures: [{ name: 'frame.0', sha256: sha, size: (await this.d.read(sha)).length }] })), `job:${kind}/${tool}#pick`);
    await this.d.raise('job.pick', {
      kind: 'taste', may_answer: 'verified_channel', question: `Take this whole figure? ${tool} made it for ${kind}.`,
      options: [{ id: 'take', label: 'Take it', decision: 'none' }, { id: 'redo', label: "Don't take it", decision: 'none' }],
      recommended: null, deadline: this.d.now() + DAY, fallback: 'you', default: 'redo', provisional: false, owner: 'you', key: sha256Hex(new TextEncoder().encode(`pick whole ${key}`)), pinned_to: { kind: 'evidence', ref: manifest },
    });
  }
  private async ask(kind: string, tool: string, usd: number, key: string, issue: string): Promise<string> {
    const ask = await this.d.raise('job.paid', authorityAsk(`Run ${tool} for ${kind} once, at $${usd} a run?`, ['run', 'Run it once'], ['decline', "Don't run it"], this.d.now() + DAY, key), { steps: [{ does: `Run the paid tool ${tool} once for ${kind}, at $${usd}`, changes: [], undo: null, public: false, cost: usd }], diff: key });
    this.asked.set(key, ask);
    (this.saved.paid ??= {})[ask] ??= { decision: null, kind, key, usd, issue };
    this.save();
    return ask;
  }
  /** The folder a job's output checks run in: the hub's jobs folder, which holds none of the outputs' bytes. */
  private dir(): string {
    const dir = join(this.d.root, 'jobs');
    mkdirSync(dir, { recursive: true });
    return dir;
  }
}
