// The transcript archive (#20), a first-party extension that ships on by default. Agents delete old transcripts
// (Claude Code after 30 days), so each pass copies every transcript that is new or has grown since its last copy into
// the evidence store, redacted as ingestion redacts, reads the copy back, and links it to its session with a
// transcript.archived event, so `session:` handles resolve through the record. It also copies completed CI runs from
// the forge before the forge's retention deletes them, raises a "rotate this key" ask for a key pasted into chat, and
// raises archive.quiet when an agent kept working for a day with nothing captured. It only writes: what it has
// already copied it reads back from the record, so a restart copies nothing twice.
import { createHash } from 'node:crypto';
import { lstat, readdir, stat } from 'node:fs/promises';
import { readdirSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { AdapterRegistry } from '@deepbuild/adapters';
import type { Asks } from '@deepbuild/asks';
import { scrubText, type EvidenceStore, type Writer } from '@deepbuild/evidence';
import type { Connection, Event, EventInput, RecordStore } from '@deepbuild/record';
import { ulid } from '@deepbuild/record/ids';
import { forgeFetch } from '@deepbuild/github';
import { copyTranscript, sourceStamp, type Part, type Prefix } from './copy.js';

export interface ArchiveOptions {
  record: RecordStore;
  evidence: EvidenceStore;
  asks: Asks;
  /** The sources: each adapter's facts name its transcript folder (`transcripts.home` and `transcripts.path`). */
  adapters: AdapterRegistry;
  /**
   * Agents read before they have an adapter (#111), each named as a facts file names its folder; `folderNames` is the
   * path segment, from the file's end, whose name stands for the folder its sessions worked in, when a line names none.
   */
  transcripts?: readonly { agent: string; transcripts: { home: readonly string[]; path: string }; folderNames?: number }[];
  /** What the facts' homes resolve in: HOME and the agents' own variables, such as CLAUDE_CONFIG_DIR. */
  env: Readonly<Record<string, string | undefined>>;
  connection: Connection;
  now: () => number;
  /** The values DeepBuild holds by handle now, scrubbed from every copy by value. */
  held?: () => readonly string[];
  /** The forge's REST API (https://api.github.com) and the repos (owner/name) whose CI runs are copied. */
  forge?: { api: string; repos: readonly string[] };
  /** The repo a session's folder is in, which its copy is recorded under, so what it says reaches that repo (#356). */
  projectOf?: (cwd: string, agent: string) => string | undefined;
}
export interface Archive {
  /** Copies every source new or changed since its last copy, and every completed CI run not yet copied. */
  pass(): Promise<void>;
  /**
   * Copies one session's transcript now, so what it read so far is in the record for a question asked about it (#1156):
   * from `transcript`, the path its agent named, when that is where the facts put it, otherwise found under its folders.
   */
  session(id: string, transcript?: string, ended?: boolean): Promise<void>;
  /** The sessions whose transcript its agent moved to its archived folder, by their letters: Codex Desktop's Archive fires no hook (#342). */
  archived(): Promise<Set<string>>;
}

const DAY = 86_400_000;
const COPIES_KEPT = 256;
const LICENSE = { name: 'session', allows: [] };
const ROTATE_SOURCE = 'secret.pasted';

const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
/** A session ID as handles hold it: letters and digits only. */
const letters = (id: string): string => id.replace(/[^0-9A-Za-z]/g, '');
type Obj = { [key: string]: unknown };
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** One transcript file: its agent, its session as the file names it, and where it is. */
interface Source { agent: string; session: string; path: string; folderNames?: number }
/** The last copied prefix and its ordered evidence; legacy whole copies are a one-part prefix. */
interface Copied extends Prefix { evidence: string; parts: string[]; stamp?: string }
const copiedFrom = (d: Obj, source: Obj): Copied => ({ size: Number(source.size), sha256: String(source.sha256), evidence: String(d.evidence),
  parts: Array.isArray(d.parts) ? d.parts.map(String) : [String(d.evidence)],
  ...(typeof source.stamp === 'string' ? { stamp: source.stamp } : {}),
  ...(typeof source.ended === 'boolean' ? { ended: source.ended } : {}),
  ...(typeof source.continuable === 'boolean' ? { continuable: source.continuable } : {}) });

// What each placeholder of a facts `path` matches inside one path segment. The session's own placeholder is the
// capture; the date and time placeholders are exact, so a session ID with dashes is never cut short.
const SESSION = new Set(['session', 'thread']);
const PLACEHOLDER: Readonly<Record<string, string>> = { YYYY: '\\d{4}', MM: '\\d{2}', DD: '\\d{2}', time: '\\d{4}-\\d{2}-\\d{2}T\\d{2}-\\d{2}-\\d{2}' };
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function segmentPattern(segment: string): RegExp {
  let source = '';
  let at = 0;
  for (const m of segment.matchAll(/\{([^}]*)\}/g)) {
    source += escape(segment.slice(at, m.index));
    source += SESSION.has(m[1]!) ? '([^/]+)' : (PLACEHOLDER[m[1]!] ?? '[^/]+');
    at = m.index + m[0].length;
  }
  return new RegExp(`^${source}${escape(segment.slice(at))}$`);
}

/** Where an agent's transcripts live: the first of its facts' homes that is set, `~` being HOME. */
function homeOf(home: unknown, env: ArchiveOptions['env']): string | undefined {
  for (const entry of Array.isArray(home) ? home : []) {
    if (typeof entry !== 'string') continue;
    if (entry.startsWith('~')) return env.HOME ? join(env.HOME, entry.slice(1)) : undefined;
    if (entry.startsWith('/')) return entry;
    if (env[entry]) return env[entry];
  }
  return undefined;
}

/** Each agent's transcript folders, as its facts name them: where they are and the path patterns under it. */
function places(options: ArchiveOptions, archived: boolean): { agent: string; home: string; path: string; folderNames?: number }[] {
  const named: { agent: string; transcripts: unknown; folderNames?: number }[] = [...options.adapters.names().map((agent) => {
    const facts = options.adapters.get(agent).facts;
    return { agent, transcripts: isObj(facts) ? facts.transcripts : undefined };
  }), ...(options.transcripts ?? [])];
  const out: { agent: string; home: string; path: string; folderNames?: number }[] = [];
  for (const { agent, transcripts, folderNames } of named) {
    if (!isObj(transcripts) || typeof transcripts.path !== 'string') continue;
    const home = homeOf(transcripts.home, options.env);
    if (!home) continue;
    for (const path of archived ? [transcripts.archived] : [transcripts.path, transcripts.archived]) {
      if (typeof path === 'string') out.push({ agent, home, path, ...(folderNames === undefined ? {} : { folderNames }) });
    }
  }
  return out;
}

/** Every transcript the adapters' facts name, walked one path segment at a time; with `archived`, only those in an agent's archived folder. */
async function sources(options: ArchiveOptions, archived = false): Promise<Source[]> {
  const found: Source[] = [];
  for (const { agent, home, path, folderNames } of places(options, archived)) {
    const segments = path.split('/').map(segmentPattern);
    const walk = async (dir: string, depth: number, session: string | undefined): Promise<void> => {
      const last = depth === segments.length - 1;
      const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        const m = segments[depth]!.exec(entry.name);
        if (!m || (last ? !entry.isFile() : !entry.isDirectory())) continue;
        const id = m[1] ?? session;
        if (last) { if (id) found.push({ agent, session: id, path: join(dir, entry.name), ...(folderNames === undefined ? {} : { folderNames }) }); }
        else await walk(join(dir, entry.name), depth + 1, id);
      }
    };
    await walk(home, 0, undefined);
  }
  return found;
}

/**
 * The transcript at a path its agent named for a session (a hook's `transcript_path`), when that path is one the walk
 * would find for that session: under an agent's folder, each segment fitting its facts' pattern, every folder on the
 * way a folder and the file a file, never a link. Undefined otherwise, and the walk finds it instead.
 */
async function sourceAt(options: ArchiveOptions, transcript: string, wanted: string): Promise<Source | undefined> {
  if (!isAbsolute(transcript)) return undefined;
  const target = resolve(transcript);
  for (const { agent, home, path, folderNames } of places(options, false)) {
    const rel = relative(resolve(home), target);
    if (!rel || rel.startsWith('..') || isAbsolute(rel)) continue;
    const names = rel.split(sep);
    const segments = path.split('/').map(segmentPattern);
    if (names.length !== segments.length) continue;
    let id: string | undefined;
    let fits = true;
    for (let i = 0; i < names.length && fits; i++) {
      const m = segments[i]!.exec(names[i]!);
      if (!m) fits = false;
      else id = m[1] ?? id;
    }
    if (!fits || id === undefined || letters(id) !== wanted) continue;
    let dir = resolve(home);
    let kinds = true;
    for (let i = 0; i < names.length && kinds; i++) {
      dir = join(dir, names[i]!);
      const info = await lstat(dir).catch(() => undefined);
      kinds = info !== undefined && (i === names.length - 1 ? info.isFile() : info.isDirectory());
    }
    if (kinds) return { agent, session: id, path: target, ...(folderNames === undefined ? {} : { folderNames }) };
  }
  return undefined;
}

/**
 * The folder a transcript's session worked in, as its agent recorded it: Claude Code's `cwd` on an entry, Codex's
 * on its `session_meta` (#356). Undefined when no line names one.
 */
export function cwdOf(text: string): string | undefined {
  for (const line of text.split('\n')) {
    let entry: unknown;
    try { entry = JSON.parse(line); } catch { continue; }
    if (!isObj(entry)) continue;
    const cwd = typeof entry.cwd === 'string' ? entry.cwd : entry.type === 'session_meta' && isObj(entry.payload) && typeof entry.payload.cwd === 'string' ? entry.payload.cwd : undefined;
    if (cwd) return cwd;
  }
  return undefined;
}
/**
 * The folder an agent's folder name stands for, each character but a letter or digit written `-` and no leading one
 * (Cursor's `projects/<folder>`, #111): found by walking down from the root through the folders that fit. Undefined
 * when none does, as when the folder is gone.
 */
function folderNamed(name: string, dir = '/'): string | undefined {
  let entries: string[];
  try { entries = readdirSync(dir); } catch { return undefined; }
  for (const entry of entries) {
    const coded = entry.replace(/[^0-9A-Za-z]/g, '-');
    if (name !== coded && !name.startsWith(`${coded}-`)) continue;
    const path = join(dir, entry);
    if (name === coded) return path;
    const under = folderNamed(name.slice(coded.length + 1), path);
    if (under) return under;
  }
  return undefined;
}
export async function openArchive(options: ArchiveOptions): Promise<Archive> {
  const { record, now } = options;
  const writer: Writer = options.evidence.connect({ role: 'deepbuild', via: 'capture' });
  // What the record says was copied: the last copies read lately, each agent's last capture, the CI runs and the alerts.
  const copied = new Map<string, Copied>();
  const captured = new Map<string, number>();
  const runs = new Set<string>();
  const alerted = new Set<string>();
  let cursor = 0;
  for (let after = 0; ;) {
    const page = await record.read({ after, limit: 1000, kinds: ['transcript.archived', 'ci.archived', 'archive.quiet'] });
    if (!page.length) break;
    for (const e of page) remember(e);
    after = page[page.length - 1]!.log_pos;
  }
  function remember(e: Event): void {
    const d = isObj(e.data) ? e.data : {};
    if (e.kind === 'transcript.archived' && typeof d.session === 'string' && isObj(d.source)) {
      keepCopied(d.session, copiedFrom(d, d.source));
      if (e.agent) captured.set(e.agent, Math.max(captured.get(e.agent) ?? 0, e.ts));
    } else if (e.kind === 'ci.archived') runs.add(`${String(d.repo)}#${String(d.run)}`);
    else if (e.kind === 'archive.quiet') alerted.add(`${String(d.agent)}@${String(d.last)}`);
  }
  function keepCopied(session: string, copy: Copied): void {
    copied.delete(session);
    copied.set(session, copy);
    if (copied.size > COPIES_KEPT) copied.delete(copied.keys().next().value!);
  }
  async function copiedOf(session: string): Promise<Copied | undefined> {
    const kept = copied.get(session);
    if (kept) { keepCopied(session, kept); return kept; }
    const [row] = (await record.raw("SELECT data FROM events WHERE kind = 'transcript.archived' AND json_extract(data, '$.session') = ? ORDER BY log_pos DESC LIMIT 1", [session])) as { data: string | Obj }[];
    const d = row ? (typeof row.data === 'string' ? JSON.parse(row.data) as unknown : row.data) : undefined;
    if (!isObj(d) || !isObj(d.source)) return undefined;
    const found = copiedFrom(d, d.source);
    keepCopied(session, found);
    return found;
  }
  // The keys each session was asked to rotate, by hash: never the same question twice.
  const asked = new Map<string, Set<string>>();
  // Each agent's newest hook, read from the record a page of new events at a time.
  const hooked = new Map<string, number>();

  const append = async (agent: string | undefined, kind: string, v: number, data: Obj, evidence: string[], session?: string, project?: string) => {
    const ts = now();
    const connection = { ...options.connection, ...(agent && { agent }), ...(session && { session }), ...(project && { project }) };
    const event = { v, id: ulid(ts), kind, ts, data: data as EventInput['data'], evidence };
    await record.append(connection, event);
    remember({ ...event, ...connection, log_pos: 0 } as unknown as Event);
  };
  /** Stores text as evidence and reads it back: its hash once the copy matches what was written, by size and hash. */
  const keep = async (kind: string, source: string, bytes: Uint8Array, complete: boolean): Promise<string> => {
    const sha = sha256(bytes);
    const put = await writer.put({ bytes, kind, source, redaction: complete ? 'complete' : 'incomplete', license: LICENSE });
    if (put.status !== 'stored') throw Error(`the evidence store refused the copy of ${source}: ${put.reason}`);
    let size = 0;
    const hash = createHash('sha256');
    for await (const chunk of options.evidence.chunks(put.evidence.sha256)) { size += chunk.length; hash.update(chunk); }
    if (put.evidence.sha256 !== sha || size !== bytes.length || hash.digest('hex') !== sha) throw Error(`the copy of ${source} didn't read back as written`);
    return sha;
  };

  // SessionEnd/on-demand and the hourly walk can overlap. Decide the prefix only after the earlier copy commits.
  const copying = new Map<string, Promise<void>>();
  function copy(source: Source, ended = false): Promise<void> {
    const key = `${source.agent}:${letters(source.session)}`;
    const run = (copying.get(key) ?? Promise.resolve()).catch(() => undefined).then(() => copyNow(source, ended));
    copying.set(key, run);
    void run.finally(() => { if (copying.get(key) === run) copying.delete(key); }).catch(() => undefined);
    return run;
  }
  async function copyNow(source: Source, ended: boolean): Promise<void> {
    const info = await stat(source.path, { bigint: true }).catch(() => undefined);
    if (!info) return;
    const size = Number(info.size);
    const mark = sourceStamp(info);
    const session = `session:${letters(source.session)}`;
    const before = await copiedOf(session);
    const previous = before?.stamp;
    if (previous === mark && before?.size === size) return;
    const added: string[] = [];
    const keys: (Part['keys'][number] & { evidence: string })[] = [];
    let cwd: string | undefined;
    const result = await copyTranscript(source.path, size, mark, before, previous === mark, ended || await endedInRecord(source.session), options.held?.() ?? [], letters(source.session), async (part) => {
      const evidence = await keep('transcript-copy', `archive:${source.agent}`, part.bytes, part.complete);
      added.push(evidence);
      cwd ??= part.cwd;
      keys.push(...part.keys.map((key) => ({ ...key, evidence })));
    });
    // Check the named file as well as the worker's open descriptor (a rename can replace only the former).
    const after = await stat(source.path, { bigint: true }).catch(() => undefined);
    if (!after || sourceStamp(after) !== mark) throw Error('the transcript changed or was replaced before its archive link');
    // The checkpoint follows the asks: a failed ask must be retried, including after a process restart. Ask keys
    // are deterministic, so a later link failure never makes a person answer the same key twice.
    for (const key of keys) await rotateAsk(source, key);
    // Record only a verified, complete generation. Parts written before a failure are not linked.
    if (result.sha256 !== before?.sha256 || result.size !== before?.size) {
      const parts = [...(result.grew ? before!.parts : []), ...added];
      // One part is the copy itself, stored and read back already: nothing is joined, so nothing more is put.
      let evidence = parts.length === 1 ? parts[0] : undefined;
      if (evidence === undefined) {
        const put = await writer.put({ parts, kind: 'transcript-copy', source: `archive:${source.agent}`, redaction: 'complete', license: LICENSE });
        if (put.status !== 'stored') throw Error(`the evidence store refused session ${session}: ${put.reason}`);
        evidence = put.evidence.sha256;
        const linked = await options.evidence.get(evidence);
        if (!linked || (linked.parts && (linked.parts.length !== parts.length || linked.parts.some((p, n) => p !== parts[n])))) throw Error(`the parts of ${session} didn't read back as written`);
      }
      const named = source.folderNames === undefined ? undefined : source.path.split('/').at(source.folderNames);
      cwd ??= named ? folderNamed(named) : undefined;
      const project = cwd ? options.projectOf?.(cwd, source.agent) : undefined;
      const after = await stat(source.path, { bigint: true }).catch(() => undefined);
      if (!after || sourceStamp(after) !== mark) throw Error('the transcript changed or was replaced before its archive link');
      await append(source.agent, 'transcript.archived', 4, { session, evidence, parts,
        source: { size: result.size, sha256: result.sha256, stamp: mark, ended: result.ended, continuable: result.continuable } }, parts, undefined, project);
    } else if (before) keepCopied(session, { ...before, stamp: mark });
  }

  async function endedInRecord(id: string): Promise<boolean> {
    const [last] = (await record.raw("SELECT kind FROM events WHERE session_id IN (?, ?) AND kind IN ('session.start', 'session.end', 'session.gone', 'session.archived') ORDER BY log_pos DESC LIMIT 1", [id, letters(id)])) as { kind: string }[];
    return last !== undefined && last.kind !== 'session.start';
  }

  async function rotateAsk(source: Source, { key, uuid, evidence }: Part['keys'][number] & { evidence: string }): Promise<void> {
    const session = letters(source.session);
    const done = asked.get(session) ?? asked.set(session, new Set()).get(session)!;
    if (done.has(key)) return;
    const ts = now();
    await options.asks.raise({ ...options.connection, session, agent: source.agent }, ROTATE_SOURCE, {
      kind: 'exception', may_answer: 'trusted_path',
      question: `A key was pasted into this session's chat${uuid ? ` (message ${uuid})` : ''}, so the agent and its provider have seen it. Rotate it?`,
      options: [{ id: 'rotated', label: 'I rotated it', decision: 'none' }, { id: 'later', label: 'Not now', decision: 'none' }],
      recommended: 'rotated', deadline: ts + 2 * DAY, fallback: 'you', default: 'later', provisional: false, owner: options.connection.actor,
      key, pinned_to: { kind: 'evidence', ref: evidence },
    });
    done.add(key);
  }

  /** An agent whose hooks kept landing for a day after its last capture: capture went quiet. */
  async function quiet(): Promise<void> {
    const head = Number(((await record.raw('SELECT coalesce(max(log_pos), 0) AS pos FROM events')) as { pos: number }[])[0]!.pos);
    const rows = (await record.raw("SELECT agent, max(ts) AS ts, max(log_pos) AS pos FROM events WHERE log_pos > ? AND writer = 'hook' AND agent IS NOT NULL GROUP BY agent", [cursor])) as { agent: string; ts: number; pos: number }[];
    let seenPos = head;
    for (const { agent, ts, pos } of rows) {
      hooked.set(agent, Math.max(hooked.get(agent) ?? 0, ts));
      seenPos = Math.max(seenPos, Number(pos));
    }
    cursor = Math.max(cursor, seenPos);
    for (const [agent, last] of captured) {
      if ((hooked.get(agent) ?? 0) - last < DAY || alerted.has(`${agent}@${last}`)) continue;
      await append(agent, 'archive.quiet', 1, { agent, last }, []);
    }
  }

  async function forgeRuns(forge: NonNullable<ArchiveOptions['forge']>): Promise<void> {
    const token = options.env.GH_TOKEN ?? options.env.GITHUB_TOKEN;
    const get = async (path: string): Promise<Response> => {
      // One deadline covers redirects and the final body's consumption.
      const res = await forgeFetch(forge.api, path, { token, signal: AbortSignal.timeout(10_000) });
      if (!res.ok) { await res.body?.cancel(); throw Error(`the forge answered ${res.status} for ${path}`); }
      return res;
    };
    for (const repo of forge.repos) {
      // Newest first: a page whose runs were all copied already ends the walk.
      for (let page = 1; ; page++) {
        const list = (await (await get(`/repos/${repo}/actions/runs?status=completed&per_page=100&page=${page}`)).json()) as { workflow_runs?: Obj[] };
        const listed = (list.workflow_runs ?? []).filter((r) => r.status === 'completed');
        const fresh = listed.filter((r) => !runs.has(`${repo}#${String(r.id)}`));
        for (const run of fresh) {
          const jobs = ((await (await get(`/repos/${repo}/actions/runs/${String(run.id)}/jobs?per_page=100`)).json()) as { jobs?: Obj[] }).jobs ?? [];
          const logs: { job: string; evidence: string }[] = [];
          for (const job of jobs) {
            const text = await (await get(`/repos/${repo}/actions/jobs/${String(job.id)}/logs`)).text();
            const redacted = Buffer.from(scrubText(text, { held: [...(options.held?.() ?? []), ...(token ? [token] : [])] }), 'utf8');
            logs.push({ job: String(job.id), evidence: await keep('ci.log', `forge:${repo}#${String(run.id)}`, redacted, true) });
          }
          await append(undefined, 'ci.archived', 1, { repo, run: String(run.id), result: String(run.conclusion ?? 'unknown'), logs }, logs.map((l) => l.evidence));
        }
        if (!listed.length || !fresh.length) break;
      }
    }
  }

  return {
    async pass() {
      const failed: unknown[] = [];
      for (const source of await sources(options)) await copy(source).catch((error: unknown) => failed.push(Error(`session:${letters(source.session)} (${source.agent}): ${error instanceof Error ? error.message : String(error)}`)));
      if (options.forge) await forgeRuns(options.forge).catch((error: unknown) => failed.push(error));
      await quiet();
      if (failed.length) throw new AggregateError(failed, `the archive pass left ${failed.length} cop${failed.length === 1 ? 'y' : 'ies'} undone: ${failed.map(String).join('; ')}`);
    },
    async session(id, transcript, ended) {
      const wanted = letters(id);
      const known = transcript === undefined ? undefined : await sourceAt(options, transcript, wanted);
      if (known) return copy(known, ended);
      for (const source of await sources(options)) if (letters(source.session) === wanted) await copy(source, ended);
    },
    async archived() {
      return new Set((await sources(options, true)).map((source) => letters(source.session)));
    },
  };
}
