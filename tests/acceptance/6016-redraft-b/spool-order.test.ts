import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const CRITERION = '#6016.78b94270';
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');
const CLAIM_REPLAY = 'packages/hub/test/claim-replay.test.ts';
const CONFIG = 'tests/acceptance/6016-redraft-b/observe.config.ts';
const SESSION = '9e2b3c4d-1111-4222-8333-444455556666';
const HOOK_KINDS = ['session.start', 'user.ask', 'tool.before', 'tool.after', 'agent.stop'];
const SENT_BEFORE_SPOOL = ['session.start', 'user.ask', 'tool.before'];
const COMMENTED_ORDER = ['session.start', 'user.ask', 'tool.before', 'tool.after', 'tool.before', 'agent.stop'];

interface Pinned { file: string; title: string; assertions: string[] }
const PINNED = JSON.parse(readFileSync(join(HERE, 'fixtures', 'base-assertions.json'), 'utf8')) as Pinned;

type Row = { kind: string; session_id: string | null; log_pos: number };
interface Seen { at: string; root?: string; rows?: Row[] | string }
interface Run { status: string; failure: string; seen: Seen[]; exit: number | null; stderr: string }

let run: Run | undefined;

function claimReplay(): Run {
  if (run) return run;
  const dir = mkdtempSync(join(tmpdir(), 'deep-6016b-'));
  try {
    const report = join(dir, 'report.json');
    const observed = join(dir, 'observed.jsonl');
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const name of Object.keys(env)) if (name.startsWith('VITEST') || name === 'TEST' || name === 'NODE_ENV') delete env[name];
    env.DEEP_6016_OBSERVED = observed;
    const args = [join(REPO, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--config', CONFIG, '--reporter=json', `--outputFile=${report}`, CLAIM_REPLAY];
    const r = spawnSync(process.execPath, args, { cwd: REPO, encoding: 'utf8', env, timeout: 300_000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024 * 1024 }); // deadline: turns a hung child Vitest into a failure; claim-replay bounds its one test at 60 s
    const seen = existsSync(observed) ? readFileSync(observed, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as Seen) : [];
    let status = 'no report';
    let failure = '';
    if (existsSync(report)) {
      const results = (JSON.parse(readFileSync(report, 'utf8')) as { testResults: { assertionResults: { title: string; status: string; failureMessages?: string[] }[] }[] })
        .testResults.flatMap((t) => t.assertionResults).filter((a) => a.title === PINNED.title);
      status = results.length === 1 ? results[0]!.status : `ran ${results.length} times`;
      failure = results.flatMap((a) => a.failureMessages ?? []).join('\n').slice(0, 2000);
    }
    run = { status, failure, seen, exit: r.status, stderr: (r.stderr ?? '').slice(-1500) };
    return run;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function hookOrder(rows: Row[] | string | undefined): string[] | string | undefined {
  if (rows === undefined || typeof rows === 'string') return rows;
  return rows.filter((r) => r.session_id === SESSION && HOOK_KINDS.includes(r.kind)).map((r) => r.kind);
}

function spoolWrites(r: Run): Seen[] {
  expect(r.seen.some((s) => s.at === 'ready'), `BLOCKED: the observer did not load in the child Vitest (exit ${r.exit}): ${r.stderr}`).toBe(true);
  return r.seen.filter((s) => s.at === 'spool');
}

describe(`${CRITERION} claim-replay writes its spool only once the hooks sent before it are recorded`, () => {
  test(`${CRITERION} at the spool's write the record already holds session.start, user.ask and the edit's tool.before, and no tool.after`, () => {
    const r = claimReplay();
    const writes = spoolWrites(r);
    expect(writes.length, `claim-replay writes spool.jsonl once: ${r.status} ${r.failure}`).toBe(1);
    expect(hookOrder(writes[0]!.rows), "the session's hook rows in the record as the spool is written").toEqual(SENT_BEFORE_SPOOL);
  }, 360_000); // deadline: bounds the child Vitest run of claim-replay's one test

  test(`${CRITERION} claim-replay passes with its assertions unchanged, its hook rows in the order its comment describes`, () => {
    const now = readFileSync(join(REPO, CLAIM_REPLAY), 'utf8').split('\n');
    const start = now.findIndex((line) => line.includes(`it('${PINNED.title}'`));
    expect(start, `${CLAIM_REPLAY} still holds the test "${PINNED.title}"`).toBeGreaterThanOrEqual(0);
    const end = now.findIndex((line, i) => i > start && /^ {2}\}, [\d_]+\);$/.test(line));
    expect(end, `${CLAIM_REPLAY}: the end of "${PINNED.title}"`).toBeGreaterThan(start);
    const assertions = now.slice(start, end + 1).map((line) => line.trim()).filter((line) => line.includes('expect('));
    expect(assertions, "claim-replay's assertions are the base's, unchanged").toEqual(PINNED.assertions);
    const r = claimReplay();
    expect(r.status, `claim-replay passes: ${r.failure} ${r.stderr}`).toBe('passed');
    const ends = r.seen.filter((s) => s.at === 'end');
    expect(ends.length, 'the record was read once as the test removed its hub home').toBe(1);
    expect(hookOrder(ends[0]!.rows), "the session's hook rows in the record at the test's end").toEqual(COMMENTED_ORDER);
  }, 360_000); // deadline: bounds the child Vitest run of claim-replay's one test
});
