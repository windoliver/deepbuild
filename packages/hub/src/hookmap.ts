// One line read off the socket, parsed: a hello or a method call is handed back as it is; a hook request is
// held to hook.request@3, mapped through its agent's adapter to its event, and kept to that kind's catalogue
// fields, its text scrubbed of every value the hub holds. Runs in the parser workers, off the event loop.
import { closeSync, openSync, readSync, fstatSync } from 'node:fs';
import { ADAPTERS, FOREIGN, readFacts, type HookRequestLine, type JsonObject } from '@deepbuild/adapters';
import type { HeldWindows } from '@deepbuild/asks';
import { planWindowSignature, spentWindows } from '@deepbuild/asks/windows';
import type { Runner } from '@deepbuild/runner';
import { helperBuilt, scrubText, UNSCRUBBED } from '@deepbuild/evidence';
import { adapterName, adapterOf, coveredBy, registry } from './adapter-facts.js';
import { prCommands } from './pr-commands.js';
export { adapterOf, registry } from './adapter-facts.js';
import { isObject as isObj, canonicalize, clockTime, getSchema, sha256Hex, validate, type JsonValue } from '@deepbuild/contracts/runtime';
import { isPrCreate, prUrlIn } from './pr-links.js';
import { countMcp } from './mcp-servers.js';
import { derivedId, refusal, signature, type Draft, type HookMeta, type Hunk, type ModeRead, type Parsed, type Plant, DRIFT_WORDS } from './wire.js';

const TOOL_KINDS = ['shell', 'read', 'edit', 'write', 'search', 'fetch', 'mcp', 'unknown'];
const FROM = ['person', 'scheduled', 'subagent', 'session', 'channel', 'continuation', 'unknown'];
const START_SOURCES = ['startup', 'resume', 'clear', 'compact'];
const ASKS = ['tool', 'plan', 'question', 'mode'];
const ATTENTION = ['working', 'waiting', 'finished'];
/**
 * The hub's moment for a Codex slash command that fires UserPromptSubmit (#1022): the command isn't a prompt you typed,
 * so a reader keyed on the prompt's moment (a turn's start, its ask, the continue's count) passes it by.
 */
export const SLASH_COMMAND = 'SlashCommand';
/** The agent's own name for an adapter: the first agent not foreign that maps through it. */
const ownAgent = (adapter: string): string => Object.keys(ADAPTERS).find((key) => ADAPTERS[key] === adapter && !FOREIGN.has(key)) ?? adapter;
const SEQ_WHY = 'seq is when the hook started, in ns since the Unix epoch, as a canonical decimal string from 0 to 9223372036854775807: digits only, no sign, no leading zero, never a JSON number.';
const MAX_MS = 9_007_199_254_740_991n;

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
/** The hub's moment for an agent's own event name: its facts' mapping entry's `moment` where the names differ, else the name. */
const mappingOf = (name: string): Record<string, unknown> => {
  const mapping = (registry().get(name).facts as Record<string, unknown>).mapping;
  return isObj(mapping) ? mapping : {};
};
const momentOf = (name: string, event: string): string => {
  const entry = Object.hasOwn(mappingOf(name), event) ? mappingOf(name)[event] : undefined;
  return isObj(entry) && typeof entry.moment === 'string' ? entry.moment : event;
};
const ownEvent = (name: string, moment: string): string =>
  Object.entries(mappingOf(name)).find(([, entry]) => isObj(entry) && entry.moment === moment)?.[0] ?? moment;

/** Whether a kind's event must name the session it is about. */
const aboutSession = new Map<string, boolean>();
let warming = false;
const needsSubject = (kind: string): boolean => {
  let needs = aboutSession.get(kind);
  if (needs === undefined) aboutSession.set(kind, (needs = ((getSchema(`${kind}@1`) as { required?: string[] }).required ?? []).includes('subject')));
  return needs;
};

/**
 * A structuredPatch hunk in line numbers (#352): one hunk per run of removed and added lines, its context lines left
 * out and its lines equal at both ends taken off, so an insert above a line counts as the insert alone; a run that only
 * removes marks where it was. Each starts where it stands once the runs above it are applied. The lines' text is
 * compared here and dropped.
 */
function hunkOf(h: JsonObject): Hunk[] {
  const nums = [h.oldStart, h.oldLines, h.newStart, h.newLines];
  if (!nums.every((n) => Number.isInteger(n) && Number(n) >= 0) || !Array.isArray(h.lines)) return [];
  const runs: Hunk[] = [];
  let line = h.newStart as number;
  let gone: string[] = [];
  let came: string[] = [];
  const flush = () => {
    let head = 0;
    while (head < gone.length && head < came.length && gone[head] === came[head]) head++;
    let tail = 0;
    while (tail < gone.length - head && tail < came.length - head && gone[gone.length - 1 - tail] === came[came.length - 1 - tail]) tail++;
    const first = line - came.length + head;
    const removed = gone.length - head - tail;
    const added = came.length - head - tail;
    if (removed || added) runs.push({ oldStart: first, oldLines: removed, newLines: added, changed: added ? Array.from({ length: added }, (_, i) => first + i) : [first] });
    gone = [];
    came = [];
  };
  for (const raw of h.lines) {
    const text = str(raw);
    if (text.startsWith('-')) { if (came.length) flush(); gone.push(text.slice(1)); }
    else if (text.startsWith('+')) { came.push(text.slice(1)); line++; }
    // "\ No newline at end of file" is about the line before it, not a line of its own.
    else if (!text.startsWith('\\')) { flush(); line++; }
  }
  flush();
  return runs;
}

/**
 * What each tool the agents' facts list counts as where it isn't change (#304), for rules.json: a read or a search
 * counts as read. Any other tool, one they don't list included, counts as change.
 */
export function toolClasses(): Record<string, 'read'> {
  const classes: Record<string, 'read'> = {};
  for (const name of registry().names()) {
    const kinds = (registry().get(name).facts as JsonObject).toolKinds;
    const tools = isObj(kinds) && isObj(kinds.tools) ? kinds.tools : {};
    for (const [tool, kind] of Object.entries(tools)) if (kind === 'read' || kind === 'search') classes[tool] = 'read';
  }
  return classes;
}

/** The loop facts (adapters/loops.facts.json): the tools that schedule, cancel and run in the background, per agent. */
let loopFacts: JsonObject | undefined;
const loopsOf = (name: string): JsonObject => {
  loopFacts ??= readFacts<JsonObject>('loops.facts.json');
  const agents = loopFacts.agents as JsonObject;
  return isObj(agents[name]) ? agents[name] : {};
};
const at = (value: unknown, path: string): unknown => path.split('.').reduce<unknown>((inner, key) => (isObj(inner) ? inner[key] : undefined), value);

/**
 * The version of the agent a session runs, as the newest entry of its transcript names it, or undefined while it
 * holds none. Read again whenever the file grows, so a resume onto another version is read from its new entries.
 */
const versions = new Map<string, { size: number; version?: string; head?: true }>();
/** How many of the newest transcripts' versions are kept (#1866): an older one's file is read again. */
const VERSIONS_KEPT = 256;
function keepVersion(transcript: string, read: { size: number; version?: string; head?: true }): string | undefined {
  versions.delete(transcript);
  versions.set(transcript, read);
  if (versions.size > VERSIONS_KEPT) versions.delete(versions.keys().next().value!);
  return read.version;
}
export function versionOf(transcript: string): string | undefined {
  const known = versions.get(transcript);
  if (known?.head || !transcript) return known?.version;
  let fd: number | undefined;
  try {
    fd = openSync(transcript, 'r');
    const { size } = fstatSync(fd);
    if (known?.size === size) return known.version;
    const after = known && known.size < size ? known.size : 0;
    const from = Math.max(size - 65_536, after);
    const tail = Buffer.alloc(size - from);
    readSync(fd, tail, 0, tail.length, from);
    const lines = tail.toString('utf8').split('\n');
    // The first line may be cut by the window; only whole entries are read.
    for (let i = lines.length - 1; i >= (from > after ? 1 : 0); i--) {
      if (!lines[i]!.includes('"version"')) continue;
      let entry: unknown;
      try { entry = JSON.parse(lines[i]!); } catch { continue; }
      const version = isObj(entry) ? entry.version : undefined;
      if (typeof version !== 'string' || !version) continue;
      return keepVersion(transcript, { size, version });
    }
    if (known?.version) return keepVersion(transcript, { size, version: known.version });
    // Codex's rollout names it once, in the session_meta that opens the file, whose line may outrun the window.
    const head = Buffer.alloc(Math.min(size, 65_536));
    readSync(fd, head, 0, head.length, 0);
    const named = /"cli_version"\s*:\s*"([^"]+)"/.exec(head.toString('utf8'))?.[1];
    return keepVersion(transcript, named ? { size, version: named, head: true } : { size });
  } catch {
    // No transcript yet: the version is read at the session's next hook.
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
  return known?.version;
}
function loadEventOf(facts: JsonObject, version: string): { hook: string; file: string; reason?: string } | undefined {
  const entries = isObj(facts.ruleLoad) && Array.isArray(facts.ruleLoad.entries) ? facts.ruleLoad.entries.filter(isObj) : [];
  const entry = entries.find((e) => Array.isArray(e.versions) && e.versions.includes(version)) ?? entries.at(-1);
  const ev = entry?.loadEvent;
  return isObj(ev) && typeof ev.hook === 'string' && typeof ev.file === 'string' ? { hook: ev.hook, file: ev.file, ...(typeof ev.reason === 'string' ? { reason: ev.reason } : {}) } : undefined;
}
/** The newest agent version an adapter's facts cover: a live hook is read as that version. */
function newest(name: string): string {
  const versions = ((registry().get(name).facts as JsonObject).events as JsonObject).versions as JsonObject;
  return Object.keys(versions).at(-1)!;
}
const sameAsNewest = new Map<string, boolean>();
function readsAsNewest(name: string, version: string, hook: unknown): boolean {
  const entry = (at: string) => { const schemas = (((registry().get(name).facts as JsonObject).events as JsonObject).versions as JsonObject)[at] as JsonObject; return !isObj(schemas) ? undefined : typeof hook === 'string' && Object.hasOwn(schemas, hook) ? JSON.stringify(schemas[hook]) : ''; };
  const key = `${name}\0${version}\0${typeof hook === 'string' ? hook : ''}`;
  if (!sameAsNewest.has(key)) sameAsNewest.set(key, entry(version) === entry(newest(name)));
  return sameAsNewest.get(key)!;
}
/**
 * What a provider's facts say of the mode a turn started in (#3429), for a session paseo's plugin gates: one in which
 * the agent approves its own calls, so paseo raises no request and no call reaches a guard; one that asks; or one the
 * entry doesn't list, a snapshot that named none included, which is not known and never read as one that asks.
 */
function modeRead(provider: string, entry: JsonObject, mode: string, shown: string): ModeRead {
  const modes = isObj(entry.modes) ? entry.modes : {};
  const lists = (key: string): boolean => { const listed = modes[key]; return mode !== '' && Array.isArray(listed) && listed.includes(mode); };
  if (lists('approvesOwnCalls')) return { code: 'mode_unchecked', reading: `This session runs ${provider} through paseo in its mode ${shown}, where the agent approves its own calls: no call is checked before it runs, and no guard entry is matched. Its turn's end is still checked.` };
  if (lists('asks')) return { code: 'mode_asks', reading: `This session runs ${provider} through paseo in its mode ${shown}, which asks before each call: its calls are checked before they run.` };
  return { code: 'mode_unknown', reading: `This session runs ${provider} through paseo in ${mode ? `the mode ${shown}` : 'a mode its snapshot does not name'}: mode not known. Its facts don't list it, so it isn't read as one that asks, and a call may run with no check before it. Its turn's end is still checked.` };
}
/** A model call as the agent's own transcript records it (#2019): a retry, with its attempt, most and cause, or the reply that ends the retries. */
interface ModelCall { outcome: 'retry' | 'reply'; attempt?: number; max?: number; cause?: string; at: number; record: string }
/**
 * A transcript entry the agent's facts (`retries`) mark as its retry of a model call, or as the model's reply that
 * ends retries; read by the facts alone, never the agent's name or text. Undefined for any other entry.
 */
export function modelCallOf(agent: string | undefined, entry: Record<string, unknown>): ModelCall | undefined {
  const r = (adapterOf(agent)?.facts as JsonObject | undefined)?.retries as JsonObject | undefined;
  if (!r) return undefined;
  const at = (path: unknown): unknown => String(path).split('.').reduce<unknown>((inner, key) => (inner && typeof inner === 'object' && Object.hasOwn(inner, key) ? (inner as JsonObject)[key] : undefined), entry);
  const holds = (match: unknown): boolean => Object.entries((match ?? {}) as JsonObject).every(([path, value]) => at(path) === value);
  const when = Date.parse(String(at(r.at)));
  const record = at(r.id);
  if (!Number.isFinite(when) || typeof record !== 'string' || !record) return undefined;
  if (holds(r.match)) {
    const cause = r.cause as { fields: string[]; values: Record<string, string>; otherwise: string };
    const named = cause.fields.map((f) => at(f)).find((v) => (typeof v === 'string' || typeof v === 'number') && Object.hasOwn(cause.values, String(v)));
    const n = (path: unknown): number | undefined => (Number.isSafeInteger(at(path)) && (at(path) as number) >= 1 ? (at(path) as number) : undefined);
    const attempt = n(r.attempt);
    const max = n(r.max);
    return { outcome: 'retry', ...(attempt ? { attempt } : {}), ...(max ? { max } : {}), cause: named === undefined ? cause.otherwise : cause.values[String(named)]!, at: when, record };
  }
  return holds(r.reply) ? { outcome: 'reply', at: when, record } : undefined;
}

/** Loads the adapters' facts ahead of the first request. */
export function warm(): void {
  for (const name of new Set(Object.values(ADAPTERS))) if (registry().names().includes(name)) newest(name);
  // One request mapped ahead of the first, so the first hook's acknowledgement doesn't wait on compiling its checks.
  const payload = { session_id: 'warm', cwd: '/', hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'true' }, tool_use_id: 'warm' };
  warming = true;
  try {
    mapRequest({ v: 1, agent: 'claude-code', event: 'PreToolUse', seq: '0', id: '00000000000000000000000000', pid: 1, ppid: 1, matched: [], payload }, []);
  } finally {
    warming = false;
  }
}

/** Parses one line. `first` is a connection's first line, the only place a hook request is read. */
export function parseLine(bytes: Uint8Array, first: boolean, held: readonly string[], plant?: Plant): Parsed {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('utf8'));
  } catch {
    return { kind: 'refused', id: null, error: refusal('not_json', '', 'Send one JSON object on one line.', Buffer.from(bytes.subarray(0, 200)).toString('utf8')) };
  }
  if (!isObj(value)) return { kind: 'refused', id: null, error: refusal('type', '', 'Send one JSON object on one line.', value) };
  if (!first || 'hello' in value || 'method' in value) return { kind: 'control', value };
  return mapRequest(value, held, plant);
}

function mapRequest(value: JsonObject, held: readonly string[], plant?: Plant): Parsed {
  const id = typeof value.id === 'string' ? value.id : null;
  const checked = validate('hook.request@3', value);
  // A field the hub doesn't know is refused, never ignored: an ignored deny or answer would read as a success.
  const issues = checked.ok ? [] : checked.issues.filter((issue) => !(plant === 'ignores-unknown-field' && issue.code === 'unlisted_field'));
  if (issues.length) {
    const issue = issues[0]!;
    return { kind: 'refused', id, error: { ...issue, remediation: issue.path === '/seq' ? SEQ_WHY : issue.remediation } };
  }
  const request = value as unknown as HookRequestLine;
  // A table's own entries only: a name every object has, such as constructor, is no agent and no event (#2043).
  const name = adapterName(request.agent);
  if (!name) return { kind: 'refused', id, error: refusal('enum', '/agent', `No adapter maps ${request.agent}; send one of ${Object.keys(ADAPTERS).join(', ')}.`, request.agent) };
  if (!isObj(request.payload)) return { kind: 'refused', id, error: refusal('type', '/payload', "Send the agent's hook JSON object as the payload.", request.payload) };
  const payload = request.payload;
  const event = momentOf(name, request.event);
  // Who is calling: a payload that carries another tool's own fields is that tool's, whatever command or variable
  // named it; a name its fields contradict is recorded as a reading (#993), and a tool that isn't Claude Code is kept.
  const caller = [...FOREIGN].some((a) => ADAPTERS[a] === name) ? payloadCaller(payload) : undefined;
  const said = caller?.agent;
  const named = request.agent === name ? ownAgent(name) : request.agent;
  const agent = said && said !== ownAgent(name) ? said : request.agent;
  const scrub = (text: string) => (warming ? text : helperBuilt() ? scrubText(text, { held }) : text && UNSCRUBBED);
  const meta: HookMeta = {
    id: request.id, seq: request.seq, agent, event, session: str(payload.session_id), cwd: str(payload.cwd),
    transcript: str(payload.transcript_path), pid: request.pid, ppid: request.ppid, matched: request.matched,
  };
  if (said && said !== named) meta.caller = `deep-hook named this hook's caller ${named}, but its payload's own fields say ${said} (${caller?.field === 'cursor_version' ? 'cursor_version' : `transcript_path ${str(payload.transcript_path)}`}); it is recorded under ${agent}.`;
  if (str(payload.tool_use_id)) meta.toolUse = str(payload.tool_use_id);
  if (request.late === true) meta.late = { matched: request.matched };
  if (request.notes) meta.notes = request.notes;
  if (request.stage) meta.stage = request.stage;
  if (request.heavy) meta.heavy = request.heavy;
  if (request.head) meta.head = request.head;
  if (request.reach) meta.reach = request.reach;
  if (request.event === 'SessionStart' && typeof request.inbox === 'string' && request.inbox) meta.inbox = request.inbox;
  const fields: NonNullable<HookMeta['fields']> = {};
  for (const key of ['prompt_id', 'prompt', 'error', 'agent_id', 'source', 'last_assistant_message', 'turn_id', 'file_path', 'model'] as const) if (str(payload[key])) fields[key] = str(payload[key]);
  // The agent's own title for the session (#2018), on one line, scrubbed as a prompt's text is.
  const titled = scrub(str(payload.session_title)).split(/\r?\n/)[0]!.trim();
  if (titled) fields.session_title = titled.slice(0, 512);
  if (Object.keys(fields).length) meta.fields = fields;
  const ownFacts = registry().get(name).facts as JsonObject;
  const parentField = Object.values(mappingOf(name)).map((e) => (isObj(e) && isObj(e.data) ? e.data.parent : undefined)).find((f): f is string => typeof f === 'string');
  if (parentField && str(payload[parentField])) meta.parent = str(payload[parentField]);
  if (isObj(ownFacts.providers)) {
    const provider = str(payload.provider);
    meta.paseo = { provider, agent: str(payload.paseo_agent), bind: str(payload.bind) };
    for (const [key, field] of [['request', 'request_id'], ['kind', 'permission_kind'], ['behavior', 'behavior'], ['from', 'from']] as const) if (str(payload[field])) meta.paseo[key] = str(payload[field]);
    // A provider the facts have no entry for is watch-only, and says which facts it lacks (#55).
    const entry = ownFacts.providers[provider];
    if (!isObj(entry)) {
      meta.watchOnly = true;
      meta.paseo.lacks = `This session runs ${provider || 'an unnamed provider'} through paseo, which DeepBuild's paseo facts have no entry for, so it is watch-only: nothing is held, answered or sent for it, while its fail_closed guard entries still deny. The facts it lacks: bridge (its pinned bridge version), permissions (its permission quirks), modelCheck (the check of the exact model before the first prompt) and timeouts.`;
    } else if (request.event === 'agent.turn.before' && entry.hooks === 'plugin') {
      // The turn of a session the plugin gates starts in the mode paseo's snapshot named (#3429).
      meta.paseo.mode = modeRead(provider, entry, str(payload.mode), scrub(str(payload.mode)).slice(0, 200));
    }
  }
  const tool = str(payload.tool_name);
  // deep setup names the server deepbuild in Claude Code's settings and deep in Codex's and pi's (#1632).
  const own = /^mcp__(?:deep|deepbuild)__(.+)$/.exec(tool)?.[1];
  if (event === 'PreToolUse' && own) meta.stamp = { tool: own, digest: sha256Hex(canonicalize((payload.tool_input ?? null) as JsonValue)) };
  if (plant === 'writer-from-payload' && typeof payload.writer === 'string') meta.payloadWriter = payload.writer;
  if (plant === 'actor-from-payload' && typeof payload.actor === 'string') meta.payloadActor = payload.actor;
  if (plant === 'matches-text' && tool === 'Bash' && isObj(payload.tool_input)) meta.command = str(payload.tool_input.command);
  if (event === 'PostToolUse' && isObj(payload.tool_response) && Array.isArray(payload.tool_response.structuredPatch)) {
    const hunks = payload.tool_response.structuredPatch.flatMap((h) => (isObj(h) ? hunkOf(h) : []));
    if (hunks.length) meta.hunks = hunks;
  }
  if ((event === 'PreToolUse' || event === 'PermissionRequest' || event === 'PostToolUse') && tool) {
    meta.call = { mode: str(payload.permission_mode), tool, input: isObj(payload.tool_input) ? payload.tool_input : {}, suggestions: Array.isArray(payload.permission_suggestions) ? payload.permission_suggestions : [] };
  }
  // A session on a version its agent's facts don't cover has its holds and every block but the floor watch-only. Only a reply that holds
  // or blocks takes it as the session's version here; for every other hook the parser reads the transcript's version for the drift check.
  const replies = event === 'Stop' || event === 'PermissionRequest' || (event === 'PreToolUse' && request.matched.length > 0);
  // An agent whose transcript names no version says it in the payload.
  const version = str(payload.agent_version) || (replies ? versionOf(meta.transcript) : undefined);
  if (version) meta.version = version;
  if (version && !coveredBy(agent, version)) meta.watchOnly = true;

  const facts = registry().get(name).facts as JsonObject;
  const rule = (facts.mapping as JsonObject)[request.event];
  const load = loadEventOf(facts, newest(name));
  let kind = isObj(rule) && typeof rule.kind === 'string' ? rule.kind : load?.hook === request.event ? 'session.loaded' : undefined;
  if (!kind) return { kind: 'hook', drafts: [], meta };
  const read = registry().mapHook({ ...request, agent: name }, newest(name));
  const heard = meta.version ?? versionOf(meta.transcript);
  const misnamed = (r: { code: string }) => r.code !== 'unknown_event' || payload.hook_event_name !== request.event;
  if (heard && coveredBy(agent, heard)) meta.drift = { version: heard, lacks: Object.fromEntries((heard === newest(name) || readsAsNewest(name, heard, payload.hook_event_name) ? read : registry().mapHook({ ...request, agent: name }, heard)).readings.filter((r) => Object.hasOwn(DRIFT_WORDS, r.code) && misnamed(r)).map((r) => [r.field, r.code])) };
  // A hook whose payload field says what it is (#3430) takes the kind of the entry its value lists. A value the facts
  // don't list maps to no event, and the hook is recorded unverified with a reading that names the value.
  if (isObj(rule) && isObj(rule.by)) {
    const field = str(rule.by.field);
    if (read.readings.some((r) => r.code === 'unlisted_value')) {
      meta.unlisted = `${request.event}: ${field} ${scrub(JSON.stringify(at(payload, field) ?? null)).slice(0, 200)} is a value its facts don't list, so this hook is recorded unverified and read as no event`;
      // No stop either: the hub's stop moment (a hold, a stop reply, a send-back) is for a turn its facts read as one.
      meta.event = request.event;
      return { kind: 'hook', drafts: [], meta };
    }
    // The hook's own event: a turn no prompt started may open with its user.ask first (turnWithoutPrompt).
    kind = read.events.find((e) => !e.rule.startsWith('/turnWithoutPrompt/'))?.kind;
    if (!kind) return { kind: 'hook', drafts: [], meta };
  }
  const mapped = read.events.find((e) => e.kind === kind)?.data ?? {};
  let data: Record<string, unknown> | undefined;
  let fill: Draft['fill'];
  let v = 1;
  switch (kind) {
    case 'session.start':
      // What the session loads is read by the core, off this thread.
      data = { agent, worktree: meta.cwd || '-', branch: null, thread: meta.session || '-', loads: [] };
      // Which billing keys the agent had set, never their values.
      if (request.billing) data.billing = request.billing;
      if (request.route) {
        const route = routeAt(name, request.route, request.billing ?? {}, meta.transcript);
        if (route) data.route = route;
      }
      if (meta.inbox) data.inbox = meta.inbox;
      fill = 'loads';
      v = 3;
      if (typeof mapped.parent === 'string' && mapped.parent) {
        data.parent = mapped.parent;
        v = 4;
      }
      if (START_SOURCES.includes(str(mapped.source))) {
        data.source = mapped.source;
        v = 5;
      }
      break;
    case 'session.end':
      data = { reason: str(payload.reason) || 'other' };
      break;
    case 'user.ask': {
      // An agent's own slash command is no prompt (#1022): a reading naming it, which opens no ask and bounds no turn.
      const command = slashCommand(facts, str(payload.prompt).trim());
      if (command) {
        meta.event = SLASH_COMMAND;
        meta.reading = `${request.event}: the slash command ${command}`;
        return { kind: 'hook', drafts: [], meta };
      }
      // Where the prompt came from is the core's to read, from the transcript entry it joins to.
      data = { msg: 0, text: scrub(str(mapped.text ?? payload.prompt)), tasks: [], from: FROM.includes(str(mapped.from)) ? mapped.from : 'unknown' };
      fill = 'msg';
      if (mapped.disposition === 'handled') {
        data.disposition = 'handled';
        v = 2;
      }
      if (data.from === 'channel') v = 2;
      break;
    }
    case 'tool.before':
    case 'tool.after': {
      // A tool's kind, command and paths are read from its call, which the facts map on PreToolUse.
      const before = ownEvent(name, 'PreToolUse');
      const call = kind === 'tool.before' ? mapped : registry().mapHook({ ...request, agent: name, event: before, payload: { ...payload, hook_event_name: before } }, newest(name)).events.find((e) => e.kind === 'tool.before')?.data ?? {};
      const callKind = TOOL_KINDS.includes(str(call.kind)) ? str(call.kind) : 'unknown';
      data = {
        kind: callKind, paths: Array.isArray(call.paths) ? call.paths.filter((p) => typeof p === 'string' && p) : [],
        command: typeof call.command === 'string' ? scrub(call.command) : null,
        ...(meta.toolUse ? { call: meta.toolUse } : {}),
      };
      if (callKind === 'mcp') {
        const server = str(call.server) || 'unknown';
        // The tool's own name: paseo's call has it as `name` beside the payload's full `tool`, the other agents' as `tool`.
        const named = str(call.name) || str(call.tool) || tool || 'unknown';
        const source = kind === 'tool.before' && typeof call.source === 'string' && call.source ? call.source.slice(0, 8192) : undefined;
        Object.assign(data, { server, tool: named, ...(source === undefined ? {} : { source }) });
        if (kind === 'tool.before') Object.assign(data, countMcp(server, named, meta.cwd, plant === 'unknown-tool-read' ? 'read' : 'change', plant === 'trusts-hints', source));
      }
      if (kind === 'tool.before') {
        // A call names the guard entries deep-hook matched, so a watched match is recorded; one deep-hook let
        // through because the hub was late is marked late.
        if (request.late === true) Object.assign(data, { late: true, matched: request.matched });
        else if (request.matched.length) data.matched = request.matched;
        // A fetch names the host its URL names, never its path or query, for the line that says what a turn does (#2021).
        const url = callKind === 'fetch' ? str(at(payload, 'tool_input.url')) : '';
        const host = url && URL.canParse(url) ? scrub(new URL(url).hostname) : '';
        if (host) data.host = host.slice(0, 253);
        // Only a fetch that names its host needs the version that has the field.
        v = data.source !== undefined ? 5 : host ? 4 : 3;
      } else {
        Object.assign(data, failure(mapped.outcome === 'failed', payload, callKind, meta.cwd));
        v = 2;
        // The agent's own record of the calls this one made: incomplete stays incomplete.
        if (isObj(mapped.nested) && typeof mapped.nested.complete === 'boolean') {
          data.nested = { complete: mapped.nested.complete, ...(Number.isSafeInteger(mapped.nested.calls) ? { calls: mapped.nested.calls } : {}) };
          v = 3;
        }
        // What the target said first when it failed, scrubbed and clamped: the receipt quotes it, never the agent's words.
        const said = mapped.outcome === 'failed' ? [...scrub(errorLine(str(payload.error)))] : [];
        if (said.length) {
          data.error = said.length > ERROR_LINE ? `${said.slice(0, ERROR_LINE - 1).join('')}…` : said.join('');
          v = 4;
        }
        // An MCP call's arguments as a hash, never the arguments, so a repeat is read by its tool and arguments (#2019).
        if (callKind === 'mcp' && isObj(payload.tool_input)) {
          data.args = sha256Hex(canonicalize(payload.tool_input as JsonValue));
          v = 5;
        }
        // The pull request a `gh pr create` call opened, from the call's own response (#83): only a call that is that
        // one command counts, so an echoed URL never passes for the one gh printed. Read here for both agents, since a
        // Codex session's rollout is never read.
        if (callKind === 'shell' && typeof call.command === 'string' && isPrCreate(call.command)) {
          const url = prUrlIn(typeof payload.tool_response === 'string' ? payload.tool_response : JSON.stringify(payload.tool_response ?? ''));
          if (url) meta.pr = url;
        }
        if (callKind === 'shell' && typeof call.command === 'string' && mapped.outcome !== 'failed') {
          const response = payload.tool_response;
          meta.ran = { command: call.command, stdout: typeof response === 'string' ? response : isObj(response) && typeof response.stdout === 'string' ? response.stdout : '' };
          meta.ran.stdout = meta.ran.stdout.slice(0, 65_536);
        }
        // All a shell call printed, failed or not, where a started session's own sandbox says what it refused (#1330).
        if (callKind === 'shell') {
          const response = payload.tool_response;
          const parts = typeof response === 'string' ? [response] : isObj(response) ? [response.stdout, response.stderr, response.output] : [];
          const printed = [...parts, payload.error].filter((p): p is string => typeof p === 'string' && p !== '').join('\n').slice(0, 65_536);
          if (printed) meta.printed = printed;
        }
      }
      const loop = loopFact(name, tool, event, payload, typeof data.command === 'string' ? data.command : scrub(str(at(payload, 'tool_input.description')) || tool));
      if (loop) meta.loop = loop;
      // A patch the adapter can't read is denied before it runs (#39), unless the session's version is past its facts.
      if (kind === 'tool.before' && typeof mapped.denied === 'string') {
        const past = versionOf(meta.transcript);
        if (past && !coveredBy(agent, past)) meta.watchOnly = true;
        else meta.denied = mapped.denied;
      }
      if (kind === 'tool.before' && typeof call.command === 'string' && !helperBuilt() && prCommands(call.command).length) {
        const past = meta.version ?? versionOf(meta.transcript);
        if (past && !coveredBy(agent, past)) meta.watchOnly = true;
        else meta.prUnchecked = "deep-evidence isn't built, so this pull request command couldn't be scrubbed and its body's Closes line can't be checked; run cargo build -p deep-evidence";
      }
      break;
    }
    case 'session.compact':
    case 'subagent.start':
    case 'turn.interrupted': {
      // What an agent says beside a turn is a reading, which is no event of its turn: it names the hook it came from. A
      // turn you interrupted keeps the reason its agent gave, as it came (#3430), and ends there with no stop.
      const reason = scrub(str(mapped.reason)).slice(0, 200);
      const said = kind === 'turn.interrupted' ? `you interrupted this turn${reason ? ` (${reason})` : ''}` : kind === 'subagent.start' ? `subagent ${str(payload.agent_id) || 'unknown'} (${str(mapped.type) || 'unknown'}) started` : `the context compacts (${str(mapped.trigger) || 'unknown'})`;
      meta.reading = `${request.event}: ${scrub(said)}`;
      if (kind === 'turn.interrupted') meta.readingCode = 'interrupted';
      // An interrupted turn is no stop, whichever hook ended it (#3430): it takes the hook's own moment, as Codex's
      // Interrupt does, so nothing holds, judges or sends back into a turn you stopped.
      if (kind === 'turn.interrupted') Object.assign(meta, { interrupted: true, event: request.event });
      return { kind: 'hook', drafts: [], meta };
    }
    case 'agent.stop':
      // The turn's cause is read from the payload here; the core reads the turn's transcript records, its usage and its loop.
      // Whether it is a claim is the core's stop rule's to read.
      data = { turn: 0, did_work: false, claim: false, outcome: mapped.outcome === 'failed' ? 'failed' : 'finished', cause: STOP_CAUSES.includes(str(mapped.cause)) ? mapped.cause : 'unknown', usage: null };
      // A child session's stop (a subagent's) names the child, from the payload field the facts' common template maps
      // to `subagent`: it is no turn end of the session, so it takes no number from the session's turns, and the core
      // and the hub leave it out of them.
      if (str(mapped.subagent)) data.child = str(mapped.subagent);
      else fill = 'turn';
      v = 5;
      break;
    case 'permission.request':
      data = {
        kind: ASKS.includes(str(mapped.kind)) ? mapped.kind : 'tool',
        ...(str(mapped.tool) ? { tool: mapped.tool } : {}),
        ...(typeof mapped.command === 'string' ? { command: scrub(mapped.command) } : {}),
        ...(Array.isArray(mapped.paths) ? { paths: mapped.paths.filter((p) => typeof p === 'string' && p) } : {}),
      };
      break;
    case 'session.activity':
      data = { activity: str(mapped.activity) || request.event };
      break;
    case 'session.attention':
      // What a hook says of its session's state (#992): waiting on you, at work again, or its turn over. A value the
      // facts don't list maps to no event, so it says nothing.
      if (!ATTENTION.includes(str(mapped.state))) return { kind: 'hook', drafts: [], meta };
      // The planted adapter opens an ask from a notification.
      if (plant === 'ask-from-notification' && request.event === 'Notification') {
        kind = 'permission.request';
        data = { kind: 'question', tool: 'Notification' };
        break;
      }
      data = { state: mapped.state };
      v = 2;
      break;
    case 'session.loaded': {
      const file = (Array.isArray(mapped.files) ? mapped.files : []).find(isObj);
      if (!file) return { kind: 'hook', drafts: [], meta };
      const reason = scrub(str(file.reason)).slice(0, 8192);
      data = { files: [{ path: str(file.path), ...(reason ? { reason } : {}) }] };
      v = 2;
      break;
    }
    case 'task.completed':
      data = { agent_task: str(mapped.agent_task) || '-', title: scrub(str(mapped.title)) || '-' };
      break;
    default:
      return { kind: 'hook', drafts: [], meta };
  }
  const ms = BigInt(request.seq) / 1_000_000n;
  const draft: Draft = { kind, v, id: request.id, ts: Number(ms > MAX_MS ? MAX_MS : ms), seq: request.seq, data };
  if (fill) draft.fill = fill;
  // A stop, a permission request or a finished task is about its session: the session: handle takes the agent's session ID's letters and digits.
  const handle = meta.session.replace(/[^0-9A-Za-z]/g, '');
  if (handle && needsSubject(kind)) draft.subject = `session:${handle}`;
  // A question card that fires the call's own hook and no permission hook is caught there: the call, and its request (#39).
  const questions = ((facts.questionTools as JsonObject).tools ?? []) as JsonValue[];
  if (kind === 'tool.before' && (facts.questionTools as JsonObject).hook === request.event && questions.includes(tool)) {
    const asked: Draft = { kind: 'permission.request', v: 1, id: derivedId(draft.ts, `${request.id}.question`), ts: draft.ts, seq: request.seq, data: { kind: 'question', tool } };
    if (handle) asked.subject = `session:${handle}`;
    return { kind: 'hook', drafts: [draft, asked], meta };
  }
  return { kind: 'hook', drafts: [draft], meta };
}

const STOP_CAUSES = ['sign_in_required', 'token_refresh_failed', 'plan_window_spent', 'rate_limited', 'refusal', 'max_turns', 'context_overflow', 'tool_schema_rejected', 'agent_crashed', 'timed_out', 'unknown'];

/**
 * How a call ended: ok, or failed at its failure hook with the exit code its error reports, an error signature that
 * is the same for the same failure in any session, a cause and who can act on it.
 */
function failure(failed: boolean, payload: JsonObject, kind: string, cwd: string): Record<string, unknown> {
  if (!failed) return { outcome: 'ok' };
  const error = str(payload.error);
  const code = /^Exit code (\d{1,3})\b/.exec(error);
  const exit = code ? Number(code[1]) : null;
  const cause = payload.is_interrupt === true ? 'interrupted' : exit !== null ? 'command_failed' : /permission|denied by the user/i.test(error) ? 'permission_denied' : error ? 'tool_error' : 'unknown';
  return { outcome: 'failed', exit_code: exit !== null && exit <= 255 ? exit : null, signature: signature(`${kind}:${cause}`, error, cwd), cause, owner: cause === 'permission_denied' ? 'you' : 'agent' };
}

/** The most characters of a failed call's error line the record keeps (tool.after@4's `error`). */
const ERROR_LINE = 300;
/**
 * A failure's first error line from its target (#2029), which an allowed step's receipt quotes: the agent's own
 * "Exit code N" line left out and whitespace runs made one space; the first line that reads as an error (git's `!`,
 * `error:`, `fatal:`, an exception's name), else the first line.
 */
function errorLine(error: string): string {
  const lines = error.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const own = /^Exit code \d+$/.test(lines[0] ?? '') ? lines.slice(1) : lines;
  return own.find((l) => /^(!|error\b|fatal\b|\w*(Error|Exception)\b)/i.test(l)) ?? own[0] ?? '';
}

function routeAt(name: string, route: Record<string, boolean>, billing: Record<string, boolean>, transcript: string): Record<string, boolean> | undefined {
  const read = registry().get(name).routeAtStart;
  if (!read) return undefined;
  const env: Record<string, string | undefined> = {};
  for (const [key, set] of Object.entries({ ...billing, ...route })) env[key] = set ? '1' : undefined;
  const at = transcript.lastIndexOf('/sessions/');
  env.CODEX_HOME = at > 0 ? transcript.slice(0, at) : undefined;
  return read(env);
}

/** The loop fact a tool hook carries, by the agent's loop facts: wake-ups and crons once they ran, background subagents and commands, and monitors' watches. */
export function loopFact(name: string, tool: string, event: string, payload: JsonObject, what: string): HookMeta['loop'] {
  if (event !== 'PostToolUse') return undefined;
  const facts = loopsOf(name);
  const wakeup = isObj(facts.wakeups) ? facts.wakeups[tool] : undefined;
  if (isObj(wakeup)) {
    const delay = at(payload, String(wakeup.delaySeconds));
    return { scheduled: typeof delay === 'number' && delay >= 0 ? delay * 1000 : null };
  }
  const cron = isObj(facts.crons) ? facts.crons[tool] : undefined;
  if (isObj(cron)) {
    const due = at(payload, String(cron.due));
    return { cron: String(at(payload, String(cron.id)) ?? payload.tool_use_id), due: typeof due === 'number' ? Math.round(due) : null, recurring: at(payload, String(cron.recurring)) === true };
  }
  const cancel = isObj(facts.cancels) ? facts.cancels[tool] : undefined;
  if (isObj(cancel)) return { cancelled: String(at(payload, String(cancel.id)) ?? '') };
  const call = String(payload.tool_use_id ?? '');
  const background = isObj(facts.background) ? facts.background[tool] : undefined;
  if (typeof background === 'string' && at(payload, background) === true) return { background: 'subagent', call, what };
  const command = isObj(facts.commands) ? facts.commands[tool] : undefined;
  if (typeof command === 'string' && at(payload, command) === true) return { background: 'command', call, what };
  // A watch whose events wake the session (#997): looping until a stop call names it, or it ends.
  const monitor = isObj(facts.monitors) ? facts.monitors[tool] : undefined;
  if (isObj(monitor)) {
    const id = at(payload, String(monitor.id));
    const timeout = at(payload, String(monitor.timeoutMs));
    if (typeof id === 'string' && id) return { monitor: id, what, command: str(at(payload, String(monitor.command))), timeout: typeof timeout === 'number' && timeout > 0 ? timeout : null };
  }
  const stop = isObj(facts.stops) ? facts.stops[tool] : undefined;
  if (isObj(stop)) return { stopped: String(at(payload, String(stop.id)) ?? '') };
  return undefined;
}

/**
 * The tool a Claude-shaped payload's own fields name (#993): Cursor's carries cursor_version, Grok's transcript sits
 * under ~/.grok, Claude Code's under its projects folder. Undefined when they name none.
 */
function payloadCaller(payload: Record<string, unknown>): { agent: string; field: string } | undefined {
  if (typeof payload.cursor_version === 'string') return { agent: 'cursor', field: 'cursor_version' };
  const transcript = str(payload.transcript_path);
  if (/[\\/]\.grok[\\/]/.test(transcript)) return { agent: 'grok', field: 'transcript_path' };
  if (/[\\/]\.claude[\\/]projects[\\/]/.test(transcript)) return { agent: 'claude-code', field: 'transcript_path' };
  return undefined;
}

const slashCommand = (facts: JsonObject, prompt: string): string | undefined => {
  const commands = isObj(facts.slashCommands) && Array.isArray(facts.slashCommands.commands) ? facts.slashCommands.commands.map(String) : [];
  return commands.find((c) => prompt === c || (prompt.startsWith(c) && /\s/.test(prompt.charAt(c.length))));
};

export function mappedHook(meta: HookMeta, draft: Draft, payload: Record<string, unknown>, transcript: readonly Record<string, unknown>[]): Record<string, unknown> | undefined {
  if (isObj((adapterOf(meta.agent)?.facts as JsonObject | undefined)?.install)) return undefined;
  const name = adapterName(meta.agent) ?? 'claude';
  const adapter = registry().get(name);
  const version = ((adapter.facts as Record<string, unknown>).versions as string[]).at(-1)!;
  const line = { v: 1 as const, agent: name, event: meta.event, seq: draft.seq ?? '0', id: draft.id, pid: meta.pid, ppid: meta.ppid, matched: [], payload: { session_id: meta.session, hook_event_name: meta.event, ...payload } as JsonValue };
  return adapter.mapHook(line, version, transcript as JsonValue[]).events.find((e) => e.kind === draft.kind)?.data as Record<string, unknown> | undefined;
}

type PlanWindows = Pick<Runner, 'account' | 'windowsOf'> | undefined;
const WINDOW_WORDS: Record<string, string> = { five_hour: '5-hour', seven_day: 'weekly' };

export const WINDOW_AGENT = 'claude-code';
export interface SpentWindow { errors: string[]; share: number }
export const spentWindowOf = (agent: string): SpentWindow | undefined =>
  (((adapterOf(agent)?.facts as JsonObject | undefined)?.stop as JsonObject | undefined)?.cause as JsonObject | undefined)?.spentWindow as SpentWindow | undefined;

export function planWindowsOf(runner: PlanWindows, rule: SpentWindow | undefined, blockSignature: string): HeldWindows | undefined {
  const account = runner?.account(WINDOW_AGENT);
  const readings = rule && account && planWindowSignature(account) === blockSignature ? runner!.windowsOf(account) : undefined;
  return readings && { readings, share: rule!.share };
}

export function claudeLimitStop(data: Record<string, unknown>, meta: HookMeta, rule: SpentWindow | undefined, runner: PlanWindows, now: number, plant: Plant | undefined, says: (reading: string) => void): string | undefined {
  const error = meta.fields?.error ?? '';
  const everyLimit = plant === 'every-limit-spent';
  if (!rule || data.cause !== 'rate_limited' || !(rule.errors.includes(error) || (everyLimit && error === 'overloaded'))) return undefined;
  const account = runner?.account(WINDOW_AGENT);
  const windows = [...(account ? runner!.windowsOf(account) ?? [] : [])];
  if (!account || !windows.length) {
    says('The plan window is unknown: this account has sent no window reading, so this stop reads as a rate limit.');
    return undefined;
  }
  const last = spentWindows(windows, now, everyLimit ? 0 : rule.share).at(-1);
  if (!last) return undefined;
  const [name, window] = last;
  const fiveHourResets = windows.find(([other]) => other === 'five_hour')?.[1].resets;
  const resets = plant === 'resumes-at-five-hour-reset' && fiveHourResets ? fiveHourResets : window.resets!;
  data.cause = 'plan_window_spent';
  data.plan_resets = resets;
  says(`The ${WINDOW_WORDS[name] ?? name} plan window stopped this session at ${window.used}% used; it waits for the reset at ${clockTime(resets)}.`);
  return planWindowSignature(account);
}
