import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const CRITERION = '#5939.bd44171f';
const BASE = 'e85beb58f445b9fec643bdcadb37c9ce7e52de83';
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const GATE_STOP = 'packages/hub/test/gate-stop.test.ts';
const CLAIM_REPLAY = 'packages/hub/test/claim-replay.test.ts';

interface Pinned { file: string; title: string; assertions: string[] }
const PINNED = JSON.parse(readFileSync(join(REPO, 'tests/acceptance/5939/fixtures/base-assertions.json'), 'utf8')) as Pinned[];

const RECORD_WRITES: [RegExp, string][] = [
  [/\b(?:INSERT|REPLACE)\s+(?:OR\s+\w+\s+)?INTO\b/, 'an SQL insert'],
  [/\bUPDATE\s+\w+\s+SET\b/, 'an SQL update'],
  [/\bDELETE\s+FROM\b/, 'an SQL delete'],
  [/writer\s*:\s*['"`]core['"`]/, "an event written as the core's"],
  [/kind\s*:\s*['"`]decision\.created['"`]/, 'a decision.created event made by the test'],
  [/new\s+DatabaseSync\((?![^\n]*readOnly:\s*true)/, 'the record opened writable'],
];
const TEST_FILE_ONLY: [RegExp, string][] = [
  [/\bopenRecord\b/, 'the record opened directly'],
  [/DEEP_HUB_PLANT/, 'a planted hub'],
  [/\bplant\s*:/, 'a planted hub'],
];

function bodyOf(file: string, title: string): string[] {
  const lines = readFileSync(join(REPO, file), 'utf8').split('\n');
  const head = `it('${title.replaceAll("'", "\\'")}'`;
  const start = lines.findIndex((line) => line.includes(head));
  expect(start, `${file} still holds the test "${title}"`).toBeGreaterThanOrEqual(0);
  const end = lines.findIndex((line, i) => i > start && /^ {2}\}, [\d_]+\);$/.test(line));
  expect(end, `${file}: the end of "${title}"`).toBeGreaterThan(start);
  return lines.slice(start, end + 1);
}

function testSide(file: string): string[] {
  const seen = new Set<string>([file]);
  const queue = [file];
  while (queue.length) {
    const at = queue.pop()!;
    const text = readFileSync(join(REPO, at), 'utf8');
    for (const m of text.matchAll(/(?:from\s+|import\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) {
      let target = relative(REPO, resolve(REPO, dirname(at), m[1]!));
      if (!existsSync(join(REPO, target)) && target.endsWith('.js') && existsSync(join(REPO, target.replace(/\.js$/, '.ts')))) target = target.replace(/\.js$/, '.ts');
      if (!existsSync(join(REPO, target)) || /(?:^|\/)src\//.test(target) || target.includes('node_modules')) continue;
      if (!seen.has(target)) { seen.add(target); queue.push(target); }
    }
  }
  return [...seen].sort();
}

function forgedApprovals(file: string): string[] {
  const found: string[] = [];
  for (const source of testSide(file)) {
    const text = readFileSync(join(REPO, source), 'utf8');
    const rules = source === file ? [...RECORD_WRITES, ...TEST_FILE_ONLY] : RECORD_WRITES;
    for (const [pattern, what] of rules) {
      const hit = pattern.exec(text);
      if (hit) found.push(`${source}: ${what} (${hit[0]})`);
    }
  }
  return found;
}

interface Outcome { status: string; failure: string }
const runs = new Map<string, Map<string, Outcome>>();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function runFile(file: string): Map<string, Outcome> {
  const known = runs.get(file);
  if (known) return known;
  const titles = PINNED.filter((p) => p.file === file).map((p) => p.title);
  const dir = mkdtempSync(join(tmpdir(), 'deep-5939-'));
  try {
    const report = join(dir, 'report.json');
    const args = [join(REPO, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--no-file-parallelism', '--reporter=json', `--outputFile=${report}`, file, '-t', titles.map(escape).join('|')];
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const name of Object.keys(env)) if (name.startsWith('VITEST') || name === 'TEST' || name === 'NODE_ENV') delete env[name];
    const r = spawnSync(process.execPath, args, { cwd: REPO, encoding: 'utf8', env, timeout: 1_500_000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024 * 1024 }); // deadline: turns a hung child Vitest into a failure; its own tests bound each stop at 240 s
    expect(existsSync(report), `BLOCKED: ${file} wrote no Vitest report (exit ${r.status}, signal ${r.signal}): ${(r.stderr ?? '').slice(-1500)}`).toBe(true);
    const results = (JSON.parse(readFileSync(report, 'utf8')) as { testResults: { assertionResults: { title: string; status: string; failureMessages?: string[] }[] }[] })
      .testResults.flatMap((t) => t.assertionResults);
    const outcomes = new Map<string, Outcome>();
    for (const title of titles) {
      const mine = results.filter((a) => a.title === title);
      outcomes.set(title, mine.length === 1 ? { status: mine[0]!.status, failure: (mine[0]!.failureMessages ?? []).join('\n').slice(0, 2000) } : { status: `ran ${mine.length} times`, failure: '' });
    }
    runs.set(file, outcomes);
    return outcomes;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function proves(pinned: Pinned): void {
  const now = bodyOf(pinned.file, pinned.title).map((line) => line.trim()).filter((line) => line.includes('expect('));
  expect(now, `${pinned.file} "${pinned.title}": its assertions are the base's (${BASE.slice(0, 10)}), unchanged`).toEqual(pinned.assertions);
  expect(forgedApprovals(pinned.file), `${pinned.file}: the approval comes through the hub's own path, never written into the record or planted by the test`).toEqual([]);
  const outcome = runFile(pinned.file).get(pinned.title)!;
  expect(outcome.status, `${pinned.file} "${pinned.title}" passes with its repo's checks approved: ${outcome.failure}`).toBe('passed');
}

const pinnedFor = (file: string, start: string): Pinned => {
  const found = PINNED.filter((p) => p.file === file && p.title.startsWith(start));
  expect(found.length, `the fixture pins one test of ${file} starting "${start}"`).toBe(1);
  return found[0]!;
};

describe(`${CRITERION} the five stops are held once each test's repo has its checks approved`, () => {
  test(`${CRITERION} gate-stop: a claim citing a file the session never read goes back naming it`, () => {
    proves(pinnedFor(GATE_STOP, 'a claim citing a file the session never read'));
  }, 1_800_000); // deadline: bounds the child Vitest run of gate-stop's four tests

  test(`${CRITERION} gate-stop: a claim's check runs in a checkout of its snapshot, in the fast lane`, () => {
    proves(pinnedFor(GATE_STOP, "a claim's check runs in a checkout of its snapshot"));
  }, 1_800_000); // deadline: bounds the child Vitest run of gate-stop's four tests

  test(`${CRITERION} gate-stop: a fast-lane check that fails sends the stop back in the same reply`, () => {
    proves(pinnedFor(GATE_STOP, 'a fast-lane check that fails sends the stop back'));
  }, 1_800_000); // deadline: bounds the child Vitest run of gate-stop's four tests

  test(`${CRITERION} gate-stop: a later stop on the same claim counts only its own hold`, () => {
    proves(pinnedFor(GATE_STOP, 'a later stop on the same claim counts only its own hold'));
  }, 1_800_000); // deadline: bounds the child Vitest run of gate-stop's four tests

  test(`${CRITERION} claim-replay: recorded after the replayed call, so the stop keeps the claim`, () => {
    proves(pinnedFor(CLAIM_REPLAY, 'is recorded after the replayed call'));
  }, 600_000); // deadline: bounds the child Vitest run of claim-replay's one test
});
