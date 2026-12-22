import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, isAbsolute, join, resolve } from 'node:path';
import { isRecord as isObj, type JsonValue } from '@deepbuild/contracts';

export interface Reference { kind: 'program' | 'recording' | 'implementation'; handle: string; name: string; command: string; runs: string | null; file: string | null }
interface Clause { command: string; to: string; scope: string }
export interface Exchange { request: JsonValue; answer: JsonValue }
interface Reading { clause: Clause; folder: string; head: string; git(...args: string[]): Promise<string>; keep(bytes: Uint8Array, source: string): Promise<string> }

export const REFERENCE_FORM = "Name the reference as matching <command> to <reference>, with quotes around a side that holds a space, such as matching 'node bin/slug.mjs' to 'node ~/legacy/slug.mjs'. A command is a Node program and its plain arguments, with no shell; the reference may also be a .jsonl file of recorded requests with their answers, or a commit, branch or tag of this repo.";
const SIDE = String.raw`(?:'([^']*)'|"([^"]*)"|([^\s'",;]*[^\s'",;.]))`;
const CLAUSE = new RegExp(String.raw`,?\s*\bmatching\s+${SIDE}\s+to\s+${SIDE}`, 'i');
const SHELL = /[|&;<>()$`"'\\*?[\]{}!\n]|^\w+=/;
const ON_NODE = ['node', 'npm', 'npx'];

export const textOf = (value: JsonValue): string => (typeof value === 'string' ? value : JSON.stringify(value));
const atHome = (word: string): string => (word.startsWith('~/') ? join(homedir(), word.slice(2)) : word);
export const argvOf = (command: string): string[] => command.split(/\s+/).map(atHome);
const isFile = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isFile() === true;

export function clauseOf(words: string): Clause | undefined {
  const m = CLAUSE.exec(words);
  if (!m) return undefined;
  return { command: (m[1] ?? m[2] ?? m[3]!).trim(), to: (m[4] ?? m[5] ?? m[6]!).trim(), scope: words.slice(0, m.index) + words.slice(m.index + m[0].length) };
}

export function exchangesIn(bytes: Uint8Array): Exchange[] | string {
  const out: Exchange[] = [];
  for (const [i, line] of Buffer.from(bytes).toString('utf8').split('\n').entries()) {
    if (!line.trim()) continue;
    let read: unknown;
    try { read = JSON.parse(line); } catch { read = undefined; }
    if (!isObj(read) || read.request === undefined || read.answer === undefined) return `holds no recorded request on line ${i + 1}: each line is {"request": …, "answer": …}.`;
    out.push({ request: read.request as JsonValue, answer: typeof read.answer === 'string' ? read.answer.replace(/\n$/, '') : read.answer as JsonValue });
  }
  return out.length ? out : 'holds no recorded request.';
}

export async function referenceOf(o: Reading): Promise<Reference | string> {
  const { command, to } = o.clause;
  if (!command || !to || SHELL.test(command) || SHELL.test(to)) return REFERENCE_FORM;
  if (/(^|\s)~/.test(command)) return `${command} names a file under your home folder, and the result answers from a checkout of the repo. ${REFERENCE_FORM}`;
  const named = { name: to.replaceAll(homedir(), '~'), command };
  const words = to.split(/\s+/);
  const programs = [command, ...(words.length > 1 ? [to] : [])].map((side) => side.split(/\s+/)[0]!);
  const unseen = programs.find((program) => !program.includes('/') && !ON_NODE.includes(program));
  if (unseen) return `${unseen} can't answer in a check: the gate counts a run only where it sees into every program the run starts, and those run on Node. To compare with a program on another runtime, record its requests and answers in a .jsonl file and name that. ${REFERENCE_FORM}`;
  if (words.length === 1 && to.endsWith('.jsonl')) {
    const path = resolve(o.folder, atHome(to));
    if (!isFile(path)) return `${to} is no file, so there is nothing to compare with. ${REFERENCE_FORM}`;
    const bytes = readFileSync(path);
    const read = exchangesIn(bytes);
    return typeof read === 'string' ? `${to} ${read}` : { kind: 'recording', handle: `ev:${await o.keep(bytes, named.name)}`, ...named, runs: null, file: null };
  }
  const outside = words.filter((word) => isAbsolute(atHome(word)) && isFile(atHome(word)));
  const [program, other] = outside.length > 1 && outside[0] === words[0] ? outside.slice(1) : outside;
  if (other) return `${to} names two files, ${program} and ${other}, and a reference program is one file. ${REFERENCE_FORM}`;
  if (program) {
    const file = basename(program);
    return { kind: 'program', handle: `ev:${await o.keep(readFileSync(atHome(program)), named.name)}`, ...named, runs: words.map((word, i) => (word !== program ? word : i ? file : `./${file}`)).join(' '), file };
  }
  const commit = words.length === 1 ? await o.git('rev-parse', '--verify', '--quiet', `${to}^{commit}`).catch(() => '') : '';
  if (commit) return { kind: 'implementation', handle: commit, ...named, runs: command, file: null };
  for (const word of o.head ? words : []) {
    if (await o.git('cat-file', '-t', `${o.head}:${word}`).then((type) => type === 'blob', () => false)) return { kind: 'implementation', handle: o.head, ...named, runs: to, file: null };
  }
  return `${to} names no program outside this repo, no recording and nothing the repo holds. ${REFERENCE_FORM}`;
}
