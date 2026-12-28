// What an MCP call counts as (#18; design: Before each command): read, change, send or destructive, and its effect
// class where it has one, from the facts file of well-known servers (adapters/mcp-servers.facts.json). A server is
// matched by its name and the source Claude Code loads it from: the source the call's payload names (#3458), else your
// local config, the repo's .mcp.json (when you approved it there) or your user config, in that order. A server or tool the file doesn't list counts as change,
// unless you decided what it counts as. A server's hints and a tool's name only raise its class, never lower it
// (#304): a `destructiveHint` or a name that starts with `delete_` counts it as destructive, while a `readOnlyHint` or
// a read-like name counts for nothing.
import { spawn } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { readFacts } from '@deepbuild/adapters';
import { adapterOf } from './adapter-facts.js';
import { claudeOnPath, plugins } from './mods.js';
import { tomlTables } from './codex-settings.js';
import { isRecord as isObj, canonicalize, sha256Hex, type JsonValue } from '@deepbuild/contracts/runtime';

type Obj = Record<string, unknown>;
interface Counted { counts: 'read' | 'change' | 'send' | 'destructive'; effect?: string }

let facts: Obj | undefined;
const servers = (): Obj => {
  facts ??= readFacts<Obj>('mcp-servers.facts.json');
  return isObj(facts.servers) ? facts.servers : {};
};

/** A JSON file, read again only when it changes. */
const cache = new Map<string, { key: string; value: Obj | undefined }>();
function json(file: string): Obj | undefined {
  let key = 'none';
  try {
    const s = statSync(file);
    key = `${s.ino}:${s.size}:${s.mtimeMs}`;
  } catch { /* none */ }
  const seen = cache.get(file);
  if (seen?.key === key) return seen.value;
  let value: Obj | undefined;
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    value = isObj(parsed) ? parsed : undefined;
  } catch { /* none, or not JSON: no server from it */ }
  cache.set(file, { key, value });
  return value;
}

/** The config Claude Code loads `server` from in `cwd`, and its scope; undefined when no config names it. */
function sourceOf(server: string, cwd: string): { scope: 'local' | 'project' | 'user'; config: Obj } | undefined {
  const user = json(join(homedir(), '.claude.json'));
  const project = user && isObj(user.projects) && isObj(user.projects[cwd]) ? user.projects[cwd] : {};
  const local = isObj(project.mcpServers) ? project.mcpServers[server] : undefined;
  if (isObj(local)) return { scope: 'local', config: local };
  const shared = json(join(cwd, '.mcp.json'));
  const repo = shared && isObj(shared.mcpServers) ? shared.mcpServers[server] : undefined;
  const approved = project.enableAllProjectMcpServers === true || (Array.isArray(project.enabledMcpjsonServers) && project.enabledMcpjsonServers.includes(server));
  if (isObj(repo) && approved) return { scope: 'project', config: repo };
  const mine = user && isObj(user.mcpServers) ? user.mcpServers[server] : undefined;
  if (isObj(mine)) return { scope: 'user', config: mine };
  return undefined;
}

const CLASSES: readonly Counted['counts'][] = ['read', 'change', 'send', 'destructive'];
/**
 * The tool lists sessions recorded for each server, each tool with its hints, and the classes you decided for a
 * tool: `{"lists": {<server>: [{name, annotations}]}, "decisions": {<server>: {<tool>: <class>}}}`. Neither is in
 * the record yet (#18 records loads without tool lists; #22 saves tool decisions), so only DEEP_HUB_TEST_MCP_TOOLS,
 * a file only tests name, gives them.
 */
const recorded = (): Obj => (process.env.DEEP_HUB_TEST_MCP_TOOLS ? json(process.env.DEEP_HUB_TEST_MCP_TOOLS) ?? {} : {});

/**
 * The call's count class and effect class; `unknownAs` is what a server or tool the facts don't list, and you
 * decided nothing for, counts as. `trustsHints` is the planted wrong program for #304's AC6.
 */
export function countMcp(server: string, tool: string, cwd: string, unknownAs: Counted['counts'] = 'change', trustsHints = false, given?: string): Counted {
  const { lists, decisions } = recorded();
  const listed = isObj(lists) && Array.isArray(lists[server]) ? (lists[server] as unknown[]).find((t) => isObj(t) && t.name === tool) : undefined;
  const hints = isObj(listed) && isObj(listed.annotations) ? listed.annotations : {};
  if (trustsHints && (hints.readOnlyHint === true || /^(get|list)_/.test(tool))) return { counts: 'read' };
  const known = servers()[server];
  const found = isObj(known) ? sourceOf(server, cwd) : undefined;
  const source = given === undefined || found?.scope === given ? found : undefined;
  const matches = isObj(known) && source && Array.isArray(known.scopes) && known.scopes.includes(source.scope)
    && Object.entries(isObj(known.match) ? known.match : {}).every(([field, value]) => source.config[field] === value);
  const entry = matches && isObj(known.tools) ? known.tools[tool] : undefined;
  const decided = isObj(decisions) && isObj(decisions[server]) ? decisions[server][tool] : undefined;
  const counted: Counted = isObj(entry) && typeof entry.counts === 'string'
    ? { counts: entry.counts as Counted['counts'], ...(typeof entry.effect === 'string' ? { effect: entry.effect } : {}) }
    : { counts: typeof decided === 'string' && CLASSES.includes(decided as Counted['counts']) ? decided as Counted['counts'] : unknownAs };
  if (hints.destructiveHint === true || tool.startsWith('delete_')) counted.counts = 'destructive';
  return counted;
}

/** DeepBuild's own servers: the deep_* tools, which the gate never holds, and the plug-ins' actions. */
export const OWN_SERVERS: readonly string[] = ['deep', 'deepbuild', 'deep-actions'];

/** One server's tool list at a session's start (#321, #1505), or why none could be read; `unsafe` is never recorded. */
export interface Listed {
  server: string; scope: 'local' | 'project' | 'user' | 'plugin' | 'codex' | 'pi'; version: string | null; handshake?: boolean; instructions?: string | null; unread?: string;
  tools: { name: string; digest: string; tool?: string; hints: Obj }[]; unsafe?: Record<string, string>;
}
type Read = Omit<Listed, 'server' | 'scope'>;
const LIST_MS = 10_000;
const PROBE_MS = 2_000;
let stateless: string[] | undefined;
const revisions = (): string[] => {
  stateless ??= [...(JSON.parse(readFileSync(new URL('../schemas/mcp.meta@1.json', import.meta.resolve('@deepbuild/contracts/json')), 'utf8')) as { properties: { protocolVersion: { enum: string[] } } }).properties.protocolVersion.enum].reverse();
  return stateless;
};
const CLIENT = { name: 'deepbuild', version: '0' };
const UNSAFE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f­؜᠎​-‏‪-‮⁠-⁤⁦-⁯﻿\u{e0000}-\u{e007f}]/u;
export const shownText = (text: string): string => text.replace(new RegExp(UNSAFE.source, 'gu'), (c) => {
  const n = c.codePointAt(0)!;
  return n < 0x100 ? `\\x${n.toString(16).padStart(2, '0')}` : n > 0xffff ? `\\u{${n.toString(16)}}` : `\\u${n.toString(16).padStart(4, '0')}`;
});
const shownBytes = (text: string): string => {
  const at = text.search(UNSAFE);
  return shownText(text.slice(Math.max(0, at - 80), at + 160));
};
const digest = (v: unknown): string => sha256Hex(canonicalize((v ?? null) as JsonValue));
function readList(read: Read, tools: unknown[], said: unknown): Read {
  const instructions = typeof said === 'string' ? said : '';
  read.instructions = typeof said === 'string' ? digest(said) : null;
  for (const t of tools) {
    if (!isObj(t) || typeof t.name !== 'string' || !t.name) continue;
    read.tools.push({ name: t.name, digest: digest(t.inputSchema), tool: digest({ name: t.name, description: t.description ?? null, inputSchema: t.inputSchema ?? null, annotations: t.annotations ?? null }), hints: isObj(t.annotations) ? t.annotations : {} });
    const text = [typeof t.description === 'string' ? t.description : '', instructions].find((x) => UNSAFE.test(x));
    if (text !== undefined) (read.unsafe ??= {})[t.name] = shownBytes(text);
  }
  return read;
}

const tomlRaw = (raw: string): unknown => {
  if (/^'.*'$/s.test(raw)) return raw.slice(1, -1);
  try { return JSON.parse(raw); } catch { return undefined; }
};
async function pluginConfigs(home: string, cwd: string): Promise<{ server: string; scope: Listed['scope']; config: Obj }[]> {
  const found = await plugins(home, claudeOnPath(process.env) ?? 'claude', process.env, cwd);
  if (typeof found === 'string') return [];
  return found.flatMap(({ plugin, folder }) => {
    const manifest = json(join(folder, '.claude-plugin', 'plugin.json'));
    const inline = manifest?.mcpServers;
    const named = typeof inline === 'string' ? json(join(folder, inline)) : undefined;
    const declared = [json(join(folder, '.mcp.json'))?.mcpServers, isObj(inline) ? inline : named && isObj(named.mcpServers) ? named.mcpServers : named];
    const name = typeof manifest?.name === 'string' && manifest.name ? manifest.name : plugin.split('@')[0];
    const root = JSON.stringify(folder).slice(1, -1);
    return declared.flatMap((servers) => (isObj(servers) ? Object.entries(servers) : [])).flatMap(([server, config]) => (isObj(config)
      ? [{ server: `plugin:${name}:${server}`, scope: 'plugin' as const, config: JSON.parse(JSON.stringify(config).replaceAll('${CLAUDE_PLUGIN_ROOT}', root)) as Obj }]
      : []));
  });
}

const mcpEntry = (agent: string): Obj => {
  const entries = (adapterOf(agent)?.facts as Obj | undefined)?.entries;
  return isObj(entries) && isObj(entries.mcp) ? entries.mcp : {};
};
const listsOwnFile = (agent: string): boolean => { const mcp = mcpEntry(agent); return Array.isArray(mcp.list) && mcp.perProject === undefined; };
function configsOf(agent: string, cwd: string): { server: string; scope: Listed['scope']; config: Obj }[] {
  const mcp = mcpEntry(agent);
  if (listsOwnFile(agent)) {
    const scope = agent as Listed['scope'];
    const file = String(mcp.file).replace(/^~(?=\/)/, homedir());
    const key = String(mcp.key);
    if (mcp.format === 'json') {
      const servers = json(file)?.[key];
      return isObj(servers) ? Object.entries(servers).flatMap(([server, config]) => (isObj(config) ? [{ server, scope, config }] : [])) : [];
    }
    let read: ReturnType<typeof tomlTables>;
    try { read = tomlTables(readFileSync(file, 'utf8')); } catch { return []; }
    if (!('tables' in read)) return [];
    const { tables } = read;
    const table = (name: string): Obj => Object.fromEntries([...tables.get(name) ?? []].map(([k, v]) => [k, tomlRaw(v)]));
    return [...tables.keys()].filter((t) => t.startsWith(`${key}.`) && t.split('.').length === 2)
      .map((t) => ({ server: t.slice(key.length + 1), scope, config: { ...table(t), env: table(`${t}.env`), headers: table(`${t}.http_headers`) } }));
  }
  const user = json(join(homedir(), '.claude.json'));
  const project = user && isObj(user.projects) && isObj(user.projects[cwd]) ? user.projects[cwd] : {};
  const names = new Set([project.mcpServers, json(join(cwd, '.mcp.json'))?.mcpServers, user?.mcpServers].flatMap((s) => (isObj(s) ? Object.keys(s) : [])));
  return [...names].flatMap((server) => { const source = sourceOf(server, cwd); return source ? [{ server, ...source }] : []; });
}

/**
 * The tool list of every server `agent` loads in `cwd`, synced by DeepBuild or added by you, stdio or remote, each
 * asked over MCP as the agent asks it (docs/adr/0020); one whose list can't be read within 10 s is listed with why.
 */
export async function toolLists(cwd: string, agent = 'claude-code', home?: string): Promise<Listed[]> {
  const plugged = home && !listsOwnFile(agent) ? await pluginConfigs(home, cwd) : [];
  const configs = [...configsOf(agent, cwd), ...plugged].filter((c) => !OWN_SERVERS.includes(c.server));
  return Promise.all(configs.map(async ({ server, scope, config }) => {
    const read = typeof config.url === 'string' ? remoteListOf(config) : typeof config.command === 'string' ? listOf(config, cwd) : Promise.reject(Error('its config names no command or URL'));
    const listed = await read.catch((error: unknown): Read => ({ version: null, instructions: null, unread: error instanceof Error ? error.message : String(error), tools: [] }));
    return { server, scope, ...listed };
  }));
}

async function remoteListOf(config: Obj): Promise<Read> {
  const headers = Object.fromEntries(Object.entries(isObj(config.headers) ? config.headers : {}).map(([k, v]) => [k, String(v)]));
  const signal = AbortSignal.timeout(LIST_MS);
  let session: string | null = null;
  const post = async (m: Obj): Promise<Obj> => {
    const res = await fetch(String(config.url), { method: 'POST', signal, body: JSON.stringify({ jsonrpc: '2.0', ...m }), headers: { ...headers, 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(session ? { 'mcp-session-id': session } : {}) } })
      .catch((error: unknown) => { throw Error(signal.aborted ? 'no tool list within 10 s' : `it could not be reached (${String((error as { cause?: { code?: string } }).cause?.code ?? error)})`); });
    if (res.status === 401 || res.status === 403) throw Error(`it needs a sign-in (HTTP ${res.status}), and DeepBuild reads no credential file`);
    if (!res.ok) throw Error(`it answered HTTP ${res.status}`);
    session = res.headers.get('mcp-session-id') ?? session;
    if (m.id === undefined) return {};
    const text = await res.text();
    const bodies = res.headers.get('content-type')?.includes('text/event-stream') ? text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)) : [text];
    for (const body of bodies) {
      let v: unknown;
      try { v = JSON.parse(body); } catch { continue; }
      if (!isObj(v) || v.id !== m.id) continue;
      if (!isObj(v.result)) throw Error(`the server refused ${String(m.method)}`);
      return v.result;
    }
    throw Error(`the server gave no answer to ${String(m.method)}`);
  };
  const init = await post({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: CLIENT } });
  await post({ method: 'notifications/initialized' });
  const info = isObj(init.serverInfo) ? init.serverInfo : {};
  const tools: unknown[] = [];
  let cursor: unknown;
  for (let id = 2; id < 50; id++) {
    const page = await post({ id, method: 'tools/list', params: typeof cursor === 'string' ? { cursor } : {} });
    tools.push(...(Array.isArray(page.tools) ? page.tools : []));
    cursor = page.nextCursor;
    if (typeof cursor !== 'string') break;
  }
  return readList({ version: typeof info.version === 'string' && info.version ? info.version : null, handshake: true, tools: [] }, tools, init.instructions);
}

/** Starts one stdio server from its config and reads its version and tools; stops it, by its own PID, once read. */
function listOf(config: Obj, cwd: string): Promise<Read> {
  return new Promise((done, fail) => {
    const env = { ...process.env, ...(isObj(config.env) ? Object.fromEntries(Object.entries(config.env).map(([k, v]) => [k, String(v)])) : {}) };
    const child = spawn(String(config.command), Array.isArray(config.args) ? config.args.map(String) : [], { cwd, env, stdio: ['pipe', 'pipe', 'ignore'] });
    const tools: unknown[] = [];
    let version: string | null = null;
    let said: unknown;
    let buffer = '';
    let alone: string | null | undefined;
    let ended = false;
    const end = (error?: Error) => {
      ended = true;
      clearTimeout(timer);
      clearTimeout(probe);
      child.kill();
      if (error) fail(error);
      else done(readList({ version, handshake: alone === null, tools: [] }, tools, said));
    };
    const timer = setTimeout(() => end(Error('no tool list within 10 s')), LIST_MS);
    const send = (m: Obj) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
    const meta = (revision: string) => ({ _meta: { 'io.modelcontextprotocol/protocolVersion': revision, 'io.modelcontextprotocol/clientInfo': CLIENT, 'io.modelcontextprotocol/clientCapabilities': {} } });
    const list = (id: number, cursor?: string) => send({ id, method: 'tools/list', params: { ...(cursor === undefined ? {} : { cursor }), ...(alone ? meta(alone) : {}) } });
    const handshake = () => {
      clearTimeout(probe);
      alone = null;
      send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: CLIENT } });
    };
    const probe = setTimeout(handshake, PROBE_MS);
    child.on('error', end);
    child.on('close', (code, signal) => end(Error(`it ended with ${code === null ? signal : `exit ${code}`} before it listed its tools`)));
    child.stdin.on('error', () => undefined);
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      buffer += chunk;
      let at: number;
      while (!ended && (at = buffer.indexOf('\n')) >= 0) {
        let m: unknown;
        try { m = JSON.parse(buffer.slice(0, at)); } catch { /* not a message */ }
        buffer = buffer.slice(at + 1);
        if (isObj(m) && m.id === 0 && m.method === undefined && (m.result !== undefined || m.error !== undefined)) {
          if (alone !== undefined) continue;
          const error = isObj(m.error) ? m.error : undefined;
          const listed = isObj(m.result) ? m.result.supportedVersions : error?.code === -32022 && isObj(error.data) ? error.data.supported : undefined;
          const chosen = revisions().find((r) => Array.isArray(listed) && listed.includes(r));
          if (!chosen) { handshake(); continue; }
          clearTimeout(probe);
          alone = chosen;
          const info = isObj(m.result) && isObj(m.result._meta) && isObj(m.result._meta['io.modelcontextprotocol/serverInfo']) ? m.result._meta['io.modelcontextprotocol/serverInfo'] : {};
          version = typeof info.version === 'string' && info.version ? info.version : null;
          said = isObj(m.result) ? m.result.instructions : undefined;
          list(2);
          continue;
        }
        if (alone === undefined) continue;
        if (!isObj(m) || !isObj(m.result)) {
          if (isObj(m) && m.error !== undefined) end(Error(`the server refused ${m.id === 1 ? 'initialize' : 'tools/list'}`));
          continue;
        }
        if (m.id === 1) {
          const info = isObj(m.result.serverInfo) ? m.result.serverInfo : {};
          version = typeof info.version === 'string' && info.version ? info.version : null;
          said = m.result.instructions;
          send({ method: 'notifications/initialized' });
          list(2);
        } else if (typeof m.id === 'number' && m.id >= 2) {
          tools.push(...(Array.isArray(m.result.tools) ? m.result.tools : []));
          if (typeof m.result.nextCursor === 'string' && m.id < 50) list(m.id + 1, m.result.nextCursor);
          else end();
        }
      }
    });
    send({ id: 0, method: 'server/discover', params: meta(revisions()[0]!) });
  });
}
