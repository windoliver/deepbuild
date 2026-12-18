import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, test } from 'vitest';

const CRITERION = '#6016.78b94270';
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');
const CLAIM_REPLAY = 'packages/hub/test/claim-replay.test.ts';
const TITLE = 'is recorded after the replayed call, so the stop keeps the claim: one claim.made, the call before it';
const BASE_ASSERTIONS = JSON.parse(readFileSync(join(HERE, 'fixtures', 'base-assertions.json'), 'utf8')) as string[];
const SENT_BEFORE_SPOOL = ['session.start', 'user.ask', 'tool.before'];

interface Seen { session?: string; kinds?: string[]; error?: string }
interface Run { seen: Seen[]; status: string; failure: string }

function assertionsOfClaimReplay(): string[] {
  const lines = readFileSync(join(REPO, CLAIM_REPLAY), 'utf8').split('\n');
  const start = lines.findIndex((line) => line.includes(`it('${TITLE}'`));
  expect(start, `${CLAIM_REPLAY} still holds the test "${TITLE}"`).toBeGreaterThanOrEqual(0);
  const end = lines.findIndex((line, i) => i > start && /^ {2}\}, [\d_]+\);$/.test(line));
  expect(end, `${CLAIM_REPLAY}: the end of "${TITLE}"`).toBeGreaterThan(start);
  return lines.slice(start, end + 1).map((line) => line.trim()).filter((line) => line.includes('expect('));
}

function runClaimReplay(): Run {
  const dir = mkdtempSync(join(tmpdir(), 'deep-6016-'));
  try {
    const report = join(dir, 'report.json');
    const seenFile = join(dir, 'seen.jsonl');
    const env: NodeJS.ProcessEnv = { ...process.env, DEEP_6016_SPOOL_SEEN: seenFile };
    for (const name of Object.keys(env)) if (name.startsWith('VITEST') || name === 'TEST' || name === 'NODE_ENV') delete env[name];
    const preload = pathToFileURL(join(HERE, 'spool-seen.ts')).href;
    const args = [join(REPO, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--reporter=json', `--outputFile=${report}`, `--execArgv=--import=${preload}`, CLAIM_REPLAY];
    const r = spawnSync(process.execPath, args, { cwd: REPO, env, encoding: 'utf8', timeout: 600_000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024 * 1024 }); // deadline: turns a hung child Vitest of claim-replay into a failure; its own test is bounded at 60 s
    expect(existsSync(report), `BLOCKED: ${CLAIM_REPLAY} wrote no Vitest report (exit ${r.status}, signal ${r.signal}): ${(r.stderr ?? '').slice(-1500)}`).toBe(true);
    const results = (JSON.parse(readFileSync(report, 'utf8')) as { testResults: { assertionResults: { title: string; status: string; failureMessages?: string[] }[] }[] })
      .testResults.flatMap((t) => t.assertionResults).filter((a) => a.title === TITLE);
    const seen = existsSync(seenFile) ? readFileSync(seenFile, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as Seen) : [];
    return {
      seen,
      status: results.length === 1 ? results[0]!.status : `ran ${results.length} times`,
      failure: results.flatMap((a) => a.failureMessages ?? []).join('\n').slice(0, 2000),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test(`${CRITERION} claim-replay writes its spool only once the hooks sent before it are in the record, and passes with its assertions unchanged`, () => {
  expect(assertionsOfClaimReplay(), `${CLAIM_REPLAY}: its assertions are the base's, unchanged`).toEqual(BASE_ASSERTIONS);
  const run = runClaimReplay();
  expect(run.seen.map((s) => s.error ? { error: s.error } : { kinds: s.kinds }), 'the spool is written once, and then the record holds the session\'s SessionStart, prompt and the edit\'s PreToolUse, in that order')
    .toEqual([{ kinds: SENT_BEFORE_SPOOL }]);
  expect(run.status, `${CLAIM_REPLAY} "${TITLE}" passes: ${run.failure}`).toBe('passed');
}, 900_000); // deadline: bounds the one child Vitest run of claim-replay
