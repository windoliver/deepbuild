import { posix } from 'node:path';
import type { JsonValue } from '@deepbuild/contracts';

type Obj = { [key: string]: JsonValue };
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

interface Turn {
  id: string; text: string; outside: boolean; role?: string; tool?: string;
  of?: string; error?: boolean;
}
interface TranscriptReader { start(): (line: unknown, n: number, piece: number) => Turn | undefined }

const OUTSIDE = /^(WebFetch|WebSearch|Glob|Grep|Task|Agent|mcp__.+)$/;
const SAFE_ID = /^[A-Za-z0-9._-]+$/;
const NETWORK = new Set(['curl', 'wget', 'gh', 'glab', 'hub', 'http', 'https', 'xh', 'aria2c', 'lynx', 'w3m', 'ssh', 'scp', 'sftp', 'rsync', 'nc', 'ncat', 'netcat', 'socat', 'telnet', 'ftp', 'tftp', 'Invoke-WebRequest', 'Invoke-RestMethod', 'iwr', 'irm']);
const READS = new Set(['cat', 'head', 'tail', 'less', 'more', 'sed', 'awk', 'jq', 'bat', 'nl', 'tac', 'strings', 'xxd', 'od', 'grep', 'rg', 'cut', 'sort', 'diff', 'cp']);
const WRAPPERS = new Set(['sudo', 'doas', 'env', 'exec', 'time', 'nohup', 'xargs', 'command', 'timeout', 'nice', 'stdbuf', 'watch', 'busybox', 'find', 'do', 'then', 'else', 'elif', 'if', 'while', 'until', '!']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);
const STANDARD_STREAMS = /^\/dev\/(?:null|stdin|stdout|stderr|fd\/\d+)$/;
const SCRIPT_FETCH = /\b(?:fetch|urlopen|urlretrieve)\s*\(|\b(?:urllib\.request|urllib2|requests\.(?:get|post|put|head|request|Session)|httpx\.|aiohttp\.|axios[.(]|http\.client|https?\.(?:get|request)\s*\(|net\.connect\s*\(|socket\.create_connection|new\s+WebSocket\b)/;
const SEPARATORS = new Set(['\n', ';', '|', '(', ')', '`', '{', '}']);
const named = (word: string): string => word.slice(word.lastIndexOf('/') + 1);
const inside = (path: string, cwd: string): boolean => `${posix.normalize(path)}/`.startsWith(`${posix.normalize(cwd).replace(/\/+$/, '')}/`);
function heredoc(command: string, at: number, lastLine: number): { tag: number; from: number; to: number } | undefined {
  const tag = at < lastLine ? /^<<-?[ \t]*['"]?([A-Za-z0-9_]+)['"]?/.exec(command.slice(at, at + 80)) : null;
  if (!tag) return undefined;
  const from = command.indexOf('\n', at);
  let line = from;
  while (line !== -1) {
    const next = command.indexOf('\n', line + 1);
    if (command.slice(line + 1, next === -1 ? command.length : next).trim() === tag[1]) return { tag: tag[0].length, from, to: next === -1 ? command.length : next };
    line = next;
  }
  return { tag: tag[0].length, from, to: command.length };
}
function segments(command: string): string[][] {
  const out: string[][] = [];
  let words: string[] = [], word = '', open = false, quote = '', skipFrom = -1, skipTo = -1, body: ReturnType<typeof heredoc>;
  const lastLine = command.lastIndexOf('\n');
  const endWord = (): void => { if (open) words.push(word); word = ''; open = false; };
  const endSegment = (): void => { endWord(); if (words.length) out.push(words); words = []; };
  for (let i = 0; i < command.length; i++) {
    if (i === skipFrom) { endSegment(); i = skipTo; skipFrom = -1; continue; }
    const ch = command[i]!;
    if (quote) {
      if (ch === quote) quote = '';
      else if (ch === '\\' && quote === '"' && i + 1 < command.length) word += command[++i];
      else word += ch;
    } else if (ch === '"' || ch === "'") { quote = ch; open = true; }
    else if (ch === '\\') { if (command[i + 1] !== undefined && command[i + 1] !== '\n') { word += command[++i]; open = true; } else i++; }
    else if (ch === '<' && command[i + 1] === '<' && command[i + 2] !== '<' && skipFrom === -1 && (body = heredoc(command, i, lastLine))) {
      endWord(); skipFrom = body.from; skipTo = body.to; i += body.tag - 1;
    } else if (SEPARATORS.has(ch)) endSegment();
    else if (ch === '&') { if (command[i + 1] === '>' || command[i - 1] === '>') { word += ch; open = true; } else endSegment(); }
    else if (ch === '$' && command[i + 1] === '(') { endSegment(); i++; }
    else if (/\s/.test(ch)) endWord();
    else { word += ch; open = true; }
  }
  endSegment();
  return out;
}
function reachesOut(command: string, cwd: unknown, depth = 0): boolean {
  if (depth > 4) return true;
  if (SCRIPT_FETCH.test(command)) return true;
  return segments(command).some((all) => {
    const words = all.filter((w) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(w));
    let at = 0;
    while (at < words.length && (WRAPPERS.has(named(words[at]!)) || words[at] === 'eval')) at++;
    if (at > 0 && words[at - 1] === 'eval') return reachesOut(words.slice(at).join(' '), cwd, depth + 1);
    const names = words.slice(at).map(named);
    const head = names[0];
    if (head === undefined) return false;
    const runs = (set: Set<string>): boolean => (at > 0 ? names.some((n) => set.has(n)) : set.has(head));
    if (runs(NETWORK)) return true;
    if (head === 'npm' && ['view', 'info', 'show', 'v'].includes(words.slice(at + 1).find((w) => !w.startsWith('-')) ?? '')) return true;
    const shell = at > 0 ? names.findIndex((n) => SHELLS.has(n)) : SHELLS.has(head) ? 0 : -1;
    const script = shell === -1 ? -1 : words.findIndex((w, k) => k > at + shell && /^-[A-Za-z]*c[A-Za-z]*$/.test(w));
    if (script !== -1 && words[script + 1] !== undefined && reachesOut(words[script + 1]!, cwd, depth + 1)) return true;
    return runs(READS) && typeof cwd === 'string' && words.slice(at).some((w, k, rest) => {
      const path = w.replace(/^(?:\d*<|-{1,2}[A-Za-z][A-Za-z-]*=?(?=\/))/, '');
      return path.startsWith('/') && !STANDARD_STREAMS.test(path) && !/^(?:\d*|&)>>?$/.test(rest[k - 1] ?? '') && !/^(?:\d*|&)>/.test(w) && !inside(path, cwd);
    });
  });
}
const outsideRead = (input: Obj, cwd: unknown): boolean => {
  const path = input.file_path ?? input.path;
  return typeof path === 'string' && typeof cwd === 'string' && path.startsWith('/') && !inside(path, cwd);
};
const unvouched = (tool: string, use: { input: unknown; cwd: unknown } | undefined): boolean =>
  use !== undefined && isObj(use.input) && (tool === 'Bash'
    ? typeof use.input.command === 'string' && reachesOut(use.input.command, use.cwd)
    : tool === 'Read' && outsideRead(use.input, use.cwd));

function codexCommand(p: Obj): string | undefined {
  let args: unknown = p.arguments;
  if (typeof args === 'string') { try { args = JSON.parse(args); } catch { return undefined; } }
  if (isObj(args)) {
    const c = args.cmd ?? args.command;
    return typeof c === 'string' ? c : Array.isArray(c) ? c.filter((x) => typeof x === 'string').join(' ').replace(/^\S*sh -lc /, '') : undefined;
  }
  const quoted = typeof p.input === 'string' ? /\bcmd:\s*("(?:[^"\\]|\\.)*")/.exec(p.input)?.[1] : undefined;
  if (quoted === undefined) return undefined;
  try { return JSON.parse(quoted) as string; } catch { return undefined; }
}
function codexFailed(output: string): boolean {
  const code = /Process exited with code (\d+)/.exec(output)?.[1] ?? /"exit_code"\s*:\s*(\d+)/.exec(output)?.[1];
  return code !== undefined ? code !== '0' : /^Script failed/.test(output);
}
const texts = (content: unknown): string[] => (Array.isArray(content) ? content : []).flatMap((c) => (isObj(c) && typeof c.text === 'string' ? [c.text] : []));

const codexTranscript: TranscriptReader = {
  start() {
    const calls = new Map<string, string>();
    const fetching = new Set<string>();
    const said = new Map<string, number>();
    let cwd: string | undefined;
    return (line, n, piece) => {
      if (isObj(line) && (line.type === 'session_meta' || line.type === 'turn_context') && isObj(line.payload) && typeof line.payload.cwd === 'string') cwd = line.payload.cwd;
      if (!isObj(line) || line.type !== 'response_item' || !isObj(line.payload)) return undefined;
      const p = line.payload;
      if (p.type === 'message') {
        const bare = typeof p.id === 'string' ? p.id.replace(/^msg_/, '') : '';
        const id = SAFE_ID.test(bare) ? bare : `l${n}`;
        return { id, text: texts(p.content).join('\n'), outside: p.role !== 'user', ...(typeof p.role === 'string' ? { role: p.role } : {}) };
      }
      if (typeof p.call_id !== 'string' || !SAFE_ID.test(p.call_id)) return undefined;
      const call = p.call_id;
      if (p.type === 'function_call' || p.type === 'custom_tool_call') {
        calls.set(call, typeof p.name === 'string' ? p.name : '');
        const command = codexCommand(p);
        if (command === undefined) return undefined;
        if (reachesOut(command, cwd)) fetching.add(call);
        said.set(call, piece);
        return { id: call, text: command, outside: true, role: 'assistant' };
      }
      if (p.type === 'function_call_output' || p.type === 'custom_tool_call_output') {
        const out = typeof p.output === 'string' ? p.output : texts(p.output).join('\n');
        const tool = calls.get(call) ?? '';
        return { id: `${call}.out`, text: out, outside: tool === '' || OUTSIDE.test(tool) || fetching.has(call), role: 'user', tool, error: codexFailed(out), ...(said.get(call) === piece ? { of: call } : {}) };
      }
      return undefined;
    };
  },
};

function messages(idOf: (line: Obj, n: number) => string | undefined): TranscriptReader {
  return {
    start() {
      const tools = new Map<string, string>();
      const calls = new Map<string, string>();
      const uses = new Map<string, { input: unknown; cwd: unknown }>();
      return (line, n) => {
        if (!isObj(line) || !isObj(line.message)) return undefined;
        const id = idOf(line, n);
        if (id === undefined) return undefined;
        const role = line.message.role ?? line.role;
        const content = line.message.content;
        const parts: string[] = [];
        let outside = role === 'assistant' || line.isCompactSummary === true || line.isSidechain === true || line.isMeta === true;
        let called: string | undefined;
        let answers: string | undefined;
        let failed: boolean | undefined;
        if (typeof content === 'string') parts.push(content);
        else if (Array.isArray(content)) {
          for (const block of content) {
            if (!isObj(block)) continue;
            if (block.type === 'text' && typeof block.text === 'string') parts.push(block.text);
            if (block.type === 'tool_use' && typeof block.id === 'string' && typeof block.name === 'string') {
              tools.set(block.id, block.name);
              uses.set(block.id, { input: block.input, cwd: line.cwd });
              if (block.name === 'Bash' && isObj(block.input) && typeof block.input.command === 'string') { parts.push(block.input.command); calls.set(block.id, id); }
            }
            if (block.type === 'tool_result') {
              const tool = tools.get(String(block.tool_use_id));
              if (tool === undefined || OUTSIDE.test(tool) || unvouched(tool, uses.get(String(block.tool_use_id)))) outside = true;
              called = tool ?? '';
              answers = calls.get(String(block.tool_use_id));
              failed = block.is_error === true;
              if (typeof block.content === 'string') parts.push(block.content);
              else parts.push(...texts(block.content));
            }
          }
        }
        return { id, text: parts.join('\n'), outside, ...(typeof role === 'string' ? { role } : {}), ...(called === undefined ? {} : { tool: called }), ...(answers === undefined ? {} : { of: answers }), ...(failed === undefined ? {} : { error: failed }) };
      };
    },
  };
}
const claudeTranscript = messages((line) => (typeof line.uuid === 'string' ? line.uuid : undefined));
const piTranscript = messages((line) => (typeof line.uuid !== 'string' && line.type === 'message' && typeof line.id === 'string' ? line.id : undefined));
const cursorTranscript = messages((line, n) => (typeof line.uuid !== 'string' && !(line.type === 'message' && typeof line.id === 'string') && typeof line.role === 'string' ? `l${n}` : undefined));
export const transcriptReaders: readonly TranscriptReader[] = [codexTranscript, claudeTranscript, piTranscript, cursorTranscript];
