// A plug-in's model jobs (#366): `deep.runner.run` goes to the runner R1 built, on your own agent, headless on your
// plan. Here are the job's shape as the plug-in gives it, the prompt the agent reads and what its run answered. The
// host checks each handle against the plug-in's grant before any of this, and filters what the answer cites after.
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { canonicalize, sha256Hex, type JsonValue } from '@deepbuild/contracts';
import { ulid, type Event, type RecordStore } from '@deepbuild/record';
import type { JobRecord, Runner } from '@deepbuild/runner';
import type { Cleanup, Supervisor, Used } from '@deepbuild/supervisor';
import type { Entry, Ext, Manifest } from './host-types.js';
import { CORE, HostFiles, message, within } from './host-shared.js';
import { toolPlantEnv } from './plant.js';
import { PLUGIN_KINDS } from './plugin-kinds.js';
import { NODE_HOME, NODE_LIBS } from './node-runtime.js';
import type { ImageCall, ImageTool, ServedJob } from './models.js';
import type { SecretProxy } from './job-proxy.js';
import type { Decode } from './job-decode.js';
import { buildOf, counterOf, encodedInputs, fixtureBytes, fixtureInputs, kindData, kindOf, paramsOf, takes, toolOf, urlOf, type HeldJobs, type JobBytes, type JobCall, type JobCounter, type JobKind, type JobTool, type Qualified, type Weight } from './job-kinds.js';
const PAGE = 1000;
interface JobsOptions {
  record: RecordStore; now(): number; runner: Runner | undefined;
  served?(piece: string, model: string, prompt: string, deadline: number): Promise<ServedJob | undefined>;
  access: {
    reaches(ext: Ext, kind: string): boolean;
    visible(ext: Ext, event: Event): unknown;
    refuse(ext: Ext, scope: string | undefined, clause: string, given: unknown): Promise<void>;
  };
}
/** Model job execution and its grant-filtered inputs and answers. */
export class Jobs {
  constructor(private readonly options: JobsOptions) {}
  /**
   * A model job for a plug-in, through the runner (#366). Every handle it names is checked against its grant before
   * any job is recorded; the agent gets each one's content, filtered as the plug-in would read it; the answer cites
   * only handles the grant reaches, is recorded as a reading and is as old as the oldest reading it cites.
   */
  async runJob(ext: Ext, given: unknown, scope: string | undefined): Promise<Answer> {
    const id = ext.entry.id;
    const job = jobRequest(given);
    const runner = this.options.runner;
    if (!runner && job.model === undefined) throw Error('deep.runner.run: this hub has no runner, so no model job runs');
    const inputs: { handle: string; content: unknown }[] = [];
    for (const handle of job.inputs) {
      const reached = await this.reach(ext, handle);
      if ('why' in reached) {
        await this.options.access.refuse(ext, scope, `inputs: ${handle.slice(0, handle.indexOf(':'))}`, given).catch(() => undefined);
        throw Error(`deep.runner.run: ${reached.why}; no job started`);
      }
      inputs.push({ handle, content: reached.content });
    }
    // An action call waits for its job, to the job's own deadline and a minute for the runner to end it.
    if (scope !== undefined) ext.deadlines.get(scope)?.(job.deadline + 60_000);
    const rec = job.model === undefined ? await runner!.run({ kind: 'read', agent: 'claude-code', prompt: jobPrompt(id, inputs, job.prompt), deadline_ms: job.deadline }) : await this.served(job.model, jobPrompt(id, inputs, job.prompt), id, job.deadline);
    const said = answered(rec, job.budget);
    const cites: string[] = [];
    let asOf: number | null = null;
    let staleAt: number | null = null;
    for (const handle of said.cites) {
      const reached = await this.reach(ext, handle);
      if ('why' in reached) continue;
      cites.push(handle);
      if (reached.as_of !== null) asOf = Math.min(asOf ?? reached.as_of, reached.as_of);
      if (reached.stale_at !== null) staleAt = Math.min(staleAt ?? reached.stale_at, reached.stale_at);
    }
    const now = this.options.now();
    const answer: Answer = { handle: `reading:${ulid(now)}`, value: said.value, cites, as_of: asOf ?? now, stale_at: staleAt };
    await this.options.record.append(CORE, {
      v: 1, id: ulid(now), kind: 'runner.answered', subject: answer.handle, ts: now,
      data: { reading: answer.handle, piece: id, job: rec.job, value: answer.value as JsonValue, cites, as_of: answer.as_of, stale_at: staleAt },
    });
    return answer;
  }

  private async served(model: string, prompt: string, piece: string, deadline: number): Promise<Ended> {
    const ran = await this.options.served?.(piece, model, prompt, deadline);
    if (!ran) throw Error(`deep.runner.run: no loaded piece registers the model ${model}; no job started`);
    if (ran.failed !== undefined) throw Error(`deep.runner.run: the job ${ran.job} failed: ${ran.failed}`);
    return { job: ran.job, state: 'finished', ...(ran.result === undefined ? {} : { result: ran.result }) };
  }

  /**
   * A handle as the plug-in's grant reaches it (#366): one of its own sources' readings or its own jobs' answers, with
   * its as-of time and when it goes stale; a session's events, filtered as deep.record.query gives them, only when the
   * grant names text, since a session handle is its transcript; nothing else.
   */
  async reach(ext: Ext, handle: string): Promise<{ content: unknown; as_of: number | null; stale_at: number | null } | { why: string }> {
    const id = ext.entry.id;
    const [type] = handle.split(':', 1);
    if (type === 'reading') {
      // A reading it read through one of its edges (#103): what crossed the edge, never the provider's store or grant.
      const crossed = ext.edgeReads.get(handle);
      if (crossed) return { content: { edge: crossed.edge, value: crossed.value, as_of: crossed.at }, as_of: crossed.at, stale_at: null };
      const [r] = (await this.options.record.raw('SELECT value, unit, as_of, source FROM readings WHERE reading = ?', [handle])) as { value: string; unit: string; as_of: number; source: string }[];
      const source = r ? ext.sources.get(r.source) : undefined;
      if (r && (source || ext.released)) {
        return { content: { source: r.source, value: Number(r.value), unit: r.unit, as_of: r.as_of }, as_of: r.as_of, stale_at: source?.variant === 'polled' ? r.as_of + source.freshFor : null };
      }
      const a = await this.answerOf(handle);
      if (a && (a.piece === id || ext.released)) return { content: { value: a.value, cites: a.cites, as_of: a.as_of }, as_of: a.as_of, stale_at: a.stale_at };
      return { why: `${handle} is outside ${id}'s grant: it is no reading of ${id}'s own sources or jobs` };
    }
    if (type === 'session') {
      const { text, projects } = ext.entry.grant;
      if (!text && !ext.released) return { why: `${handle} is outside ${id}'s grant: it was granted content-free fields only, no text, and a session handle is its transcript` };
      const session = handle.slice('session:'.length);
      const rows = (await this.options.record.raw('SELECT log_pos, kind FROM events WHERE session_id = ? ORDER BY log_pos', [session])) as { log_pos: number; kind: string }[];
      if (!rows.length) return { why: `${handle} is no session in your record` };
      // Only its own stretch of the log, and only the kinds the grant reaches, are read.
      const kinds = [...new Set(rows.map((r) => r.kind))].filter((k) => this.options.access.reaches(ext, k));
      const last = rows[rows.length - 1]!.log_pos;
      const events: unknown[] = [];
      for (let after = rows[0]!.log_pos - 1; kinds.length && after < last;) {
        const page = await this.options.record.read({ after, limit: PAGE, kinds });
        for (const e of page) {
          const seen = e.session === session && e.log_pos <= last ? this.options.access.visible(ext, e) : undefined;
          if (seen !== undefined) events.push(seen);
        }
        if (page.length < PAGE) break;
        after = page[page.length - 1]!.log_pos;
      }
      if (!events.length) return { why: `${handle} is outside ${id}'s grant: none of its events is of a kind${projects ? ' or project' : ''} the grant names` };
      return { content: events, as_of: null, stale_at: null };
    }
    return { why: `${handle} is outside ${id}'s grant: a job reads only the plug-in's own readings and answers, and, with text in its grant, a session` };
  }

  /** A job's answer the record holds, by its reading handle. */
  async answerOf(handle: string): Promise<{ piece: string; value: unknown; cites: string[]; as_of: number; stale_at: number | null } | undefined> {
    const [row] = (await this.options.record.raw("SELECT data FROM events WHERE kind = 'runner.answered' AND subject = ? LIMIT 1", [handle])) as { data: string }[];
    return row ? JSON.parse(row.data) : undefined;
  }
}

/** How long one run of a job tool may take (#1922), and the most it may write on stdout. */
const JOB_MS = 120_000;
const JOB_OUT = 256 * 1024 * 1024; // #154: a 60 s stereo 24-bit stem, as base64, passes 16 MiB; #125: a 50 MB mesh twice, as base64
const JOB_FILES = 1024 * 1024 * 1024;
/** The longest stderr line read for a counter (#1925); a counter's line is far shorter. */
const COUNTER_LINE = 4096;
/**
 * A tool's answer, `{outputs}` with each output's bytes in base64 and `{files}`, the files it left in `folder` (#5329),
 * as bytes by name. A tool refuses an input by answering `{refused}` instead (#3035), as a tool's host does with a 422.
 */
function outputsOf(tool: string, answer: unknown, folder?: string, cap = JOB_FILES, held?: Held): Record<string, Uint8Array> {
  const { outputs, refused, failed, blocked, files } = (typeof answer === 'object' && answer !== null ? answer : {}) as { outputs?: unknown; refused?: unknown; failed?: unknown; blocked?: unknown; files?: unknown };
  if (typeof refused === 'string') throw Object.assign(Error(refused), { name: 'JobRefused' });
  if (typeof failed === 'string') throw Error(failed);
  if (typeof blocked === 'object' && blocked !== null && !Array.isArray(blocked)) throw new JobBlocked(`${tool} holds the run: ${JSON.stringify(blocked)}`, blocked as Record<string, JsonValue>);
  const written = folder === undefined || files === undefined ? undefined : filesOf(tool, folder, files, cap, held);
  if (written && outputs === undefined) return written;
  if (typeof outputs !== 'object' || outputs === null || !Object.values(outputs).every((v) => typeof v === 'string')) throw Error(`${tool} wrote no {outputs}, each output's bytes in base64`);
  const both = Object.keys(outputs).find((n) => written && Object.hasOwn(held?.paths ?? written, n));
  if (both !== undefined) throw Error(`${tool} wrote ${both} both as a file and in {outputs}`);
  return Object.fromEntries([...Object.entries(outputs as Record<string, string>).map(([n, b]) => [n, new Uint8Array(Buffer.from(b, 'base64'))] as const), ...Object.entries(written ?? {})]);
}
function ownFile(path: string): { fd: number; size: number } | undefined {
  let fd: number;
  try { fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); } catch { return undefined; }
  const stat = fstatSync(fd);
  if (stat.isFile() && stat.nlink === 1) return { fd, size: stat.size };
  closeSync(fd);
  return undefined;
}
interface Held { folder: string; paths: Record<string, string>; made: { dev: bigint; ino: bigint }; left?: string }
function movedOut(fd: number, size: number, from: string, to: string): boolean {
  const checked = fstatSync(fd, { bigint: true });
  renameSync(from, to);
  const moved = lstatSync(to, { bigint: true });
  return moved.isFile() && moved.nlink === 1n && moved.dev === checked.dev && moved.ino === checked.ino && moved.size === BigInt(size);
}
function filesOf(tool: string, folder: string, files: unknown, cap: number, held?: Held): Record<string, Uint8Array> {
  if (!Array.isArray(files) || !files.every((n) => typeof n === 'string')) throw Error(`${tool} named its {files} as no list of names`);
  if (held && files.length) {
    if (held.left !== undefined) throw Error(`${tool}'s run wasn't cleaned up (${held.left}), so a process of it may still write its files`);
    const now = lstatSync(folder, { bigint: true });
    if (!now.isDirectory() || now.dev !== held.made.dev || now.ino !== held.made.ino) throw Error(`${tool} replaced its outputs' folder`);
  }
  const left = new Set(readdirSync(folder));
  const written: [string, Uint8Array][] = [];
  let size = 0;
  for (const name of new Set(files as string[])) {
    const file = left.has(name) ? ownFile(join(folder, name)) : undefined;
    if (!file) throw Error(`${tool} named ${name} in {files}, which is no file of its own in its outputs' folder`);
    try {
      size += file.size;
      if (size > cap) throw Error(`${tool} wrote more than ${cap} bytes of files`);
      if (!held) written.push([name, readFileSync(file.fd)]);
      else if (movedOut(file.fd, file.size, join(folder, name), join(held.folder, name))) held.paths[name] = join(held.folder, name);
      else throw Error(`${tool} changed ${name} in its outputs' folder while it was taken as its file`);
    } finally {
      closeSync(file.fd);
    }
  }
  return Object.fromEntries(written);
}
function csvDifference(wrote: string, expected: string): string | undefined {
  const lines = (t: string): string[][] | undefined => (t.includes('"') || !t.endsWith('\n') ? undefined : t.slice(0, -1).split('\n').map((l) => l.split(',')));
  const [a, b] = [lines(wrote), lines(expected)];
  if (!a || !b || a[0]!.length < 2 || a[0]!.join(',') !== b[0]!.join(',')) return undefined;
  const header = a[0]!;
  for (let r = 1; r < Math.max(a.length, b.length); r += 1) {
    const [x, y] = [a[r], b[r]];
    if (!x || !y) return `row ${r}: it wrote ${x ? x.join(',') : 'no row'}, where the fixture expects ${y ? y.join(',') : 'no row'}`;
    const k = header.findIndex((_, i) => x[i] !== y[i]);
    if (k < 0) continue;
    const at = k > 0 ? ` (${y.slice(0, k).join(', ')}) of ${header.slice(0, k).join(', ')}` : '';
    return `row ${r}${at}: its ${header[k]} is ${JSON.stringify(x[k] ?? '')}, where the fixture expects ${JSON.stringify(y[k] ?? '')}`;
  }
  return undefined;
}
/**
 * Where a tool's output and a fixture's expected one first differ (#3035): in JSON the path and what each holds there,
 * in CSV of one header (#515) the first differing row by its leading values. Undefined for any other bytes.
 */
function unlisted(fixture: string, rows: Record<string, Record<string, Record<string, JsonValue>[]>> | undefined, wrote: Record<string, Uint8Array>): string[] {
  const found: string[] = [];
  for (const [output, fields] of Object.entries(rows ?? {})) {
    let doc: unknown;
    try { doc = JSON.parse(Buffer.from(wrote[output] ?? []).toString('utf8')); } catch { doc = undefined; }
    for (const [field, entries] of Object.entries(fields)) {
      const held = doc !== null && typeof doc === 'object' ? (doc as Record<string, unknown>)[field] : undefined;
      const list = (Array.isArray(held) ? held : []).filter((x): x is Record<string, JsonValue> => x !== null && typeof x === 'object' && !Array.isArray(x));
      for (const e of entries) {
        const n = list.filter((x) => Object.entries(e).every(([k, v]) => x[k] !== undefined && Buffer.from(canonicalize(x[k]!)).equals(Buffer.from(canonicalize(v))))).length;
        if (n !== 1) found.push(`at the fixture ${fixture}: its ${output}'s ${field} holds ${n} rows for ${JSON.stringify(e)}, where the fixture's own list of the source's entries expects one`);
      }
    }
  }
  return found;
}

function firstDifference(wrote: string, expected: string): string | undefined {
  const nested = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
  let a: unknown;
  let b: unknown;
  try { [a, b] = [JSON.parse(wrote), JSON.parse(expected)]; } catch { return csvDifference(wrote, expected); }
  if (!nested(a) || !nested(b)) return undefined;
  const show = (v: unknown): string => (JSON.stringify(v) ?? 'nothing').slice(0, 200);
  const walk = (x: unknown, y: unknown, path: string): string | undefined => {
    const lists = Array.isArray(x) && Array.isArray(y);
    // Lists of two lengths differ at the first place their entries do, each entry whole.
    if (nested(x) && nested(y) && Array.isArray(x) === Array.isArray(y) && !(lists && x.length !== y.length)) {
      for (const k of new Set([...Object.keys(y), ...Object.keys(x)])) {
        const found = walk(x[k], y[k], `${path}/${k}`);
        if (found) return found;
      }
      return undefined;
    }
    if (lists) return (y as unknown[]).concat(x).map((_, i) => i).filter((i) => show(x[i]) !== show(y[i])).map((i) => `${path}/${i}: it wrote ${show(x[i])}, where the fixture expects ${show(y[i])}`)[0];
    return show(x) === show(y) ? undefined : `${path}: it wrote ${show(x)}, where the fixture expects ${show(y)}`;
  };
  return walk(a, b, '');
}
/** A run its tool's host holds BLOCKED (#509), such as a word an engine has no pronunciation for: the host's cause. */
class JobBlocked extends Error {
  constructor(message: string, readonly blocked: Record<string, JsonValue>) {
    super(message);
    this.name = 'JobBlocked';
  }
}
/** A job kind as an install holds it (#1922), with the tools that joined it. */
export interface JobListing { kind: string; plugin: string; descriptor: JobKind; tools: { tool: string; plugin: string; build: string | null; host?: string; descriptor: JobTool; provider?: string; qualified?: Qualified; secret?: string; model?: string }[] }
const IMAGE_ALLOWS: ('export' | 'report' | 'post')[] = ['export', 'report', 'post'];
const IMAGE_RUN_S = 3600;
function imageTool(kind: JobKind, image: ImageTool): JobListing['tools'][number] {
  const tool = `${image.name}@${image.version}`;
  return {
    tool, plugin: image.owner, build: null, provider: image.provider, model: image.name, ...(image.row.secret && { secret: image.row.secret }),
    descriptor: { tool, params: kind.schema.params, run: kind.images!, qualification: null, cost: { usd: image.row.usd ?? 0 }, license: typeof image.row.license === 'string' ? { name: image.row.license, allows: IMAGE_ALLOWS } : image.row.license, timeout_s: IMAGE_RUN_S },
  };
}

export interface JobToolsOptions {
  entries: Readonly<Record<string, Entry>>; supervisor: Supervisor; home: string; now(): number; files: HostFiles; plant: string | undefined;
  triple: string;
  secret?(owner: string, name: string): Promise<string | undefined>;
  images?(): ImageTool[];
  imageProxy?(model: string, call: ImageCall): Promise<{ via: string; close(): Promise<void> }>;
  /** The hub's canvas core (#518): a kind whose qualification names a core call is qualified there. */
  canvas?: (call: Record<string, unknown>) => Promise<Record<string, unknown>>;
  decode?: Decode;
}
/** Qualified tool builds and their bounded process/host calls. */
export class JobTools {
  private builds: Record<string, string>;
  constructor(private readonly options: JobToolsOptions) { this.builds = options.files.read('job-builds.json'); }
  keep(held: HeldJobs): void {
    this.builds = { ...this.builds, ...Object.fromEntries(held.tools.flatMap((t) => (t.build === null ? [] : [[`${t.tool} ${this.options.triple}`, t.build]]))) };
    this.options.files.save('job-builds.json', this.builds);
  }
  jobs(): JobListing[] {
    const entries = Object.values(this.options.entries);
    const images = this.options.images?.() ?? [];
    return entries.flatMap((e) => Object.entries(e.jobs?.kinds ?? {}).map(([kind, descriptor]) => ({
      kind, plugin: e.id, descriptor,
      tools: [
        ...entries.flatMap((t) => (t.jobs?.tools ?? []).filter((x) => x.kind === kind).map((x) => ({ tool: x.tool, plugin: t.id, build: x.build, ...(x.host && { host: x.host }), descriptor: x.descriptor, ...(x.provider ? { provider: x.provider } : {}), ...(x.qualified ? { qualified: x.qualified } : {}) }))),
        ...(descriptor.images ? images.map((image) => imageTool(descriptor, image)) : []),
      ],
    })));
  }

  jobParams(kind: string, value: unknown): Record<string, JsonValue> {
    const held = this.jobs().find((k) => k.kind === kind);
    if (!held) throw Error(`no installed package registers the job kind ${kind}`);
    return paramsOf(held.descriptor.schema.params, value);
  }

  async runJobTool(tool: string, kind: string, params: Record<string, JsonValue>, inputs: JobBytes, call?: Omit<JobCall, 'provider'>, stop?: AbortSignal, watch?: (counter: JobCounter) => void, usage?: (used: Used) => void, stored?: (files: Record<string, string>, remove: () => void) => void): Promise<Record<string, Uint8Array>> {
    const { folder, held, owner } = this.jobTool(tool, kind);
    if (held.provider && !call) throw Error(`${tool} calls ${held.provider}, so its run needs its submission key and call journal`);
    if (held.model !== undefined && call && this.options.imageProxy) {
      const images = await this.options.imageProxy(held.model, call);
      try {
        return await this.runTool(folder, held.descriptor, params, inputs, { provider: held.provider!, ...call, via: images.via }, stop, watch, usage, true, stored);
      } finally {
        await images.close();
      }
    }
    let proxy: SecretProxy | undefined;
    if (held.provider && held.secret) {
      const value = await this.options.secret?.(owner, held.secret);
      if (value === undefined) throw new JobBlocked(`${tool}'s secret ${held.secret} isn't set`, { secret: held.secret, reason: `${owner}'s secret ${held.secret}, which ${tool} calls ${held.provider} with, isn't set` });
      proxy = await (await import('./job-proxy.js')).secretProxy(held.provider, value);
    }
    try {
      return await this.runTool(folder, held.descriptor, params, inputs, held.provider && call ? { provider: held.provider, ...call, ...(proxy && { via: proxy.via }) } : undefined, stop, watch, usage, true, stored);
    } finally {
      await proxy?.close();
    }
  }

  async jobSecretMissing(tool: string, kind: string): Promise<string | undefined> {
    const { held, owner } = this.jobTool(tool, kind);
    if (!held.provider || !held.secret) return undefined;
    return (await this.options.secret?.(owner, held.secret)) === undefined ? held.secret : undefined;
  }

  async jobHostReport(tool: string, kind: string): Promise<{ weights: Weight[]; capabilities: string[] }> {
    const url = urlOf(this.jobTool(tool, kind).held.descriptor);
    if (!url) throw Error(`${tool} runs on this machine, so no host reports for it`);
    const report = await this.hostCall(tool, new URL('/report', url), 'GET');
    const r = (typeof report === 'object' && report !== null ? report : {}) as { weights?: unknown; capabilities?: unknown };
    const weights = Array.isArray(r.weights) ? r.weights.filter((w): w is Weight => typeof w?.name === 'string' && typeof w?.sha256 === 'string') : [];
    return { weights, capabilities: Array.isArray(r.capabilities) ? r.capabilities.filter((c): c is string => typeof c === 'string') : [] };
  }

  private jobTool(tool: string, kind: string): { folder: string; held: HeldJobs['tools'][number]; owner: string } {
    const owner = Object.values(this.options.entries).find((e) => e.jobs?.tools.some((t) => t.kind === kind && t.tool === tool));
    const held = owner?.jobs!.tools.find((t) => t.kind === kind && t.tool === tool);
    if (owner && held) return { folder: owner.folder, held, owner: owner.id };
    const listing = this.jobs().find((k) => k.kind === kind && k.descriptor.images);
    const image = listing?.tools.find((t) => t.tool === tool && t.model !== undefined);
    if (!listing || !image) throw Error(`${tool} isn't a qualified tool of ${kind}`);
    return { folder: this.options.entries[listing.plugin]!.folder, held: { kind, ...image }, owner: image.plugin };
  }

  /**
   * One call to a tool's host (#1924), made by the hub, never the package: to the URL its descriptor names on the host
   * its manifest names, with no redirect, bounded in time and size; its answer's JSON. An answer that isn't 200 throws
   * with the host's own `error` text, and a 409 `{blocked: cause}` (#509), a run the host holds until you change its
   * inputs, throws a JobBlocked carrying that cause.
   */
  private async hostCall(tool: string, url: URL, method: 'GET' | 'POST', body?: string): Promise<unknown> {
    const answer = await globalThis.fetch(url, {
      method, ...(body !== undefined && { body, headers: { 'content-type': 'application/json' } }),
      redirect: 'manual', signal: AbortSignal.timeout(JOB_MS),
    });
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of answer.body ?? []) {
      size += chunk.byteLength;
      if (size > JOB_OUT) throw Error(`${tool}'s host answered more than ${JOB_OUT} bytes`);
      chunks.push(chunk);
    }
    let json: unknown;
    try { json = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { json = undefined; }
    const said = (typeof json === 'object' && json !== null ? json : {}) as { error?: unknown; blocked?: unknown; refused?: unknown };
    if (answer.status === 409 && typeof said.blocked === 'object' && said.blocked !== null) throw new JobBlocked(`${tool}'s host holds the run: ${JSON.stringify(said.blocked)}`, said.blocked as Record<string, JsonValue>);
    if (answer.status === 422 && typeof said.refused === 'string') throw Object.assign(Error(said.refused), { name: 'JobRefused' });
    if (answer.status !== 200) throw Error(`${tool}'s host answered ${method} ${url.pathname} with ${answer.status}${typeof said.error === 'string' ? `: ${said.error}` : ''}`);
    if (json === undefined) throw Error(`${tool}'s host answered ${method} ${url.pathname} with no JSON`);
    return json;
  }

  /**
   * One run of a job tool (#1922): `node <its dir>/<its entry>` through the supervisor, in the platform sandbox with only
   * its own files and Node to read, given `{params, inputs}` (each input's bytes in base64, or `{file, sha256}` for one its
   * kind gives by file, which it may also read) on stdin and writing `{outputs}` in base64 on stdout. A tool
   * that calls a provider is also given `call` (#1923), and may reach that one host and write its call journal's folder.
   * Its counters come as lines on stderr while it runs (`counterOf`), each handed to `watch` (#1925); its other text is its own.
   */
  private async runTool(folder: string, tool: JobTool, params: Record<string, JsonValue>, inputs: JobBytes, call?: JobCall, stop?: AbortSignal, watch?: (counter: JobCounter) => void, usage?: (used: Used) => void, job = false, stored?: (files: Record<string, string>, remove: () => void) => void): Promise<Record<string, Uint8Array>> {
    const given = { params, inputs: encodedInputs(inputs), ...(call ? { call } : {}) };
    // A tool off the machine (#1924): one POST of the same object to its URL, answered the same way.
    if ('url' in tool.run) return outputsOf(tool.tool, await this.hostCall(tool.tool, new URL(tool.run.url), 'POST', JSON.stringify(given)));
    // A tool of the canvas core (#518) takes its input while an export draws: only an export runs it.
    if ('core' in tool.run) throw Error(`${tool.tool} runs in the canvas core while an export draws, so no job runs it on its own`);
    const { supervisor } = this.options;
    // By its real path (#3005): node gives a tool its own real path as import.meta.url but argv[1] as spelled, so a
    // tool under a symlinked hub home that checks it is the main module would see two paths and never run.
    const dir = realpathSync(join(folder, tool.run.dir));
    const run = `run:${ulid(this.options.now())}`;
    const files = join(this.options.home, 'jobs', 'out', run.slice('run:'.length));
    const plant = process.env.DEEP_5329_PLANT;
    const held = join(this.options.home, 'jobs', 'held', run.slice('run:'.length));
    const remove = (): void => { for (const f of [files, held]) rmSync(f, { recursive: true, force: true }); };
    mkdirSync(files, { recursive: true });
    const made = lstatSync(files, { bigint: true });
    if (stored) mkdirSync(held, { recursive: true });
    let stays = false;
    const decoding = tool.decodes && this.options.decode ? await (await import('./job-decode.js')).decodeService(files, this.options.decode) : undefined;
    try {
      const out: Buffer[] = [];
      let size = 0;
      const text = new StringDecoder('utf8');
      let line = '';
      const counters = (chunk: Buffer) => {
        const lines = (line + text.write(chunk)).split('\n');
        line = lines.pop()!;
        // A line longer than any counter's is the tool's own text, so it isn't kept to the end.
        if (line.length > COUNTER_LINE) line = '';
        for (const l of lines) {
          const counter = counterOf(l);
          if (counter) watch!(counter);
        }
      };
      if (call) mkdirSync(dirname(call.journal), { recursive: true });
      const started = await supervisor.start({
        run, argv: [process.execPath, join(dir, tool.run.entry)], cwd: dir, inherit: false, input: Buffer.from(JSON.stringify({ ...given, out: files, ...(decoding && { decode: decoding.via }) })),
        env: { PATH: '/usr/bin:/bin', HOME: dir, DEEP_TARGET_TRIPLE: this.options.triple, ...toolPlantEnv(job), ...(NODE_LIBS.length ? { OPENSSL_CONF: '/dev/null' } : {}) },
        grant: { read: [NODE_HOME, ...NODE_LIBS, dir, ...Object.values(inputs).flat().flatMap((i) => ('file' in i ? [i.file] : []))], write: [files, ...(call ? [dirname(call.journal)] : [])], ...(call || decoding ? { hosts: [...(call ? [call.via ?? call.provider] : []), ...(decoding ? [decoding.via] : [])] } : {}) },
        output: { stdout: (chunk: Buffer) => { size += chunk.length; if (size <= JOB_OUT) out.push(chunk); }, stderr: watch ? counters : () => undefined },
      });
      if (started.status !== 'started') throw Error(`the sandbox held ${tool.tool}: BLOCKED on ${started.kind}`);
      const end = () => void supervisor.signal(run, 'SIGTERM').catch(() => undefined);
      if (stop?.aborted) end();
      stop?.addEventListener('abort', end, { once: true });
      let cleaned: Cleanup | undefined;
      try {
        const exit = await within(tool.timeout_s === undefined ? JOB_MS : tool.timeout_s * 1000, `${tool.tool}'s run`, supervisor.wait(run));
        if (stop?.aborted) throw Error(`${tool.tool}'s run was stopped: every request for it was cancelled`);
        if (exit.code !== 0) throw Error(`${tool.tool} exited ${exit.code ?? exit.signal}`);
      } finally {
        const used = usage && supervisor.used(run);
        if (used) usage(used);
        stop?.removeEventListener('abort', end);
        cleaned = await supervisor.cleanup(run).catch(() => undefined);
      }
      if (size > JOB_OUT) throw Error(`${tool.tool} wrote more than ${JOB_OUT} bytes`);
      let answer: unknown;
      try { answer = JSON.parse(Buffer.concat(out).toString('utf8')); } catch { answer = undefined; }
      const paths: Record<string, string> = {};
      const wrote = outputsOf(tool.tool, answer, plant === 'host_reads_stdout_only' ? undefined : files, tool.out_mb === undefined ? JOB_FILES : tool.out_mb * 1024 * 1024, stored && { folder: held, paths, made, ...(cleaned?.outcome !== 'clean' && { left: cleaned ? cleaned.left.join(', ') || cleaned.outcome : 'its cleanup failed' }) });
      stays = stored !== undefined;
      stored?.(paths, remove);
      return wrote;
    } finally {
      await decoding?.close();
      if (!stays) remove();
    }
  }
  /**
   * A tool's qualification by the canvas core (#518): the core's `call` on the tool by name, with a plug-in's program
   * handed over as the host runs it. Nothing the tool says counts: the core reads its delivery back. Undefined when it
   * qualifies, else why it doesn't.
   */
  private async coreQualifies(call: string, kind: string, tool: string, descriptor: JobTool, folder: string): Promise<string | undefined> {
    if (!this.options.canvas) return 'this hub has no canvas core to qualify it on';
    const d = descriptor as JobTool & { codecs?: unknown; containers?: unknown; hardware?: unknown; input?: unknown; frame_delay?: unknown };
    const dir = 'dir' in d.run ? realpathSync(join(folder, d.run.dir)) : ''; // as runTool spawns it (#3005)
    const program = 'dir' in d.run ? [{ kind, tool, codecs: d.codecs, containers: d.containers, hardware: d.hardware, input: d.input, frame_delay: d.frame_delay, argv: [process.execPath, join(dir, d.run.entry)], cwd: dir }] : [];
    let reply: Record<string, unknown>;
    try { reply = await this.options.canvas({ call, tool, job_tools: program }); } catch (e) { return message(e); }
    if (reply.outcome === 'qualified') return undefined;
    return `the canvas core answers ${JSON.stringify(reply).slice(0, 600)}`;
  }
  async qualify(entry: Entry, manifest: Manifest, ext: Ext): Promise<HeldJobs> {
    const refuse = (why: string): never => { throw Error(`${why}, so ${entry.id}@${entry.version} isn't installed`); };
    const kinds: HeldJobs['kinds'] = {};
    for (const kind of manifest.jobs ?? []) {
      if (!ext.jobKinds.has(kind)) refuse(`${entry.id}'s manifest declares the job kind ${kind}, which its code doesn't register`);
      try { kinds[kind] = kindData(kind, kindOf(kind, ext.jobKinds.get(kind)), entry.folder); } catch (e) { refuse(message(e)); }
    }
    const plugin = entry.id.slice(entry.id.indexOf('/') + 1);
    const listed = new Set(Object.values(kinds).flatMap((k) => k.output_checks));
    for (const check of manifest.checks ?? []) {
      const own = check.startsWith(`ext.${plugin}.`) || (manifest.replaces ?? []).includes(check) || Object.keys(kinds).some((k) => check.startsWith(k) && '_.'.includes(check[k.length] ?? '')) || PLUGIN_KINDS[check] === entry.id;
      if (!own && !listed.has(check) && !ext.released) refuse(`${entry.id}'s manifest names the check ${check}, which is neither its own name nor an output check of a job kind it registers`);
    }
    const tools: HeldJobs['tools'] = [];
    for (const { kind, tool, host, provider, secret } of manifest.job_tools ?? []) {
      const raw = ext.jobTools.find((t) => t.kind === kind && (t.tool as { tool?: unknown } | null)?.tool === tool);
      if (!raw) return refuse(`${entry.id}'s manifest declares the tool ${tool} of ${kind}, which its code doesn't register`);
      let descriptor: JobTool;
      try { descriptor = toolOf(kind, raw.tool, entry.folder, host); } catch (e) { return refuse(message(e)); }
      const held = kinds[kind] ?? this.jobs().find((k) => k.kind === kind)?.descriptor;
      if (!held) return refuse(`${entry.id}'s tool ${tool} joins the job kind ${kind}, which no installed package registers`);
      const byFile = Object.values(held.schema.inputs).some((i) => i.by_file);
      if (byFile && !('dir' in descriptor.run)) refuse(`${entry.id}'s tool ${tool} of ${kind} isn't its package's own files on this machine (run {dir, entry}), and ${kind} gives an input by file, which only such a tool reads`);
      if (held.runner && !('url' in descriptor.run)) refuse(`${entry.id}'s tool ${tool} of ${kind} runs on this machine, and ${kind} runs its tools only through the private runner, at run {url} on the runner's host`);
      // A tool off the machine has no files here, so no build: its weights, by hash, are its job key's (#1924).
      const data = (dir: string) => new Set(Object.values(kinds).flatMap((k) => Object.values(k.data ?? {})).flatMap((d) => (typeof d === 'string' ? [d] : 'path' in d ? [d.path] : [])).map((path) => relative(dir, path)));
      const build = 'dir' in descriptor.run ? buildOf(join(entry.folder, descriptor.run.dir), descriptor.run.entry, this.options.plant, data(descriptor.run.dir)) : null;
      const before = this.builds[`${tool} ${this.options.triple}`];
      if (build !== null && before !== undefined && before !== build) refuse(`${entry.id}'s tool ${tool} qualified on ${this.options.triple} as build ${before}, and these files are build ${build}: one name@version is one build, so the changed tool takes a new version`);
      // #518: a kind whose input arrives while it runs is qualified by the canvas core, on the kind's fixture film.
      if (held.qualification.core) {
        const why = await this.coreQualifies(held.qualification.core, kind, tool, descriptor, entry.folder);
        if (why) return refuse(`${entry.id}'s tool ${tool} fails ${kind}'s qualification: ${why}, and it doesn't join ${kind}`);
      }
      const unknown = [...(descriptor.outputs ?? []), ...(descriptor.may_write ?? [])].filter((o) => !Object.hasOwn(held.outputs, o));
      if (unknown.length) refuse(`${entry.id}'s tool ${tool} names the outputs ${unknown.join(', ')}, which ${kind} doesn't declare`);
      // A fixture runs on the tools whose own params take it (#3035), so a kind of several formats qualifies each
      // tool on its format's fixtures; a tool that takes none of them has nothing to qualify on.
      const fixtures = held.qualification.fixtures.filter((f) => takes(descriptor.params, paramsOf(held.schema.params, f.params)));
      if (held.qualification.fixtures.length && !fixtures.length) refuse(`${entry.id}'s tool ${tool} takes the params of none of ${kind}'s qualification fixtures, so nothing qualifies it, and it doesn't join ${kind}`);
      const differs: string[] = [];
      const ran: Qualified['fixtures'] = {};
      const written: Record<string, Record<string, Uint8Array>> = {};
      for (const f of fixtures) {
        let wrote: Record<string, Uint8Array>;
        // A tool that calls a provider calls it here too (#1923), with a journal of its own that outlives nothing.
        const scratch = provider || byFile ? join(this.options.home, 'jobs', 'qualify', ulid(this.options.now())) : undefined;
        try {
          const call = provider && scratch ? { provider, key: sha256Hex(canonicalize({ qualification: f.name, kind, tool })), journal: join(scratch, 'journal.jsonl') } : undefined;
          wrote = await this.runTool(entry.folder, descriptor, paramsOf(held.schema.params, f.params), fixtureInputs(held.schema.inputs, f.inputs, scratch), call);
        } catch (e) {
          return refuse(`${entry.id}'s tool ${tool} fails ${kind}'s qualification at the fixture ${f.name}: ${message(e)}`);
        } finally {
          if (scratch) rmSync(scratch, { recursive: true, force: true });
        }
        ran[f.name] = Object.fromEntries(Object.entries(wrote).map(([n, b]) => [n, sha256Hex(b)]));
        written[f.name] = wrote;
        const differing = Object.entries(f.expect).find(([name, want]) => !(wrote[name] && Buffer.from(wrote[name]).equals(fixtureBytes(want))));
        if (!differing) continue;
        const [name, want] = differing;
        const got = wrote[name];
        if (typeof want !== 'string') {
          differs.push(`at the fixture ${f.name}: it wrote ${got ? `${got.length} bytes with sha256 ${sha256Hex(got)}` : 'nothing'} for ${name}, where the fixture expects ${fixtureBytes(want).length} bytes with sha256 ${sha256Hex(fixtureBytes(want))}`);
          continue;
        }
        const where = got && firstDifference(Buffer.from(got).toString('utf8'), want);
        differs.push(where ? `at the fixture ${f.name}: its ${name} differs from the fixture's at ${where}` : `at the fixture ${f.name}: it wrote ${got ? JSON.stringify(Buffer.from(got).toString('utf8')) : 'nothing'} for ${name}, where the fixture expects ${JSON.stringify(want)}`);
      }
      for (const f of fixtures) differs.push(...unlisted(f.name, f.rows, written[f.name]!));
      if (differs.length) refuse(`${entry.id}'s tool ${tool} fails ${kind}'s qualification ${differs.join('; and ')}, and it doesn't join ${kind}`);
      const qualified = fixtures.length && 'dir' in descriptor.run ? { qualified: { triple: this.options.triple, fixtures: ran } } : {};
      tools.push({ kind, tool, build, ...(host && { host }), descriptor, ...(provider ? { provider } : {}), ...(secret ? { secret } : {}), ...qualified });
    }
    return { kinds, tools };
  }
}

/** What a plug-in asks for: its prompt, its inputs by handle, a budget in USD and a deadline in ms. */
interface JobRequest { prompt: string; inputs: string[]; budget: { usd: number }; deadline: number; model?: string }
type Ended = Pick<JobRecord, 'job' | 'state' | 'stop' | 'refused' | 'cost_usd' | 'result'>;
/** What the plug-in gets: a reading with its own handle, as old as the oldest reading it cites. */
export interface Answer { handle: string; value: unknown; cites: string[]; as_of: number; stale_at: number | null }

const HANDLE = /^[a-z]+:.+$/;

/** The plug-in's request, held to deep.runner.run's shape; a call that isn't refuses naming what is wrong. */
function jobRequest(given: unknown): JobRequest {
  const r = (typeof given === 'object' && given !== null ? given : {}) as Record<string, unknown>;
  const refuse = (why: string): never => { throw Error(`deep.runner.run: ${why}`); };
  if (typeof r.prompt !== 'string' || !r.prompt) refuse('a job has a prompt');
  if (!Array.isArray(r.inputs) || !r.inputs.every((h) => typeof h === 'string' && HANDLE.test(h))) refuse('a job names its inputs as a list of handles, such as reading:<id>');
  const usd = (r.budget as { usd?: unknown } | undefined)?.usd;
  if (typeof usd !== 'number' || !(usd > 0)) refuse('a job has a budget in USD above 0, as { usd }');
  if (!Number.isSafeInteger(r.deadline) || (r.deadline as number) < 1) refuse('a job has a deadline in ms');
  if (r.model !== undefined && (typeof r.model !== 'string' || !r.model)) refuse('a job names the registered model it runs on by its name');
  return { prompt: r.prompt as string, inputs: [...new Set(r.inputs as string[])], budget: { usd: usd as number }, deadline: r.deadline as number, ...(r.model === undefined ? {} : { model: r.model as string }) };
}

/** What the agent reads: what DeepBuild asks of every job, each input's content by its handle, then the plug-in's prompt as given. */
function jobPrompt(piece: string, inputs: { handle: string; content: unknown }[], prompt: string): string {
  return [
    `DeepBuild runs this job for the plug-in ${piece}. Use only the inputs below; read no file and call no tool.`,
    'Answer with one JSON object and nothing else: {"value": <your answer>, "cites": [<the handles below your answer rests on>]}.',
    '',
    'Inputs, by handle:',
    ...(inputs.length ? inputs.map((i) => `${i.handle}: ${JSON.stringify(i.content)}`) : ['(none)']),
    '',
    'The plug-in asks:',
    prompt,
  ].join('\n');
}

/** What a finished job answered: its value and the handles it cites. A job that didn't finish rejects with its stop cause, never with text. */
export function answered(rec: Ended, budget: { usd: number }): { value: unknown; cites: string[] } {
  if (rec.state !== 'finished' || rec.stop) {
    throw Error(`deep.runner.run: the job ${rec.job} failed: ${rec.stop?.cause ?? rec.refused ?? rec.state}`);
  }
  if ((rec.cost_usd ?? 0) > budget.usd) throw Error(`deep.runner.run: the job ${rec.job} cost $${rec.cost_usd}, over its budget of $${budget.usd}, so its answer is dropped`);
  const text = (rec.result ?? '').trim();
  // An agent may wrap the object it was asked for in a code fence or a sentence: the outermost braces are its answer.
  const from = text.indexOf('{');
  const to = text.lastIndexOf('}');
  let given: unknown;
  try {
    given = JSON.parse(from >= 0 && to > from ? text.slice(from, to + 1) : text);
  } catch {
    given = undefined;
  }
  const g = given as { value?: unknown; cites?: unknown } | undefined;
  if (typeof g !== 'object' || g === null || !('value' in g)) throw Error(`deep.runner.run: the job ${rec.job} finished without the JSON object {value, cites} it was asked for`);
  const cites = Array.isArray(g.cites) ? g.cites.filter((c): c is string => typeof c === 'string') : [];
  return { value: g.value, cites: [...new Set(cites)] };
}
