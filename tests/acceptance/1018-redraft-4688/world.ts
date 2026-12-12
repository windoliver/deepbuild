import { execFile, execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { commandCheckKind, programReadings } from '../../../packages/checks-command/src/index.ts';
import { leaseKinds, portKind } from '../../../packages/env-local/src/index.ts';
import { openCheckouts, type Checkouts, type RecordedRun } from '../../../packages/gate/src/index.ts';
import { GateRunner, type ClaimCheck, type GateOptions, type RunKey } from '../../../packages/hub/src/gate-runner.ts';
import { openLeases } from '../../../packages/leases/src/index.ts';
import { openRecord, ulid, type RecordStore } from '../../../packages/record/src/index.ts';
import { openSupervisor } from '../../../packages/supervisor/src/index.ts';
import type { Verdict } from '../../../packages/verdicts/src/index.ts';

for (const name of Object.keys(process.env)) if (name.startsWith('GIT_') || name.startsWith('DEEP_') || name.startsWith('CLAUDE') || name === 'AI_AGENT') delete process.env[name];

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh1018-')));
  made.push(dir);
  return dir;
}
export function removeTemp(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}
const HOME = tempDir();
process.env.HOME = HOME;

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
const randomDigest = (): string => randomBytes(32).toString('hex');

export function git(cwd: string, args: readonly string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      PATH: process.env.PATH ?? '/usr/bin:/bin', HOME, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0',
      GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test',
    },
  }).trim();
}
function write(dir: string, files: Record<string, string>): void {
  for (const [path, bytes] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), bytes);
  }
}

export const RATE_FILE = 'data/rate.json';
export const rateBytes = (rate: number): string => `${JSON.stringify({ rate })}\n`;
const CHECK_FILE = 'test/rate.check.cjs';
const FILES: Record<string, string> = {
  'README.md': '# shop\n',
  'src/price.cjs': 'exports.total = (items, rate) => {\n  const sum = items.reduce((a, b) => a + b, 0);\n  return sum + (sum * rate) / 100;\n};\n',
  [CHECK_FILE]: "const assert = require('node:assert/strict');\nconst { readFileSync } = require('node:fs');\nconst { total } = require('../src/price.cjs');\nconst { rate } = JSON.parse(readFileSync('data/rate.json', 'utf8'));\nassert.ok(Number.isInteger(rate) && rate >= 0, 'the rate is a whole number');\nassert.equal(total([100], rate), 100 + rate, 'the total adds the rate');\n",
  [RATE_FILE]: rateBytes(0),
};
const READ = [RATE_FILE, 'src/price.cjs', CHECK_FILE];
export const RATE: ClaimCheck = {
  check: 'rate', approved: null, command: `node ${CHECK_FILE}`, covers: [], depth: 'unit', on_base: 'passes', asserts: [], expected_ms: 1, source: 'definition',
};

export const SESSION_A = 'session-a';
export const SESSION_A_HANDLE = 'session:sessiona';
export const KEYS_KEPT = 10_000;

export interface Made {
  claim: string;
  ready: number | undefined;
  started: number | undefined;
  run: string | undefined;
  judged: number | undefined;
  verdict: Verdict | undefined;
}
export interface KeyFactsKept { id: string; stem: string; paths: string[] }
export interface World {
  record: RecordStore;
  gate: GateRunner;
  repo: string;
  other: string;
  base: string;
  keys: KeyFactsKept[];
  claim(session: string, cwd: string, rate: number): Promise<Made>;
  keepOtherKeys(count: number): Promise<void>;
  keysKept(): Promise<number>;
  close(): Promise<void>;
}

const play = (cwd: string, file: string): Promise<{ code: number; stdout: string; stderr: string }> => new Promise((resolve) => {
  execFile(process.execPath, [file], {
    cwd, env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME },
    // deadline: a check program that hangs fails its run instead of holding the suite
    timeout: 120_000,
  }, (error, stdout, stderr) => {
    const code = error ? (typeof error.code === 'number' ? error.code : 1) : 0;
    resolve({ code, stdout, stderr: error && !stderr ? error.message : stderr });
  });
});

export async function openWorld(): Promise<World> {
  const dir = tempDir();
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const leases = await openLeases({ record, now: Date.now });
  const port = portKind();
  for (const kind of leaseKinds) await leases.declare('env-local', kind, kind.name === port.kind ? port.free : undefined);
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 2 * 86_400_000 } } }, resources: [port], leases });
  const service = await openCheckouts({ store: join(dir, 'store'), root: join(dir, 'checkouts'), kinds: [commandCheckKind(sup)], host: sup, leases, now: Date.now });

  const repo = join(dir, 'repo');
  mkdirSync(repo, { recursive: true });
  git(repo, ['init', '-q', '-b', 'main']);
  write(repo, FILES);
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', 'base']);
  const base = git(repo, ['rev-parse', 'HEAD']);
  git(repo, ['checkout', '-q', '-b', SESSION_A]);
  const other = join(dir, 'worktree-b');
  git(repo, ['worktree', 'add', '-q', '-b', 'session-b', other, base]);

  const core = { writer: 'core', actor: 'you', scope: 'you' };
  const ready = new Map<string, number>();
  const started = new Map<string, number>();
  const runOf = new Map<string, string>();
  const judgedAt = new Map<string, number>();
  const verdicts = new Map<string, Verdict>();
  const going = new Map<string, { claim: string; cwd: string; check: string; key: RunKey | undefined }>();
  const refused: string[] = [];
  const keys: KeyFactsKept[] = [];

  const checkouts: Checkouts = {
    ...service,
    checkout: async (r) => {
      const t = await service.checkout(r);
      const at = performance.now();
      for (const claim of r.runs) if (!ready.has(claim)) ready.set(claim, at);
      return t;
    },
  };
  let gate: GateRunner | undefined;
  const options: GateOptions = {
    raw: (query, params) => record.raw(query, params),
    now: () => Date.now(),
    append: async (connection, input) => { await record.append(connection, input); },
    core,
    start: async (r) => {
      const at = performance.now();
      if (!started.has(r.claim)) started.set(r.claim, at);
      const ts = Date.now();
      const run = `run:${ulid(ts)}`;
      await record.append(core, { v: 1, id: ulid(ts), kind: 'run.started', ts, subject: run, data: { run, check: r.check, claim: r.claim, commit: r.commit } });
      if (!runOf.has(r.claim)) runOf.set(r.claim, run);
      going.set(run, { claim: r.claim, cwd: r.cwd, check: r.check, key: r.key });
      return run;
    },
    ended: async (run) => {
      const at = going.get(run)!;
      const ran = await play(at.cwd, CHECK_FILE);
      const message = ran.stderr.split('\n').find((l) => /AssertionError|Error:/.test(l))?.trim() ?? `exited ${ran.code}`;
      let recorded: RecordedRun = {
        run, outcome: ran.code === 0 ? 'passed' : 'failed', testsRun: 1,
        failures: ran.code === 0 ? [] : [{ test: 'the total adds the rate', file: CHECK_FILE, line: 6, stack: null, assertion: true, message }],
        evidence: [], read: [...READ], mask: null, exit: { code: ran.code, signal: null, cause: 'exit' },
        output: { stdout: ran.stdout, stderr: ran.stderr, sha256: { stdout: sha256(ran.stdout), stderr: sha256(ran.stderr) } }, attempts: [], seeded: [], contract: null,
      };
      recorded = gate!.recorded(run, recorded);
      const facts = at.key ? await gate!.keyed(at.key, run, recorded) : undefined;
      if (facts && !facts.base) keys.push({ id: facts.id, stem: facts.stem, paths: [...facts.paths] });
      const ts = Date.now();
      await record.append(core, {
        v: 4, id: ulid(ts), kind: 'run.finished', ts, subject: run, data: {
          run, outcome: recorded.outcome, tests_run: 1, passed: recorded.outcome === 'passed' ? 1 : 0, runs: 1, evidence: [], check: at.check,
          assertion: null, expected: null, actual: null, step: null, points_to: null, findings: recorded.failures.map((f) => `${f.test} (${f.file}:${f.line}): ${f.message}`),
          environment: `${process.platform}-${process.arch}`, ...(facts ? { key: { ...facts } } : {}), used: { memory_peak_mb: null, cpu_s: null },
        },
      });
      return recorded.outcome;
    },
    judged: async (claim) => {
      const verdict = gate!.verdictOf(claim);
      const at = performance.now();
      if (verdict && !judgedAt.has(claim)) {
        judgedAt.set(claim, at);
        verdicts.set(claim, verdict);
      }
    },
    programs: async (command, checkout, read) => programReadings(command, checkout, read),
    slots: () => ({ free: 4 }),
    budget_ms: 60_000,
    hold_ms: 600_000,
    checkouts: () => checkouts,
    invalid: async (claim, _commit, reason, outcome) => { refused.push(`${claim} ${outcome ?? 'INVALID'}: ${reason}`); },
    stopping: () => false,
    stoodIn: async () => undefined,
  };
  gate = new GateRunner(options);
  const runner = gate;

  return {
    record, gate: runner, repo, other, base, keys,
    claim: async (session, cwd, rate) => {
      writeFileSync(join(cwd, RATE_FILE), rateBytes(rate));
      const claim = `claim:${ulid(Date.now())}`;
      const before = refused.length;
      await runner.stop({ session, claim, task: 'task:carry', cwd, base, requirements: [], checks: [RATE], stopAt: Date.now(), definition: 'locked' });
      if (refused.length > before) throw Error(`BLOCKED: the base-commit service gave ${claim} no snapshot and checkout: ${refused.slice(before).join('; ')}`);
      return { claim, ready: ready.get(claim), started: started.get(claim), run: runOf.get(claim), judged: judgedAt.get(claim), verdict: verdicts.get(claim) };
    },
    keepOtherKeys: async (count) => {
      const own = keys[0];
      if (!own) throw Error('BLOCKED: no run of the rate check was keyed, so its stem is unknown');
      for (let from = 0; from < count; from += 250) {
        await Promise.all(Array.from({ length: Math.min(250, count - from) }, async (_, k) => {
          const i = from + k;
          const ts = Date.now();
          const run = `run:${ulid(ts)}`;
          const claim = `claim:${ulid(ts)}`;
          const same = i % 10 === 0;
          const check = same ? RATE.check : `other${i % 10}`;
          const key = {
            id: randomDigest(), stem: same ? own.stem : randomDigest(), paths: same ? own.paths : ['src/other.cjs', 'test/other.check.cjs'],
            claim, session: `session:earlier${i % 50}`, base: false, withheld: false, plain: true,
          };
          await record.append(core, { v: 1, id: ulid(ts), kind: 'run.started', ts, subject: run, data: { run, check, claim, commit: base } });
          await record.append(core, {
            v: 4, id: ulid(ts), kind: 'run.finished', ts, subject: run, data: {
              run, outcome: 'passed', tests_run: 1, passed: 1, runs: 1, evidence: [], check, assertion: null, expected: null, actual: null, step: null,
              points_to: null, findings: [], environment: `${process.platform}-${process.arch}`, key, used: { memory_peak_mb: null, cpu_s: null },
            },
          });
        }));
      }
    },
    keysKept: async () => {
      const [row] = (await record.raw(`SELECT COUNT(DISTINCT json_extract(data, '$.key.id')) AS n FROM events WHERE kind = 'run.finished' AND json_extract(data, '$.key.id') IS NOT NULL`)) as { n: number }[];
      return Number(row?.n ?? 0);
    },
    close: async () => {
      await service.close().catch(() => undefined);
      await sup.close().catch(() => undefined);
      await record.close().catch(() => undefined);
    },
  };
}
