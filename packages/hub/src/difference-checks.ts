import type { JsonValue } from '@deepbuild/contracts';
import { textOf, type Exchange } from './reference.js';

const READ = `const read = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};
`;

export const shorten = (text: string, most: number): string => (text.length > most ? `${text.slice(0, most - 1).replace(/\p{Surrogate}$/u, '')}…` : text);
export const quoted = (value: JsonValue): string => shorten(JSON.stringify(value), 160);

export const checkText = ({ request, answer }: Exchange, argv: string[]): string => `import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const request = ${JSON.stringify(textOf(request))};
const answer = ${JSON.stringify(answer)};
const [program, ...args] = JSON.parse(process.env.DEEP_REFERENCE ?? ${JSON.stringify(JSON.stringify(argv))});
${typeof answer === 'string' ? '' : READ}
test(${JSON.stringify(`answers ${quoted(request)} as the reference does`)}, () => {
  const run = spawnSync(program, args, { input: request, encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL' });
  const said = (run.stdout ?? '').replace(/\\n$/, '');
  assert.deepEqual({ answer: ${typeof answer === 'string' ? 'said' : 'read(said)'}, status: run.status }, { answer, status: 0 });
});
`;

export function theCheck(check: string, bytes: Uint8Array): string {
  const text = Buffer.from(bytes).toString('utf8');
  const fence = '`'.repeat(1 + Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length)));
  return `The gate runs these approved bytes as \`${check}\`. Leave that file out of your change: a copy that differs in one byte makes it INVALID.\n\n${fence}js\n${text}${fence}\n`;
}

export const COMPARE = `import { spawn } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isDeepStrictEqual } from 'node:util';

const given = new URL('compare.json', import.meta.url);
const { argv: [program, ...args], requests, answers } = JSON.parse(readFileSync(given, 'utf8'));
rmSync(given);

const ask = (request) => new Promise((done) => {
  const child = spawn(program, args, { stdio: ['pipe', 'pipe', 'ignore'], timeout: 60_000, killSignal: 'SIGKILL' });
  const chunks = [];
  child.stdout.on('data', (chunk) => chunks.push(chunk));
  child.stdin.on('error', () => undefined);
  child.on('error', () => done({ said: '', status: null }));
  child.on('close', (status) => done({ said: Buffer.concat(chunks).toString('utf8').replace(/\\n$/, ''), status }));
  child.stdin.end(request);
});
const same = ({ said, status }, answer) => {
  if (status !== 0) return false;
  if (typeof answer === 'string') return said === answer;
  try {
    return isDeepStrictEqual(JSON.parse(said), answer);
  } catch {
    return false;
  }
};

const got = [];
let next = 0;
const work = async () => {
  for (let i = next++; i < requests.length; i = next++) got[i] = await ask(requests[i]);
};
await Promise.all(Array.from({ length: Math.max(1, Math.floor(availableParallelism() / 2)) }, work));
console.log(JSON.stringify(answers ? { compared: got.length, differ: got.flatMap((g, i) => (same(g, answers[i]) ? [] : [i])) } : { answered: got }));
`;

export const PLAYER = `import { readFileSync } from 'node:fs';

const request = readFileSync(0, 'utf8');
const text = (value) => (typeof value === 'string' ? value : JSON.stringify(value));
const held = readFileSync(new URL('recording.jsonl', import.meta.url), 'utf8').split('\\n').filter((line) => line.trim()).map((line) => JSON.parse(line)).find((each) => text(each.request) === request);
if (!held) process.exit(1);
process.stdout.write(text(held.answer).replace(/\\n$/, '') + '\\n');
`;

export const jobPrompt = (r: { commit: string; command: string; name: string; dir: string; runs: string }): string => `Two programs should answer every request the same way. Each reads one request on stdin and prints one answer on stdout. Find requests they answer differently.

The result is this folder, a checkout of commit ${r.commit}. It answers by \`${r.command}\`.
The reference is ${r.name}, in ${r.dir}. It answers there by \`${r.runs}\`.

Read both. Run nothing and change nothing: DeepBuild puts each request you name to both programs and keeps only those they answer differently.
Look for what the reference handles and the result doesn't: a rule, a limit, a special case, an empty or unusual input. Name requests real use could send, one for each difference, the most important first.

Reply with this JSON and nothing else, at most 20 requests:
{"requests":[{"request": <a string, sent as it is, or any other JSON, sent as its text>, "why": "<one line: what differs>"}]}
`;
