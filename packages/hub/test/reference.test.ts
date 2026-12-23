import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { afterAll, describe, expect, test } from 'vitest';
import { sha256Hex } from '@deepbuild/contracts';
import { clauseOf, exchangesIn, REFERENCE_FORM, referenceOf } from '../src/reference.js';

const root = mkdtempSync(join(tmpdir(), 'reference-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const repo = join(root, 'repo');
const git = async (...args: string[]): Promise<string> => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const file = (path: string, bytes: string): string => { mkdirSync(join(path, '..'), { recursive: true }); writeFileSync(path, bytes); return path; };
const legacy = file(join(root, 'old/slug.mjs'), 'console.log(1);\n');
const recorded = file(join(root, 'old/requests.jsonl'), '{"request":"a","answer":"b"}\n\n{"request":{"n":1},"answer":2}\n');
execFileSync('git', ['init', '-q', '-b', 'main', repo]);
file(join(repo, 'legacy/slug.mjs'), 'console.log(2);\n');
await git('add', '-A');
await git('commit', '-q', '-m', 'one');
await git('tag', 'v1');
const v1 = await git('rev-parse', 'HEAD');
await git('commit', '-q', '--allow-empty', '-m', 'two');
const head = await git('rev-parse', 'HEAD');
const read = (to: string, command = 'node bin/slug.mjs'): ReturnType<typeof referenceOf> => referenceOf({ clause: { command, to, scope: '' }, folder: repo, head, git, keep: async (bytes) => sha256Hex(bytes) });
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

describe('the clause that names a reference', () => {
  const word = fc.stringMatching(/^[a-z0-9~/._-]*[a-z0-9]$/);
  const side = fc.array(word, { minLength: 1, maxLength: 4 }).map((words) => words.join(' '));
  test('reads back any two commands from the words around it, and leaves those words alone', () => {
    fc.assert(fc.property(side, side, fc.constantFrom("'", '"'), fc.constantFrom('', ', two at a time', '.'), (command, to, quote, rest) => {
      expect(clauseOf(`work through #100, matching ${quote}${command}${quote} to ${quote}${to}${quote}${rest}`)).toEqual({ command, to, scope: `work through #100${rest}` });
    }));
  });
  test('a side of one word needs no quotes, and a sentence that names no two sides holds no clause', () => {
    expect(clauseOf('work through #100 matching ./slug to v1.2.')).toEqual({ command: './slug', to: 'v1.2', scope: 'work through #100.' });
    expect(clauseOf('work through #100, matching the old one')).toBeUndefined();
  });
});

describe('what a reference is', () => {
  test('a file outside the repo is a program, kept by its bytes and run under its own name', async () => {
    expect(await read(`node ${legacy} --fast`)).toEqual({ kind: 'program', handle: `ev:${sha256Hex(bytes('console.log(1);\n'))}`, name: `node ${legacy} --fast`, command: 'node bin/slug.mjs', runs: 'node slug.mjs --fast', file: 'slug.mjs' });
    expect(await read(`${process.execPath} ${legacy}`)).toMatchObject({ kind: 'program', runs: `${process.execPath} slug.mjs` });
    expect(await read(legacy)).toMatchObject({ kind: 'program', runs: './slug.mjs' });
  });
  test('a .jsonl file is a recording', async () => {
    expect(await read(recorded)).toMatchObject({ kind: 'recording', runs: null, file: null });
    expect(exchangesIn(bytes('{"request":"a","answer":"b\\n"}\n\n{"request":{"n":1},"answer":2}\n')), 'one final newline is not part of an answer').toEqual([{ request: 'a', answer: 'b' }, { request: { n: 1 }, answer: 2 }]);
  });
  test("a tag answers by the result's command at its commit, and a tracked file by its own command at the default branch's head", async () => {
    expect(await read('v1')).toEqual({ kind: 'implementation', handle: v1, name: 'v1', command: 'node bin/slug.mjs', runs: 'node bin/slug.mjs', file: null });
    expect(await read('node legacy/slug.mjs')).toMatchObject({ kind: 'implementation', handle: head, runs: 'node legacy/slug.mjs' });
  });
  test.each([
    ['nothing there', 'node nowhere.mjs'], ['a shell line', `node ${legacy} | sort`], ['a variable', `A=1 node ${legacy}`], ['two files', `node ${legacy} ${recorded}`], ['no such recording', join(root, 'none.jsonl')],
  ])('%s is refused with the form to use', async (_, to) => {
    expect(await read(to)).toContain(REFERENCE_FORM);
  });
  test.each([
    ['the result', 'python3 bin/slug.py', recorded], ['the reference', 'node bin/slug.mjs', `python3 ${legacy}`],
  ])('%s on another runtime is refused, naming its program, since the gate counts no run it starts', async (_, command, to) => {
    expect(await read(to, command)).toMatch(/^python3 can't answer in a check/);
  });
  test('a result that answers from your home folder is refused, since the result is a checkout', async () => {
    expect(await read(recorded, 'node ~/slug.mjs')).toMatch(/^node ~\/slug\.mjs names a file under your home folder/);
  });
  test('a recording with a line that is no exchange is refused, naming the line', async () => {
    expect(await read(file(join(root, 'bad.jsonl'), '{"request":"a","answer":"b"}\n{"request":"c"}\n'))).toContain('line 2');
  });
});
