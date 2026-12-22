// Job kinds and the tools that join them (#1922): what `deep.registerJob` and `deep.registerJobTool` hand the host,
// held to their shapes, a kind's params made canonical (every default written out, −0 stored as +0), and a tool's
// build, the digest of its files as installed. All of it is data: a tool's code is its own files, which the host runs
// as a process of their own, never the package's `deep`.
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join, normalize, posix, sep } from 'node:path';
import { registry, sha256Hex, type JsonValue, type Schema } from '@deepbuild/contracts';
import { packageDigest } from './digest.js';

type FixtureFile = string | { base64: string };
type Rows = Record<string, Record<string, Record<string, JsonValue>[]>>;
interface JobFixture { name: string; params: Record<string, JsonValue>; inputs: Record<string, FixtureFile | FixtureFile[]>; expect: Record<string, FixtureFile>; rows?: Rows }
export interface JobKind {
  /** Each input by name; one declared `many` (#154) takes zero or more files, in order, all of them in the key. */
  schema: { params: Schema; inputs: Record<string, { media?: string; many?: boolean; keep?: Keep; reencode?: boolean }>; tables?: string };
  outputs: Record<string, { media?: string; when?: string | string[] }>;
  key: string[];
  output_checks: string[];
  checks_when?: Record<string, string>;
  input_checks?: string[];
  refusals?: string[];
  honoured?: string[];
  /** `core` (#518) names the canvas core's call that qualifies a tool of a kind whose input arrives while it runs, as `encode`'s does. */
  qualification: { fixtures: JobFixture[]; core?: string };
  runner?: boolean;
  outside?: boolean;
  pick?: { pictures: string[]; beside?: Record<string, string>; when?: string; question: string };
  candidates?: string;
  images?: { dir: string; entry: string };
  expand?: boolean;
  data?: Record<string, string | KindData | ServedData>;
}
export interface KindData { path: string; sha256: string; value: JsonValue }
export interface ServedData { kind: string; name: string }
export type Keep = Record<string, Record<string, string[]>>;
/** A weight file an open model's tool runs, by its name on the host and its hash (#1924). */
export interface Weight { name: string; sha256: string }
/**
 * A tool runs as its own files (`run {dir, entry}`), or off the machine at a URL on the one host its manifest names
 * (`run {url}`, #1924); one that runs an open model there declares its weight files by hash and the capabilities its
 * call needs, which the host reports before each call. A tool of the build's own canvas core (`run {core: true}`,
 * #518), as today's encoders are, has no files here: the core runs it.
 */
export interface JobTool {
  tool: string; params: Schema; run: { dir: string; entry: string } | { url: string } | { core: true }; qualification: unknown; cost?: { usd: number };
  weights?: Weight[]; needs?: string[];
  outputs?: string[];
  may_write?: string[];
  terms?: Terms;
  license?: { name: string; allows: ('export' | 'report' | 'post')[] };
  timeout_s?: number;
  decodes?: boolean;
  honours?: string[];
}
export interface Terms { identifiers?: 'keep'; regions?: { excluded: string[]; clause: string }; use?: { only: string[]; clause: string } }
/**
 * What an install holds of the job API: the kinds it registered, and its tools, each with the build it qualified as,
 * none for a tool off the machine, whose files aren't here, and the host it runs on.
 */
export interface HeldJobs { kinds: Record<string, JobKind>; tools: { kind: string; tool: string; build: string | null; host?: string; descriptor: JobTool; provider?: string; secret?: string; qualified?: Qualified; model?: string; reads?: string[] }[] }
export interface Qualified { triple: string; fixtures: Record<string, Record<string, string>> }
/**
 * A paid call's run (#1923): the provider's host the tool may reach, its submission key, and the call journal it
 * appends to, `{key, provider}` before its request leaves and `{key, provider, task}` when the provider answers.
 */
export interface JobCall { provider: string; key: string; journal: string; via?: string; plant?: string }
/** A job's input files by name: one file each, or a list for an input declared `many` (#154). */
export type JobBytes = Record<string, Uint8Array | Uint8Array[]>;
export const fixtureBytes = (t: FixtureFile): Uint8Array => (typeof t === 'string' ? Buffer.from(t, 'utf8') : Buffer.from(t.base64, 'base64'));
/** A qualification fixture's inputs as bytes: each text in UTF-8 or each file from base64, a list as a list, and an empty list for a `many` input it leaves out. */
export function fixtureInputs(inputs: JobKind['schema']['inputs'], given: Record<string, FixtureFile | FixtureFile[]>): JobBytes {
  const bytes: JobBytes = Object.fromEntries(Object.entries(given).map(([n, t]) => [n, Array.isArray(t) ? t.map((x) => kept(inputs[n]?.keep, fixtureBytes(x))) : kept(inputs[n]?.keep, fixtureBytes(t))]));
  for (const [n, d] of Object.entries(inputs)) if (d.many && !bytes[n]) bytes[n] = [];
  return bytes;
}
export function kept(keep: Keep | undefined, file: Uint8Array): Uint8Array {
  if (!keep) return file;
  let doc: unknown;
  try { doc = JSON.parse(Buffer.from(file).toString('utf8')); } catch { doc = undefined; }
  if (!isPlain(doc)) throw Error(`the input is no JSON object, and its kind reads only the ${Object.keys(keep).join(', ')} its keep rule keeps`);
  const out: Record<string, unknown> = { ...doc };
  for (const [map, rule] of Object.entries(keep)) {
    const members = out[map];
    if (!isPlain(members)) continue;
    out[map] = Object.fromEntries(Object.entries(members).filter(([, m]) => isPlain(m) && Object.entries(rule).every(([field, values]) => values.includes(m[field] as string))));
  }
  return new TextEncoder().encode(JSON.stringify(out));
}
/** The inputs as a tool reads them on stdin: each file's bytes in base64, a list as a list. */
export function encodedInputs(inputs: JobBytes): Record<string, string | string[]> {
  const b64 = (b: Uint8Array): string => Buffer.from(b).toString('base64');
  return Object.fromEntries(Object.entries(inputs).map(([n, b]) => [n, Array.isArray(b) ? b.map(b64) : b64(b)]));
}
/** The URL a tool off the machine is called at, or undefined for one that runs as its own files. */
export const urlOf = (t: JobTool): string | undefined => ('url' in t.run ? t.run.url : undefined);
/** The planted hosts of #1922 AC6 and AC7, each a build that isn't the digest of the tool's files as installed. */
export type BuildPlant = 'job-build-entry-only' | 'job-build-hashes-paths' | 'job-build-hashes-mtimes';
/** A running tool's own counter (#1925): done of a total, such as frames written or steps of a span, or a provider's percent. */
export type JobCounter = { done: number; total: number } | { percent: number };

/**
 * The counter one line of a tool's stderr reports (#1925): `{"progress": {"done": n, "total": n}}`, whole numbers with
 * done at most the total, or `{"progress": {"percent": n}}` from 0 to 100. Any other line is the tool's own text.
 */
export function counterOf(line: string): JobCounter | undefined {
  let v: unknown;
  try { v = JSON.parse(line); } catch { return undefined; }
  const p = isPlain(v) ? v.progress : undefined;
  if (!isPlain(p)) return undefined;
  const whole = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
  if (whole(p.done) && whole(p.total) && p.total > 0 && p.done <= p.total) return { done: p.done, total: p.total };
  if (typeof p.percent === 'number' && p.percent >= 0 && p.percent <= 100) return { percent: p.percent };
  return undefined;
}

const TOOL = /^[a-z0-9][a-z0-9_-]*@\d+\.\d+\.\d+$/;
const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fixtureFile = (x: unknown): x is FixtureFile => typeof x === 'string' || (isPlain(x) && typeof x.base64 === 'string');
const fixtureFiles = (v: unknown): v is Record<string, FixtureFile | FixtureFile[]> => isPlain(v) && Object.values(v).every((x) => fixtureFile(x) || (Array.isArray(x) && x.every(fixtureFile)));
const KEY_PARTS = ['tool', 'params', 'inputs'];

/** The schema the contracts' validator reads: `default` taken out, and an enum of texts typed as text. */
function checkable(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(checkable);
  if (!isPlain(schema)) return schema;
  const { default: _default, ...rest } = schema;
  const out = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, k === 'enum' || k === 'const' ? v : checkable(v)]));
  if (Array.isArray(out.enum) && out.type === undefined && out.enum.every((e) => typeof e === 'string')) out.type = 'string';
  return out;
}
/** −0 as +0, and nothing but JSON: the params as their canonical form holds them. */
const plain = (v: unknown): JsonValue => JSON.parse(JSON.stringify(v, (_k, x: unknown) => (Object.is(x, -0) ? 0 : x))) as JsonValue;

/**
 * A kind's params made canonical: a JSON object its params schema holds, with each default it declares written out
 * where the params leave it out, so params that differ only by an omitted default or key order are one.
 */
export function paramsOf(schema: Schema, value: unknown): Record<string, JsonValue> {
  if (!isPlain(value)) throw Error('the params are a JSON object');
  const filled: Record<string, unknown> = { ...value };
  for (const [name, prop] of Object.entries(isPlain(schema.properties) ? schema.properties : {})) {
    if (!Object.hasOwn(filled, name) && isPlain(prop) && Object.hasOwn(prop, 'default')) filled[name] = prop.default;
  }
  const params = plain(filled) as Record<string, JsonValue>;
  const held = registry([{ name: 'params', schema: checkable(schema) as Schema }]).validate('params', params);
  if (!held.ok) throw Error(`the params don't hold to the kind's params schema: ${held.issues.map((i) => `${i.path || '/'} ${i.code}`).join(', ')}`);
  return params;
}

/** Whether a tool's own params schema holds `params`, a kind's canonical ones (#3035): a fixture runs on the tools that take its params. */
export function takes(schema: Schema, params: Record<string, JsonValue>): boolean {
  return registry([{ name: 'params', schema: checkable({ additionalProperties: true, ...schema }) as Schema }]).validate('params', params).ok;
}

export function kindData(kind: string, k: JobKind, folder: string): JobKind {
  if (!k.data) return k;
  const data: Record<string, KindData | ServedData> = {};
  for (const [name, path] of Object.entries(k.data)) {
    if (typeof path !== 'string') { data[name] = path as ServedData; continue; }
    try {
      const bytes = readFileSync(join(folder, path));
      data[name] = { path, sha256: sha256Hex(bytes), value: JSON.parse(bytes.toString('utf8')) as JsonValue };
    } catch (e) {
      throw Error(`the job kind ${kind}'s data ${name} is no JSON file at ${path} in its package: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { ...k, data };
}

/** A kind as `deep.registerJob` declares it, or an Error naming what isn't so. */
export function kindOf(kind: string, raw: unknown): JobKind {
  const k = (isPlain(raw) ? raw : {}) as Partial<JobKind>;
  const fixtures = isPlain(k.qualification) && Array.isArray(k.qualification.fixtures) ? k.qualification.fixtures : [];
  // A kind whose params hold everything it reads, such as typeset (#220), declares no inputs.
  if (!isPlain(k.schema) || !isPlain(k.schema.params) || !isPlain(k.schema.inputs)) throw Error(`the job kind ${kind} declares no params schema and inputs`);
  if (!Object.values(k.schema.inputs).every((i) => isPlain(i) && (i.many === undefined || typeof i.many === 'boolean') && (i.reencode === undefined || typeof i.reencode === 'boolean'))) throw Error(`the job kind ${kind}'s inputs are {name: {media, many, reencode}}, many and reencode true or false`);
  const keeps = (v: unknown): boolean => isPlain(v) && Object.values(v).every((rule) => isPlain(rule) && Object.values(rule).every((values) => Array.isArray(values) && values.every((x) => typeof x === 'string')));
  if (!Object.values(k.schema.inputs).every((i) => i.keep === undefined || keeps(i.keep))) throw Error(`the job kind ${kind}'s input keep is {map: {field: [values]}}: the members of each map it keeps`);
  if (!isPlain(k.outputs) || !Object.keys(k.outputs).length) throw Error(`the job kind ${kind} declares no outputs`);
  const flags = isPlain(k.schema.params.properties) ? (k.schema.params.properties as Record<string, Schema>) : {};
  for (const [name, o] of Object.entries(k.outputs)) {
    const when = isPlain(o) ? o.when : undefined;
    const flagged = (w: unknown): boolean => typeof w === 'string' && ['boolean', 'object', 'string'].includes(String(flags[w]?.type));
    if (when !== undefined && !(flagged(when) || (Array.isArray(when) && when.length > 0 && when.every(flagged)))) throw Error(`the job kind ${kind}'s output ${name} is written when a boolean of its params is true or an object or a string of them is given, or when any of a list of them holds, and ${JSON.stringify(when)} names none`);
  }
  const tables = k.schema.tables;
  if (tables !== undefined && (typeof tables !== 'string' || !['table', 'lineage', 'record'].every((o) => Object.hasOwn(k.outputs!, o)))) throw Error(`the job kind ${kind}'s schema.tables names its params' field of tables by hash, and the kind writes table, lineage and record`);
  if (!Array.isArray(k.key) || KEY_PARTS.some((p) => !k.key!.includes(p)) || k.key.some((p) => !KEY_PARTS.includes(p))) throw Error(`the job kind ${kind}'s key is hash(tool@version, params, input hashes): its key lists tool, params and inputs`);
  if (!Array.isArray(k.output_checks) || !k.output_checks.every((c) => typeof c === 'string' && c)) throw Error(`the job kind ${kind} lists its output checks by check kind`);
  const checksWhen = k.checks_when;
  if (checksWhen !== undefined && !(isPlain(checksWhen) && Object.entries(checksWhen).every(([c, w]) => k.output_checks!.includes(c) && typeof w === 'string' && ['boolean', 'object'].includes(String(flags[w]?.type))))) throw Error(`the job kind ${kind}'s checks_when is {check: param}: an output check of the kind that runs only when that boolean of its params is true or that object of them is given`);
  if (k.input_checks !== undefined && !(Array.isArray(k.input_checks) && k.input_checks.every((c) => typeof c === 'string' && c))) throw Error(`the job kind ${kind} lists its input checks by check kind`);
  if (k.refusals !== undefined && !(Array.isArray(k.refusals) && k.refusals.every((c) => typeof c === 'string' && c))) throw Error(`the job kind ${kind} lists the checks that refuse a job by check kind`);
  if (k.honoured !== undefined && !(Array.isArray(k.honoured) && k.honoured.every((f) => typeof f === 'string' && Object.hasOwn(flags, f)))) throw Error(`the job kind ${kind}'s honoured names fields of its params a tool must state it honours`);
  const core = isPlain(k.qualification) ? k.qualification.core : undefined;
  if (core !== undefined && (typeof core !== 'string' || !core)) throw Error(`the job kind ${kind}'s qualification.core names the canvas core's call that qualifies a tool`);
  if (k.runner !== undefined && typeof k.runner !== 'boolean') throw Error(`the job kind ${kind}'s runner is true for a kind whose tools run only through the private runner`);
  if (k.outside !== undefined && typeof k.outside !== 'boolean') throw Error(`the job kind ${kind}'s outside is true for a kind whose tools you install`);
  if (k.expand !== undefined && typeof k.expand !== 'boolean') throw Error(`the job kind ${kind}'s expand is true for a kind whose tool first plans the jobs its inputs come from`);
  const images = k.images as { dir?: unknown; entry?: unknown } | undefined;
  if (images !== undefined && !(isPlain(images) && [images.dir, images.entry].every((p) => typeof p === 'string' && !!p && !isAbsolute(p) && !normalize(p).startsWith('..')))) throw Error(`the job kind ${kind}'s images names the files that turn a registered image model's pictures into its outputs, as {dir, entry} inside its package`);
  if (!fixtures.length && core === undefined && !k.runner) throw Error(`the job kind ${kind} declares no qualification fixtures`);
  const served = (p: unknown): boolean => isPlain(p) && Object.keys(p).sort().join() === 'kind,name' && [p.kind, p.name].every((v) => typeof v === 'string' && !!v) && p.kind !== kind;
  if (k.data !== undefined && !(isPlain(k.data) && Object.values(k.data).every((p) => (typeof p === 'string' && !!p && !isAbsolute(p) && !normalize(p).startsWith('..')) || served(p)))) throw Error(`the job kind ${kind}'s data is {name: path | {kind, name}}: each JSON file its tools and output checks read, inside its package, or another job kind's data by its name, which the hub serves (#6092)`);
  const pick = k.pick;
  if (pick !== undefined && !(isPlain(pick) && Array.isArray(pick.pictures) && pick.pictures.length > 0 && pick.pictures.every((n) => typeof n === 'string' && Object.hasOwn(k.outputs!, n)) && (pick.beside === undefined || (isPlain(pick.beside) && Object.entries(pick.beside).every(([n, p]) => !Object.hasOwn(k.outputs!, n) && typeof p === 'string' && /^[A-Za-z_]\w*(\.[A-Za-z_]\w*)*$/.test(p)))) && typeof pick.question === 'string' && !!pick.question && (pick.when === undefined || ['boolean', 'object'].includes(String(flags[pick.when]?.type))))) throw Error(`the job kind ${kind}'s pick is {pictures, beside, question, when}: the outputs a person's pick shows, by name, the inputs it shows beside them, by the params' field holding each one's SHA-256, the question it asks, and the params' boolean or object it is asked for`);
  if (k.candidates !== undefined && !(typeof k.candidates === 'string' && flags[k.candidates]?.type === 'integer')) throw Error(`the job kind ${kind}'s candidates names the integer of its params that asks for that many candidates`);
  for (const f of fixtures as Partial<JobFixture>[]) {
    if (!isPlain(f) || typeof f.name !== 'string' || !fixtureFiles(f.inputs) || !(isPlain(f.expect) && Object.values(f.expect).every(fixtureFile))) throw Error(`the job kind ${kind}'s qualification fixture ${JSON.stringify((f as { name?: unknown })?.name)} names no inputs and expected outputs as text or {base64}`);
    if (f.rows !== undefined && !(isPlain(f.rows) && Object.values(f.rows).every((o) => isPlain(o) && Object.values(o).every((l) => Array.isArray(l) && l.every(isPlain))))) throw Error(`the job kind ${kind}'s qualification fixture ${f.name}'s rows are {output: {field: [entry]}}`);
    try {
      paramsOf(k.schema.params, f.params);
    } catch (e) {
      throw Error(`the job kind ${kind}'s qualification fixture ${f.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return plain({ ...k, qualification: { ...k.qualification, fixtures } }) as unknown as JobKind;
}

/**
 * A tool as `deep.registerJobTool` declares it, its files under the package's folder or its URL on `host`, the one
 * host its manifest names for it, or an Error naming what isn't so.
 */
export function toolOf(kind: string, raw: unknown, folder: string, host?: string): JobTool {
  const t = (isPlain(raw) ? raw : {}) as Partial<JobTool>;
  if (typeof t.tool !== 'string' || !TOOL.test(t.tool)) throw Error(`a tool of ${kind} is pinned by name@version, not ${JSON.stringify(t.tool)}`);
  const run = (isPlain(t.run) ? t.run : {}) as { dir?: unknown; entry?: unknown; url?: unknown; core?: unknown };
  if (run.core === true && run.url === undefined && host === undefined) {
    if (run.dir !== undefined || run.entry !== undefined || t.weights !== undefined || t.needs !== undefined) throw Error(`${t.tool} runs in the canvas core (run {core: true}), so it names no files, weights or needs`);
  } else if (run.url !== undefined || host !== undefined) {
    let url: URL | undefined;
    try { url = new URL(String(run.url)); } catch { /* not a URL */ }
    // Over https, or plain http on loopback only, as a model's call is made.
    const loopback = url && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
    if (!url || !(url.protocol === 'https:' || (url.protocol === 'http:' && loopback))) throw Error(`${t.tool} runs off the machine at run {url}, over https or plain http on loopback, not ${JSON.stringify(run.url)}`);
    if (url.host !== host) throw Error(`${t.tool}'s run {url} is on ${url.host}, and its manifest's job_tools names ${host ?? 'no host'} for it: a call goes only to the host the manifest names`);
    const weights = t.weights ?? [];
    if (!Array.isArray(weights) || !weights.every((w) => isPlain(w) && typeof w.name === 'string' && !!w.name && typeof w.sha256 === 'string' && /^[0-9a-f]{64}$/.test(w.sha256))) throw Error(`${t.tool}'s weights are [{name, sha256}], each file by its SHA-256`);
    if (!Array.isArray(t.needs ?? []) || !(t.needs ?? []).every((n) => typeof n === 'string' && !!n)) throw Error(`${t.tool}'s needs are the capabilities its call needs, by name`);
  } else {
    const { dir, entry } = run;
    const inside = (p: unknown): p is string => typeof p === 'string' && !!p && !isAbsolute(p) && !normalize(p).startsWith('..');
    if (!inside(dir) || !inside(entry)) throw Error(`${t.tool} names its files as run {dir, entry} inside its package`);
    if (!statSync(join(folder, dir, entry), { throwIfNoEntry: false })?.isFile()) throw Error(`${t.tool}'s entry ${dir}/${entry} isn't a file of its package`);
    if (t.weights !== undefined || t.needs !== undefined) throw Error(`${t.tool} declares weights or needs, which its host reports before each call, and runs on no host`);
  }
  if (!isPlain(t.params)) throw Error(`${t.tool} declares no params schema`);
  if (t.cost !== undefined && !(isPlain(t.cost) && typeof t.cost.usd === 'number' && t.cost.usd >= 0)) throw Error(`${t.tool}'s cost is {usd}, a price per run`);
  if (t.terms !== undefined && !termsHold(t.terms)) throw Error(`${t.tool}'s terms are {identifiers: "keep", regions: {excluded, clause}, use: {only, clause}}, each optional: identifiers its provider's terms forbid altering, the regions its output isn't licensed in and the uses it is limited to, each with its clause`);
  if (t.license !== undefined && !(isPlain(t.license) && typeof t.license.name === 'string' && !!t.license.name && Array.isArray(t.license.allows) && t.license.allows.every((a) => a === 'export' || a === 'report' || a === 'post'))) throw Error(`${t.tool}'s license is {name, allows}: the licence its provider gives what it makes, as an SPDX ID or LicenseRef, and what it allows of export, report and post`);
  if (t.decodes !== undefined && !(t.decodes === true && run.dir !== undefined)) throw Error(`${t.tool}'s decodes is true for a tool of its package's own files, which may ask the hub's decode worker for the frames of a file it wrote`);
  if (t.timeout_s !== undefined && !(typeof t.timeout_s === 'number' && t.timeout_s > 0 && t.timeout_s <= 3600)) throw Error(`${t.tool}'s timeout_s is how long one run may take, in seconds, up to an hour`);
  if (t.honours !== undefined && !(Array.isArray(t.honours) && t.honours.every((f) => typeof f === 'string' && !!f))) throw Error(`${t.tool}'s honours names the fields of ${kind}'s params it honours`);
  if (t.outputs !== undefined && !(Array.isArray(t.outputs) && t.outputs.length && t.outputs.every((o) => typeof o === 'string' && !!o))) throw Error(`${t.tool}'s outputs name the outputs of ${kind} it writes, at least one`);
  if (t.may_write !== undefined && !(Array.isArray(t.may_write) && t.may_write.length && t.may_write.every((o) => typeof o === 'string' && !!o && !(t.outputs as unknown[] | undefined)?.includes(o)))) throw Error(`${t.tool}'s may_write names the outputs of ${kind} it writes only when its input holds them, at least one, none of them in its outputs`);
  return plain(t) as unknown as JobTool;
}

function termsHold(terms: unknown): boolean {
  if (!isPlain(terms)) return false;
  const { identifiers, regions, use, ...rest } = terms;
  const listed = (v: unknown): boolean => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string' && !!x);
  const clause = (v: unknown): boolean => typeof v === 'string' && !!v;
  return !Object.keys(rest).length && (identifiers === undefined || identifiers === 'keep')
    && (regions === undefined || (isPlain(regions) && listed(regions.excluded) && clause(regions.clause)))
    && (use === undefined || (isPlain(use) && listed(use.only) && clause(use.clause)));
}

/** Every file under a folder, by its path in it, sorted. */
function files(dir: string, at = ''): string[] {
  return readdirSync(join(dir, at), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((d) => (d.isDirectory() ? files(dir, join(at, d.name)) : [join(at, d.name)]));
}
const COMPUTED_LOAD = /\b(?:import|require)\s*\(\s*(?!(?:'[^'\n]*'|"[^"\n]*"|`[^`$]*`)\s*[,)])/;
const MOST_GRANTS = 64;
const QUOTED = /(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g;
export function readsOf(dir: string, entry: string): string[] | undefined {
  const all = files(dir).map((f) => f.split(sep).join('/'));
  const counted = new Set<string>();
  const queue = [posix.normalize(entry.split(sep).join('/'))];
  if (!all.includes(queue[0]!)) return undefined;
  for (let at = queue.pop(); at !== undefined; at = queue.pop()) {
    if (counted.has(at)) continue;
    counted.add(at);
    for (let up = posix.dirname(at); ; up = posix.dirname(up)) {
      const scope = posix.join(up, 'package.json');
      if (all.includes(scope)) queue.push(scope);
      if (up === '.') break;
    }
    if (!/\.[cm]?[jt]s$/.test(at)) continue;
    const text = readFileSync(join(dir, at), 'utf8');
    if (COMPUTED_LOAD.test(text)) return undefined;
    for (const [, , path] of text.matchAll(QUOTED)) {
      if (/^[./]*$/.test(path ?? '')) continue;
      const named = posix.join(posix.dirname(at), path!.replace(/^\/+/, ''));
      if (!named.startsWith('..')) queue.push(...all.filter((f) => f === named || f.startsWith(`${named}/`) || f.startsWith(`${named}.`)));
    }
  }
  return counted.size === all.length || counted.size > MOST_GRANTS ? undefined : [...counted].sort();
}
/**
 * A tool's build: the digest of its files as installed, by path, mode and bytes, so the same files anywhere, at any
 * modified times, are one build: its whole folder, or the files its run `reads` (#6189; `readsOf` is the run's read
 * grant). The planted hosts hash its entry alone, or add where the files are, or when they were modified.
 */
export function buildOf(dir: string, entry: string, plant?: string, data: ReadonlySet<string> = new Set(), reads?: readonly string[]): string {
  const d1 = (text: string): string => `d1:${sha256Hex(new TextEncoder().encode(text))}`;
  if (plant === 'job-build-entry-only') return `d1:${sha256Hex(readFileSync(join(dir, entry)))}`;
  if (plant === 'job-build-hashes-paths') return d1(`${packageDigest(dir)}\n${realpathSync(dir)}`);
  if (plant === 'job-build-hashes-mtimes') return d1(`${packageDigest(dir)}\n${files(dir).map((f) => statSync(join(dir, f)).mtimeMs).join('\n')}`);
  return packageDigest(dir, reads ? new Set([...data, ...files(dir).map((f) => f.split(sep).join('/')).filter((f) => !reads.includes(f))]) : data);
}
