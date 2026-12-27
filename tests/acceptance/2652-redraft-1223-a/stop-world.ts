import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { expect } from 'vitest';
import { FLAG, NODE, allEvents, answer, childEnv, control, decision, makeWorld, req, run, settle, shown, startHub, trustRepo, type Line, type Ran, type World } from '../322/helpers.ts';
import { begin, draftOf, heldReply, lockOf, openedTask, stopNow, unsettled, type Shop } from '../322-redraft-a/world.ts';
import { built } from './heap-world.ts';

const APPROVAL_MS = 120_000;
const SPEC_FILE = '.deepbuild/done.yaml';
const UNAPPROVED = 'lint';
const FLAG_CHECK = '.deepbuild/checks/says-rejects.sh';
const FLAG_TEST = '.deepbuild/checks/says-rejects.test.js';
const PRINT = 'tests/print.js';
const SHOWN = 2_000;

interface Prints { check: string; letter: string; stderr: number; stdout: number }
const RUNS: Record<string, Prints> = {
  '100 characters': { check: 'prints-100', letter: 'a', stderr: 40, stdout: 60 },
  '2,000 characters': { check: 'prints-2000', letter: 'b', stderr: 0, stdout: 2_000 },
  '2,001 characters': { check: 'prints-2001', letter: 'c', stderr: 0, stdout: 2_001 },
  '8 MB': { check: 'prints-8-mb', letter: 'd', stderr: 7_999_500, stdout: 500 },
};
const argsOf = (r: Prints): string[] => [PRINT, r.letter, String(r.stderr), String(r.stdout)];

const FILES: Record<string, string> = {
  [PRINT]: `const { rejectsExpired } = require('../src/auth.js');
const [, , letter, stderr, stdout] = process.argv;
const words = (first, length) => (length ? Array.from({ length: Math.ceil(length / 10) }, (_, n) => first + String(n).padStart(8, '0') + '\\n').join('').slice(0, length - 1) + '#' : '');
if (rejectsExpired) {
  process.stderr.write(words(letter, Number(stderr)));
  process.stdout.write(words(letter.toUpperCase(), Number(stdout)));
  process.exitCode = 1;
}
`,
  [FLAG_CHECK]: `#!/bin/sh\nnode --test ${FLAG_TEST}\n`,
  [FLAG_TEST]: `const test = require('node:test');
const assert = require('node:assert');
const auth = require('../../src/auth.js');
test('the exported flag says expired tokens are rejected', () => {
  assert.strictEqual(auth.rejectsExpired, true);
});
`,
};

const CHECKS = Object.values(RUNS).map((r) => r.check);
const SPEC = ['claims:', '  done:', `    checks: [${[UNAPPROVED, ...CHECKS].join(', ')}]`, 'checks:', `  ${UNAPPROVED}: { type: command, run: "node -e 0" }`, ...Object.values(RUNS).map((r) => `  ${r.check}: { type: command, run: "node ${argsOf(r).join(' ')}" }`), ''].join('\n');

async function approveSpec({ w, hub }: Shop): Promise<void> {
  const words = `stop checking ${UNAPPROVED} in ${basename(w.repo)}`;
  let said: Line;
  try {
    said = await control(hub, 'box.say', { words, repo: w.repo }, APPROVAL_MS);
  } catch (error) {
    throw unsettled(`the box must take "${words}": ${error instanceof Error ? error.message : String(error)}`);
  }
  const card = (await allEvents(hub)).find((e) => e.kind === 'ask.created' && `ask:${e.id}` === said.ask);
  if (!card) throw Error(`BLOCKED: the box must answer "${words}" with a proposed change's ask: ${JSON.stringify(said)}`);
  const answered = await answer(w, card, 'apply');
  if (answered.code !== 0) throw Error(`BLOCKED: the approval of "${words}" must be taken: ${shown(answered)}`);
  const spec = (): string => readFileSync(join(w.repo, SPEC_FILE), 'utf8');
  const approved = (): boolean => /checks: \[([^\]]*)\]/.exec(spec())?.[1]?.split(',').map((name) => name.trim()).join() === CHECKS.join();
  await settle(hub, approved, APPROVAL_MS);
  if (!approved()) throw unsettled(`the approved spec must be written without ${UNAPPROVED}: ${spec()}; hub ${hub.stderr().slice(-600)}`);
}

async function printedBy(w: World, name: string, r: Prints): Promise<Ran> {
  const ran = await run(NODE, argsOf(r), { cwd: w.repo, env: childEnv(w.home) });
  if (ran.code !== 1 || ran.stderr.length !== r.stderr || ran.stdout.length !== r.stdout) throw Error(`BLOCKED: ${r.check} must print ${name} and fail: ${ran.stderr.length} on standard error, ${ran.stdout.length} on standard output, ${shown(ran)}`);
  return ran;
}

const lastOf = ({ stderr, stdout }: Ran): string[] => ['', '\n'].map((between) => [stderr, stdout].filter(Boolean).join(between).slice(-SHOWN));
const shownFrom = (text: string, letter: string): string =>
  (text.match(new RegExp(`[${letter}${letter.toUpperCase()}\\d#\\n]+`, 'g')) ?? []).map((part) => part.trim()).reduce((longest, part) => (part.length > longest.length ? part : longest), '');

export async function sendBackShowsEachRunsLast2000(plant?: string): Promise<void> {
  built();
  const definition = draftOf([req('R1', 'The middleware says it rejects expired tokens', { check: FLAG_CHECK, asserts: [`${FLAG_TEST}:5`] })]);
  const w = makeWorld({ drafts: [definition], spec: SPEC, files: FILES });
  await trustRepo(w);
  const shop: Shop = { w, hub: await startHub(w, { plant }) };
  await approveSpec(shop);
  const s = await begin(shop);
  const task = await openedTask(shop, s);
  await lockOf(shop, task);
  await s.edit(FLAG.file, FLAG.from, FLAG.to);

  const { reply } = await stopNow(shop, s, task);
  const text = heldReply(reply);
  const unnamed = CHECKS.filter((check) => !text.includes(check));
  if (decision(reply) !== 'deny' || unnamed.length) throw unsettled(`the stop must be sent back on every check that prints, and ${unnamed.join(', ') || 'none'} went unnamed: ${shown(reply)}`);

  const wrong: string[] = [];
  for (const [name, r] of Object.entries(RUNS)) {
    const got = shownFrom(text, r.letter);
    if (!lastOf(await printedBy(w, name, r)).includes(got)) wrong.push(`the run that printed ${name} shows ${got.length} characters, ${JSON.stringify(got.slice(0, 24))} to ${JSON.stringify(got.slice(-24))}`);
  }
  expect(wrong, `a failing check must show the last 2,000 characters its run printed, standard error before standard output: ${wrong.join('; ')}`).toEqual([]);
}
