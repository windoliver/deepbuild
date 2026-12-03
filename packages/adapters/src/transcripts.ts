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
const NETWORK = new Set(['curl', 'wget', 'gh', 'glab', 'hub', 'http', 'https', 'xh', 'aria2c', 'lynx', 'w3m', 'ssh', 'scp', 'sftp', 'rsync', 'nc', 'ncat', 'netcat', 'socat', 'telnet', 'ftp', 'tftp', 'dig', 'nslookup', 'whois', 'ping', 'hg', 'svn', 'aws', 'gsutil', 'gcloud', 'az', 'Invoke-WebRequest', 'Invoke-RestMethod', 'iwr', 'irm']);
const READS = new Set(['cat', 'head', 'tail', 'less', 'more', 'sed', 'awk', 'jq', 'bat', 'nl', 'tac', 'strings', 'xxd', 'od', 'grep', 'rg', 'cut', 'sort', 'diff', 'cp', 'base64', 'hexdump', 'zcat', 'bzcat', 'xzcat', 'paste', 'uniq', 'comm', 'fold', 'rev', 'ln', 'wc', 'ls', 'tree', 'file', 'stat', 'source', '.', 'python', 'python3', 'node', 'ruby', 'perl']);
const WRAPPERS = new Set(['sudo', 'doas', 'env', 'exec', 'time', 'nohup', 'xargs', 'command', 'timeout', 'nice', 'ionice', 'taskset', 'chroot', 'unshare', 'nsenter', 'setsid', 'flock', 'stdbuf', 'watch', 'busybox', 'find', 'npx', 'pnpx', 'bunx', 'uv', 'strace', 'ltrace', 'builtin', 'parallel', 'docker', 'podman', 'kubectl', 'do', 'then', 'else', 'elif', 'if', 'while', 'until', '!']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish', 'su', 'script']);
const PACKAGE_VIEWS = new Set(['view', 'info', 'show', 'v', 'search', 'docs', 'repo']);
const GIT_REMOTE = new Set(['clone', 'fetch', 'pull', 'ls-remote', 'remote', 'submodule', '--remote']);
const STANDARD_STREAMS = /^\/dev\/(?:null|stdin|stdout|stderr|fd\/\d+)$/;
const SCRIPT_FETCH = /\b(?:fetch|urlopen|urlretrieve)\s*\(|\b(?:urllib\.request|urllib2|requests\.(?:get|post|put|head|request|Session)|httpx\.|aiohttp\.|axios[.(]|http\.client|https?\.(?:get|request)\s*\(|net\.connect\s*\(|socket\.create_connection|new\s+WebSocket\b|XMLHttpRequest|open-uri|URI\.open|Net::HTTP)|LWP::|\bimport\s*\(\s*['"](?:node:)?(?:https?|net)['"]|\brequire\s*\(\s*['"](?:node:)?(?:https?|net)['"]|\bimport\s+requests\b|\bfrom\s+requests\s+import\b|\/dev\/(?:tcp|udp)\/|\bchdir\b/;
const SUBSTITUTED = '\0';
const MOVES = new Set(['cd', 'pushd', 'popd']);
const SEPARATORS = new Set(['\n', ';', '(', ')']);
const CHDIR = /\b(?:CDPATH|cdable_vars)\b/;
const CHANGES_DIRECTORY = /(?:^|[^\w-])(?:cd|pushd)\b/;
const CASE = /(?:^|[^\w-])case\b/;
const SUBDIR = /^\$(?:PWD|\{PWD\})(?=\/|$)/;
const named = (word: string): string => word.slice(word.lastIndexOf('/') + 1);
const inside = (path: string, cwd: string): boolean => `${posix.normalize(path)}/`.startsWith(`${posix.normalize(cwd).replace(/\/+$/, '')}/`);
const ANSI_C: Record<string, string> = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', e: '\x1b', E: '\x1b', f: '\f', v: '\v' };
const ansiC = (text: string): string => text.replace(/\\(x[0-9a-fA-F]{1,2}|u[0-9a-fA-F]{1,4}|U[0-9a-fA-F]{1,8}|[0-7]{1,3}|.)/g, (_, e: string) =>
  /^[xuU]/.test(e) ? String.fromCodePoint(Math.min(parseInt(e.slice(1), 16), 0xfffd)) : /^[0-7]/.test(e) ? String.fromCharCode(parseInt(e, 8)) : ANSI_C[e] ?? e);
type Lines = Map<string, [number, number][]>;
function linesOf(command: string): Lines {
  const lines: Lines = new Map();
  for (let at = command.indexOf('\n'); at !== -1;) {
    const next = command.indexOf('\n', at + 1), to = next === -1 ? command.length : next;
    if (to - at <= 81) { const key = command.slice(at + 1, to).trim(); const ends = lines.get(key); if (ends) ends.push([at, to]); else lines.set(key, [[at, to]]); }
    at = next;
  }
  return lines;
}
function heredoc(command: string, at: number, lastLine: number, lines: () => Lines): { tag: number; from: number; to: number; expands: boolean } | undefined {
  const tag = at > lastLine ? null : /^<<-?[ \t]*(?:'([^'\n]+)'|"([^"\n]+)"|([A-Za-z_][A-Za-z0-9_]*))/.exec(command.slice(at, at + 80));
  if (!tag) return undefined;
  const from = command.indexOf('\n', at), ends = from === -1 ? undefined : lines().get(tag[1] ?? tag[2] ?? tag[3]!);
  if (!ends) return undefined;
  let low = 0, high = ends.length;
  while (low < high) { const mid = (low + high) >> 1; if (ends[mid]![0] < from + 1) low = mid + 1; else high = mid; }
  return low < ends.length ? { tag: tag[0].length, from, to: ends[low]![1], expands: tag[3] !== undefined } : undefined;
}
function closing(command: string, at: number, mark: string): number {
  if (mark === '`') { const end = command.indexOf('`', at); return end === -1 ? command.length : end; }
  let depth = 1;
  for (let i = at; i < command.length; i++) {
    const ch = command[i];
    if (ch === '\\') i++;
    else if (ch === "'") { const end = command.indexOf("'", i + 1); if (end === -1) return command.length; i = end; }
    else if (ch === '"') { for (i++; i < command.length && command[i] !== '"'; i++) if (command[i] === '\\') i++; }
    else if (ch === '(') depth++;
    else if (ch === ')' && --depth === 0) return i;
  }
  return command.length;
}
function substitutions(text: string, onTail: (tail: string) => void): string[] {
  const found: string[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === '`' || (text[i] === '$' && text[i + 1] === '(')) {
      const from = text[i] === '`' ? i + 1 : i + 2, end = closing(text, from, text[i] === '`' ? '`' : ')');
      const sub = text.slice(from, end);
      if (CASE.test(sub)) { onTail(text.slice(from)); break; }
      found.push(sub); i = end;
    }
  }
  return found;
}
interface Segment { words: string[]; inner: string[]; bodies: string[]; fed: boolean }
function segments(command: string): { parts: Segment[]; tail: string | undefined } {
  const out: Segment[] = [];
  let words: string[] = [], inner: string[] = [], bodies: string[] = [], word = '', open = false, quote = '', fed = false, skipFrom = -1, skipTo = -1, body: ReturnType<typeof heredoc>;
  let index: Lines | undefined, tail: string | undefined;
  const substitution = (from: number, end: number): string => { const sub = command.slice(from, end); if (tail !== undefined) return ''; if (!CASE.test(sub)) return sub; tail = command.slice(from); return ''; };
  const lastLine = command.lastIndexOf('\n');
  const lines = (): Lines => (index ??= linesOf(command));
  const endWord = (): void => { if (open) words.push(word); word = ''; open = false; };
  const endSegment = (feeds = false): void => { endWord(); if (words.length || inner.length) out.push({ words, inner, bodies, fed }); words = []; inner = []; bodies = []; fed = feeds; };
  for (let i = 0; i < command.length; i++) {
    if (i === skipFrom) { endSegment(); i = skipTo; skipFrom = -1; continue; }
    const ch = command[i]!, next = command[i + 1];
    if (quote) {
      if (ch === quote) quote = '';
      else if (quote === '"' && (ch === '`' || (ch === '$' && next === '('))) {
        const from = ch === '`' ? i + 1 : i + 2, end = closing(command, from, ch === '`' ? '`' : ')');
        const sub = substitution(from, end); if (sub) inner.push(sub); word += SUBSTITUTED; i = end;
      } else if (ch === '\\' && quote === '"' && i + 1 < command.length) word += command[++i];
      else word += ch;
    } else if (ch === '"' || ch === "'") { quote = ch; open = true; }
    else if (ch === '$' && next === "'") {
      let end = i + 2;
      while (end < command.length && command[end] !== "'") end += command[end] === '\\' ? 2 : 1;
      word += ansiC(command.slice(i + 2, end)); open = true; i = end;
    } else if (ch === '\\') { if (next !== undefined && next !== '\n') { word += command[++i]; open = true; } else i++; }
    else if (ch === '#' && !open) { const end = command.indexOf('\n', i); i = (end === -1 ? command.length : end) - 1; }
    else if ((ch === '$' && next === '(' && command[i + 2] === '(') || (ch === '(' && next === '(' && !open)) {
      const from = ch === '$' ? i + 3 : i + 2, end = closing(command, from, ')');
      inner.push(command.slice(from, end)); word += SUBSTITUTED; open = true; i = command[end + 1] === ')' ? end + 1 : end;
    } else if (ch === '<' && next === '<' && command[i + 2] !== '<' && skipFrom === -1 && (body = heredoc(command, i, lastLine, lines))) {
      endWord(); const text = command.slice(body.from + 1, body.to); bodies.push(text); if (body.expands) inner.push(...substitutions(text, (rest) => { tail ??= rest; }));
      skipFrom = body.from; skipTo = body.to; i += body.tag - 1;
    } else if (ch === '<' && next !== '(') {
      endWord(); let to = i + 1;
      while (to < command.length && '<>&-'.includes(command[to]!)) to++;
      words.push(command.slice(i, to)); i = to - 1;
    } else if (ch === '|') { if (next === '|') { i++; endSegment(); } else { if (next === '&') i++; endSegment(true); } }
    else if (SEPARATORS.has(ch) || ((ch === '{' || ch === '}') && !open && (next === undefined || /\s/.test(next) || ch === '}'))) endSegment();
    else if (ch === '&') { if (next === '>' || command[i - 1] === '>') { word += ch; open = true; } else endSegment(); }
    else if (ch === '`' || (ch === '$' && next === '(')) {
      const from = ch === '`' ? i + 1 : i + 2, end = closing(command, from, ch === '`' ? '`' : ')');
      const sub = substitution(from, end); if (sub) inner.push(sub); word += SUBSTITUTED; open = true; i = end;
    }
    else if (/\s/.test(ch)) endWord();
    else { word += ch; open = true; }
  }
  endSegment();
  return { parts: out, tail };
}
const isFlag = (word: string): boolean => /^-[A-Za-z]*$/.test(word);
const braced = (word: string): string[] => (word.length > 2 && word.startsWith('{') && word.endsWith('}') && word.includes(',') && !/[{}]/.test(word.slice(1, -1)) ? word.slice(1, -1).split(',') : [word]);
const pathOf = (word: string, cwd: string, moved: boolean): string | undefined => {
  const path = word.replace(/^(?:\d*<|-{1,2}[A-Za-z][A-Za-z-]*=?(?=\/))/, '');
  if (SUBDIR.test(path)) return moved ? '/' : posix.resolve(cwd, `.${path.replace(SUBDIR, '')}`);
  if (path.startsWith('~') || /^\$\{?(?:HOME|PWD|OLDPWD)\b/.test(path)) return '/';
  if (path.startsWith('/')) return /[{}]/.test(path) && /(?:^|[/,{])\.\.(?:[/,}]|$)/.test(path) ? '/' : path;
  return !/(?:^|\/)\.\.(?:\/|$)/.test(path) ? undefined : moved ? '/' : posix.resolve(cwd, path);
};
function moves(words: string[], at: number, cwd: string): 'outside' | 'inside' | undefined {
  if (!MOVES.has(named(words[at] ?? ''))) return undefined;
  if (words[at] === 'popd') return 'inside';
  const to = words.slice(at + 1).find((w) => !w.startsWith('-'));
  if (to === undefined || /[$~\0]/.test(to)) return 'outside';
  return inside(to.startsWith('/') ? to : posix.resolve(cwd, to), cwd) ? 'inside' : 'outside';
}
function splitString(words: string[]): string | undefined {
  for (let k = 0; k < words.length; k++) {
    const w = words[k]!, attached = /^-[A-Za-z]*S(.+)$/.exec(w)?.[1] ?? /^--split-string=(.*)$/s.exec(w)?.[1];
    if (attached !== undefined) return [attached, ...words.slice(k + 1)].join(' ');
    if (/^-[A-Za-z]*S$/.test(w) || w === '--split-string') return words.slice(k + 1).join(' ');
  }
  return undefined;
}
function reachesOut(command: string, cwd: unknown, depth = 0, moved = false): boolean {
  if (depth > 4) return true;
  if (SCRIPT_FETCH.test(command) || (CHDIR.test(command) && CHANGES_DIRECTORY.test(command))) return true;
  const { parts, tail } = segments(command);
  if (tail !== undefined && reachesOut(tail, cwd, Math.max(depth + 1, 4), moved)) return true;
  const prepared = parts.map(({ words: all }) => {
    const words = all.filter((w) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(w)).flatMap((w) => w.split(/\$\{?IFS\}?/)).filter((w) => w !== '').flatMap(braced);
    let at = 0;
    while (at < words.length && (WRAPPERS.has(named(words[at]!)) || words[at] === 'eval')) at++;
    return { all, words, at };
  });
  if (typeof cwd === 'string') {
    const steps = prepared.map(({ words, at }) => moves(words, at, cwd));
    if (steps.includes('outside')) return true;
    moved ||= steps.includes('inside');
  }
  return parts.some(({ inner, bodies, fed }, n) => {
    const { all, words, at } = prepared[n]!;
    if (inner.some((sub) => reachesOut(sub, cwd, depth + 1, moved))) return true;
    const word = words[at];
    if (word !== undefined && (word.includes(SUBSTITUTED) || (word.startsWith('$') && !/^\$(?:PWD|\{PWD\})\/[^$`\0]*$/.test(word)))) return true;
    if (at > 0 && words[at - 1] === 'eval') return reachesOut([...words.slice(at), ...bodies].join('\n'), cwd, depth + 1, moved);
    const names = words.slice(at).map(named);
    const head = names[0];
    if (head === undefined || MOVES.has(head)) return false;
    const runs = (set: Set<string>): boolean => (at > 0 ? names.some((n) => set.has(n)) : set.has(head));
    if (runs(NETWORK)) return true;
    const after = words.slice(at + 1);
    if (['npm', 'pnpm', 'yarn'].includes(head) && after.some((w) => PACKAGE_VIEWS.has(w))) return true;
    if (head === 'git' && after.some((w) => GIT_REMOTE.has(w) || w.startsWith('--remote='))) return true;
    if (head === 'cargo' && after.some((w) => w === 'search' || w === 'info')) return true;
    if (head === 'openssl' && after.includes('s_client')) return true;
    const split = words.slice(0, at).includes('env') ? splitString(words.slice(words.indexOf('env') + 1)) : undefined;
    if (split !== undefined && reachesOut(split, cwd, depth + 1, moved)) return true;
    const shell = at > 0 ? names.findIndex((n) => SHELLS.has(n)) : SHELLS.has(head) ? 0 : -1;
    if (shell !== -1) {
      const flag = words.findIndex((w, k) => k > at + shell && isFlag(w) && w.includes('c'));
      const script = flag === -1 ? undefined : words.slice(flag + 1).find((w) => !w.startsWith('-'));
      const fedIn = words.flatMap((w, k) => (w === '<<<' && k + 1 < words.length ? [words[k + 1]!] : w.startsWith('<<<') && w.length > 3 ? [w.slice(3)] : []));
      if ([...(script === undefined ? [] : [script]), ...bodies, ...fedIn].some((text) => reachesOut(text, cwd, depth + 1, moved))) return true;
      if (fed && script === undefined && !words.slice(at + shell + 1).some((w) => !w.startsWith('-'))) return true;
    }
    if (typeof cwd !== 'string') return false;
    const outside = (w: string): boolean => { const path = pathOf(w, cwd, moved); return path !== undefined && !STANDARD_STREAMS.test(path) && !inside(path, cwd); };
    const located = (w: string): boolean => outside(w) || (!w.startsWith('/') && moved);
    if (['make', 'tar'].includes(head) && words.some((w, k) => (['-C', '--directory'].includes(words[k - 1]!) && located(w)) || (/^-C./.test(w) && located(w.slice(2))) || (/^--directory=/.test(w) && located(w.slice(12))))) return true;
    if (head === 'git' && (all.some((w) => /^GIT_(?:DIR|WORK_TREE)=/.test(w) && located(w.replace(/^[A-Z_]+=/, ''))) || words.some((w, k) => (['-C', '--git-dir', '--work-tree'].includes(words[k - 1]!) && located(w)) || (/^--(?:git-dir|work-tree)=/.test(w) && located(w.replace(/^--[a-z-]+=/, '')))))) return true;
    if (words.some((w, k) => k > 0 && /^\d*<[<>&-]*$/.test(words[k - 1]!) && words[k - 1] !== '<<<' && outside(w))) return true;
    return runs(READS) && words.slice(at).some((w, k, rest) => !/^(?:\d*|&)>>?$/.test(rest[k - 1] ?? '') && !/^(?:\d*|&)>/.test(w) && outside(w));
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

const shellQuoted = (arg: string): string => (/^[A-Za-z0-9_./=:,+@%-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`);
function codexCommand(p: Obj): string | undefined {
  let args: unknown = p.arguments;
  if (typeof args === 'string') { try { args = JSON.parse(args); } catch { return undefined; } }
  if (isObj(args)) {
    const c = args.cmd ?? args.command;
    return typeof c === 'string' ? c : Array.isArray(c) ? c.filter((x) => typeof x === 'string').map(shellQuoted).join(' ') : undefined;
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
