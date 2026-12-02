import { spawnSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { basename, delimiter, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const NOT_FOUND = 127;
const CANNOT_RUN = 126;
const NOT_READ = 2;
const SHELLS = new Set(['sh', 'bash', 'dash']);
const NEEDS_A_WHOLE_SHELL = new Set(['for', 'while', 'until', 'do', 'done', 'case', 'esac', 'function', '{', '}', '!', '.', 'source', 'eval', 'trap', 'set', 'unset', 'read', 'shift', 'wait', 'command', 'builtin', 'alias', 'local', 'return']);
const KEYWORD = /^\s*(if|then|elif|else|fi)(?=\s|$)/;
const PROGRAM_ENDINGS = ['.exe', '.cmd', '.bat', ''];
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const BACKSLASH = String.fromCharCode(92);
const PLAIN_TO_CMD = new RegExp(`^[A-Za-z0-9_+=.,:/@${BACKSLASH}${BACKSLASH}-]+$`);
const ENDS_IN_BACKSLASHES = new RegExp(`(${BACKSLASH}${BACKSLASH}+)$`);
const ESCAPED_IN_DOUBLE_QUOTES = ['"', '$', '`', BACKSLASH];
const SELF = fileURLToPath(import.meta.url);
const NODE_OPTIONS_OF_WHAT_IT_STARTS = 'DEEP_SHELL_NODE_OPTIONS';

class NotRead extends Error { line?: string }
class Exited extends Error { constructor(readonly status: number) { super('exit'); } }

interface Step { text: string; after: '' | '&&' | '||' | ';' }
interface Token { keyword?: string; step: Step; line: string; refused?: NotRead }
type Node = { step: Step; line: string; refused?: NotRead } | { arms: { test: Node[]; then: Node[] }[]; otherwise: Node[]; step: Step; line: string };
interface Shell { cwd: string; vars: Map<string, { name: string; value: string }>; exported: Set<string>; args: string[]; status: number }

const isFile = (path: string): boolean => { try { return statSync(path).isFile(); } catch { return false; } };
const isFolder = (path: string): boolean => { try { return statSync(path).isDirectory(); } catch { return false; } };
const valueOf = (shell: Shell, name: string): string => shell.vars.get(name.toUpperCase())?.value ?? '';
const assign = (shell: Shell, name: string, value: string): void => { shell.vars.set(name.toUpperCase(), { name: shell.vars.get(name.toUpperCase())?.name ?? name, value }); };

function stepsOf(line: string): Step[] {
  const steps: Step[] = [];
  let text = '';
  let quote = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quote) {
      text += c;
      if (c === BACKSLASH && quote === '"') text += line[++i] ?? '';
      else if (c === quote) quote = '';
      continue;
    }
    if (c === "'" || c === '"') { quote = c; text += c; continue; }
    if (c === BACKSLASH) { text += c + (line[++i] ?? ''); continue; }
    if (c === '#' && (text === '' || /\s$/.test(text))) break;
    const two = line.slice(i, i + 2);
    if (two === '&&' || two === '||') { steps.push({ text, after: two }); text = ''; i++; continue; }
    if (c === ';') { steps.push({ text, after: ';' }); text = ''; continue; }
    if ('|&<>()`'.includes(c)) throw new NotRead(`\`${c}\``);
    text += c;
  }
  if (quote) throw new NotRead('a quote that runs past its line');
  steps.push({ text, after: '' });
  return steps;
}

function expanded(text: string, at: number, shell: Shell, quoted: boolean, add: (text: string) => void): number {
  const next = text[at + 1] ?? '';
  const put = (value: string, end: number): number => {
    if (!quoted && /\s/.test(value)) throw new NotRead('a variable outside quotes whose value holds a space');
    add(value);
    return end;
  };
  if (next === '(') throw new NotRead('a command in `$( )`');
  if (next === '?') return put(String(shell.status), at + 1);
  if (/[0-9]/.test(next)) return put(shell.args[Number(next)] ?? '', at + 1);
  if (next === '{') {
    const end = text.indexOf('}', at);
    const name = text.slice(at + 2, end);
    if (end < 0 || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new NotRead('a `${ }` that is more than a name');
    return put(valueOf(shell, name), end);
  }
  const name = /^[A-Za-z_][A-Za-z0-9_]*/.exec(text.slice(at + 1))?.[0];
  if (name === undefined) {
    if ('@*#!-$'.includes(next) && next) throw new NotRead(`\`$${next}\``);
    add('$');
    return at;
  }
  return put(valueOf(shell, name), at + name.length);
}

function wordsOf(text: string, shell: Shell): string[] {
  const words: string[] = [];
  let word: string | undefined;
  const add = (more: string): void => { word = (word ?? '') + more; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === "'") { const end = text.indexOf("'", i + 1); add(text.slice(i + 1, end)); i = end; continue; }
    if (c === '"') {
      add('');
      for (i++; i < text.length && text[i] !== '"'; i++) {
        if (text[i] === BACKSLASH && ESCAPED_IN_DOUBLE_QUOTES.includes(text[i + 1] ?? ' ')) add(text[++i]!);
        else if (text[i] === '$') i = expanded(text, i, shell, true, add);
        else if (text[i] === '`') throw new NotRead('a command in backquotes');
        else add(text[i]!);
      }
      continue;
    }
    if (c === BACKSLASH) { add(text[++i] ?? ''); continue; }
    if (c === '$') { i = expanded(text, i, shell, false, add); continue; }
    if (/\s/.test(c)) { if (word !== undefined) words.push(word); word = undefined; continue; }
    if (c === '[' && word === undefined && /^(\s|$)/.test(text[i + 1] ?? '')) { add(c); continue; }
    if ('*?['.includes(c)) throw new NotRead('a pattern for file names outside quotes (`*`, `?` or `[`)');
    if (c === '~' && word === undefined) throw new NotRead('`~`');
    add(c);
  }
  if (word !== undefined) words.push(word);
  return words;
}

function programAt(name: string, shell: Shell): string | undefined {
  const bases = (name.includes('/') || name.includes(BACKSLASH)) ? [resolve(shell.cwd, name)] : valueOf(shell, 'PATH').split(delimiter).filter(Boolean).map((folder) => resolve(shell.cwd, folder, name));
  for (const base of bases) for (const ending of PROGRAM_ENDINGS) if (isFile(`${base}${ending}`)) return `${base}${ending}`;
  return undefined;
}

function forCmd(argument: string, program: string): string {
  if (PLAIN_TO_CMD.test(argument)) return argument;
  if (/[%!"\r\n]/.test(argument)) throw new NotRead(`an argument cmd.exe would rewrite on its way to ${basename(program)}`);
  return `"${argument.replace(ENDS_IN_BACKSLASHES, '$1$1')}"`;
}

function interpreterOf(file: string): string[] | undefined {
  const first = readFileSync(file, 'latin1').slice(0, 200).split('\n')[0] ?? '';
  if (!first.startsWith('#!')) return undefined;
  const [program = '', ...rest] = first.slice(2).trim().split(/\s+/);
  return basename(program) === 'env' ? rest.filter((word) => !word.startsWith('-')) : [basename(program), ...rest];
}

function started(argv: string[], set: [string, string][], shell: Shell): number {
  const [name = '', ...args] = argv;
  const env: Record<string, string> = Object.fromEntries([...[...shell.vars.values()].filter((v) => shell.exported.has(v.name.toUpperCase())).map((v) => [v.name, v.value]), ...set]);
  const spawned = (file: string, given: string[], verbatim = false, withEnv = env) => spawnSync(file, given, { cwd: shell.cwd, env: withEnv, stdio: 'inherit', windowsHide: true, windowsVerbatimArguments: verbatim });
  const ended = (ran: ReturnType<typeof spawned>): number => {
    if (ran.error) { process.stderr.write(`sh: ${name}: ${ran.error.message}\n`); return CANNOT_RUN; }
    return ran.status ?? 1;
  };
  if (SHELLS.has(basename(name).replace(/\.exe$/i, ''))) {
    const options = Object.keys(env).find((key) => key.toUpperCase() === 'NODE_OPTIONS');
    const forAShell = Object.fromEntries(Object.entries(env).filter(([key]) => key !== options));
    return ended(spawned(process.execPath, [...process.execArgv, SELF, ...args], false, options === undefined ? forAShell : { ...forAShell, [NODE_OPTIONS_OF_WHAT_IT_STARTS]: env[options]! }));
  }
  const file = programAt(name, shell);
  if (file === undefined) { process.stderr.write(`sh: ${name}: not found\n`); return NOT_FOUND; }
  const ending = extname(file).toLowerCase();
  if (ending === '.cmd' || ending === '.bat') return ended(spawned(valueOf(shell, 'COMSPEC') || 'cmd.exe', ['/d', '/s', '/c', `"${[file, ...args].map((a) => forCmd(a, file)).join(' ')}"`], true));
  const interpreter = ending === '' ? interpreterOf(file) : undefined;
  if (interpreter?.length) return started([...interpreter, file, ...args], set, shell);
  return ended(spawned(file, args));
}

function tested(args: string[], shell: Shell): boolean {
  if (args[0] === '!' && args.length > 1) return !tested(args.slice(1), shell);
  const [a = '', op = '', b = ''] = args;
  const at = (): string => resolve(shell.cwd, op);
  if (args.length < 2) return a !== '';
  if (args.length === 2) {
    const unary: Record<string, () => boolean> = { '-n': () => op !== '', '-z': () => op === '', '-e': () => isFile(at()) || isFolder(at()), '-f': () => isFile(at()), '-d': () => isFolder(at()), '-s': () => isFile(at()) && statSync(at()).size > 0 };
    if (unary[a]) return unary[a]();
  }
  if (args.length === 3) {
    if (op === '=' || op === '!=') return (a === b) === (op === '=');
    const numbers: Record<string, (x: number, y: number) => boolean> = { '-eq': (x, y) => x === y, '-ne': (x, y) => x !== y, '-lt': (x, y) => x < y, '-le': (x, y) => x <= y, '-gt': (x, y) => x > y, '-ge': (x, y) => x >= y };
    if (numbers[op] && /^-?\d+$/.test(a) && /^-?\d+$/.test(b)) return numbers[op](Number(a), Number(b));
  }
  throw new NotRead(`the test \`${args.join(' ')}\``);
}

function ran(text: string, shell: Shell): number {
  const words = wordsOf(text, shell);
  const set: [string, string][] = [];
  while (words.length && ASSIGNMENT.test(words[0]!)) { const word = words.shift()!; set.push([word.slice(0, word.indexOf('=')), word.slice(word.indexOf('=') + 1)]); }
  const [name, ...args] = words;
  if (name === undefined) { for (const [key, value] of set) assign(shell, key, value); return 0; }
  if (NEEDS_A_WHOLE_SHELL.has(name)) throw new NotRead(`\`${name}\``);
  if (name === 'test' || name === '[') {
    if (name === '[' && args.pop() !== ']') throw new NotRead('a `[` with no `]`');
    return tested(args, shell) ? 0 : 1;
  }
  if (name === ':' || name === 'true') return 0;
  if (name === 'false') return 1;
  if (name === 'echo') { process.stdout.write(`${args.join(' ')}\n`); return 0; }
  if (name === 'exit') throw new Exited(args.length ? Number(args[0]) & 255 : shell.status);
  if (name === 'exec') throw new Exited(started(args, set, shell));
  if (name === 'cd') {
    const to = resolve(shell.cwd, args[0] ?? (valueOf(shell, 'HOME') || valueOf(shell, 'USERPROFILE')));
    if (!isFolder(to)) { process.stderr.write(`sh: cd: ${args[0] ?? ''}: No such file or directory\n`); return 1; }
    shell.cwd = to;
    return 0;
  }
  if (name === 'export') {
    for (const arg of args) {
      const key = arg.includes('=') ? arg.slice(0, arg.indexOf('=')) : arg;
      if (arg.includes('=')) assign(shell, key, arg.slice(arg.indexOf('=') + 1));
      shell.exported.add(key.toUpperCase());
    }
    return 0;
  }
  return started(words, set, shell);
}

function read(text: string, args: string[]): number {
  const shell: Shell = { cwd: process.cwd(), vars: new Map(), exported: new Set(), args, status: 0 };
  for (const [name, value] of Object.entries(process.env)) if (value !== undefined && name !== NODE_OPTIONS_OF_WHAT_IT_STARTS) { assign(shell, name, value); shell.exported.add(name.toUpperCase()); }
  const options = process.env[NODE_OPTIONS_OF_WHAT_IT_STARTS];
  if (options !== undefined) { assign(shell, 'NODE_OPTIONS', options); shell.exported.add('NODE_OPTIONS'); }
  try {
    exec(blockOf(tokensOf(text), []), shell);
  } catch (error) {
    if (error instanceof Exited) return error.status;
    if (!(error instanceof NotRead)) throw error;
    process.stderr.write(`sh: DeepBuild's reader of shell lines on Windows doesn't run ${error.message}: ${(error.line ?? '').trim()}\n`);
    return NOT_READ;
  }
  return shell.status;
}

function tokensOf(text: string): Token[] {
  return text.replace(/\r\n/g, '\n').split(`${BACKSLASH}\n`).join('').split('\n').flatMap((line): Token[] => {
    try {
      const peeled = (step: Step): Token[] => {
        const keyword = KEYWORD.exec(step.text)?.[1];
        if (!keyword) return [{ step, line }];
        const rest = { text: step.text.replace(KEYWORD, ''), after: step.after };
        return [{ keyword, step: { text: '', after: keyword === 'fi' ? step.after : '' }, line }, ...(rest.text.trim() ? peeled(rest) : [])];
      };
      return stepsOf(line).flatMap(peeled);
    } catch (error) {
      if (!(error instanceof NotRead)) throw error;
      return [{ step: { text: '', after: '' }, line, refused: error }];
    }
  });
}

function closing(tokens: Token[], words: readonly string[], line: string): Token {
  const next = tokens.shift();
  if (next?.keyword && words.includes(next.keyword)) return next;
  throw Object.assign(new NotRead(`an \`if\` with no \`${words.join('`, `')}\` where it ends`), { line });
}

function blockOf(tokens: Token[], ends: readonly string[]): Node[] {
  const nodes: Node[] = [];
  while (tokens.length && !ends.includes(tokens[0]!.keyword ?? '')) {
    const token = tokens.shift()!;
    if (token.keyword && token.keyword !== 'if') throw Object.assign(new NotRead(`\`${token.keyword}\` outside an \`if\``), { line: token.line });
    if (!token.keyword) { nodes.push(token); continue; }
    const arms: { test: Node[]; then: Node[] }[] = [];
    let word = 'if';
    let end = token;
    while (word === 'if' || word === 'elif') {
      const test = blockOf(tokens, ['then']);
      closing(tokens, ['then'], token.line);
      arms.push({ test, then: blockOf(tokens, ['elif', 'else', 'fi']) });
      end = closing(tokens, ['elif', 'else', 'fi'], token.line);
      word = end.keyword!;
    }
    const otherwise = word === 'else' ? blockOf(tokens, ['fi']) : [];
    if (word === 'else') end = closing(tokens, ['fi'], token.line);
    nodes.push({ arms, otherwise, step: end.step, line: token.line });
  }
  return nodes;
}

function exec(nodes: readonly Node[], shell: Shell): void {
  let skip = false;
  for (const node of nodes) {
    if (!skip) {
      try {
        if ('arms' in node) {
          const arm = node.arms.find((a) => { exec(a.test, shell); return shell.status === 0; });
          if (arm) exec(arm.then, shell);
          else if (node.otherwise.length) exec(node.otherwise, shell);
          else shell.status = 0;
        } else if (node.refused) throw node.refused;
        else if (node.step.text.trim()) shell.status = ran(node.step.text, shell);
      } catch (error) {
        if (error instanceof NotRead) error.line ??= node.line;
        throw error;
      }
    }
    skip = node.step.after === '&&' ? shell.status !== 0 : node.step.after === '||' ? shell.status === 0 : false;
  }
}

const [first = '', ...rest] = process.argv.slice(2);
try {
  process.exitCode = first === '-c' ? read(rest[0] ?? '', ['sh', ...rest.slice(1)]) : read(readFileSync(first, 'utf8'), [first, ...rest]);
} catch (error) {
  process.stderr.write(`sh: ${first}: ${(error as Error).message}\n`);
  process.exitCode = NOT_FOUND;
}
