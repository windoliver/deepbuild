import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const CRITERION = '#6016.78b94270';
const BASE = '6a231f2f1969f46554c4287f65d721d68f468abe';
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const HERE = join(REPO, 'tests', 'acceptance', '6016');

interface Pinned { file: string; title: string; assertions: string[] }
interface Seen { session: string | null; kinds: string[]; error?: string }
interface Run { status: string; failure: string; seen: Seen[] }

const PINNED = JSON.parse(readFileSync(join(HERE, 'fixtures', 'base-assertions.json'), 'utf8')) as Pinned;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function body(): string[] {
  const lines = readFileSync(join(REPO, PINNED.file), 'utf8').split('\n');
  const start = lines.findIndex((line) => line.includes(`it('${PINNED.title.replaceAll("'", "\\'")}'`));
  expect(start, `${PINNED.file} still holds the test "${PINNED.title}"`).toBeGreaterThanOrEqual(0);
  const end = lines.findIndex((line, i) => i > start && /^ {2}\}, [\d_]+\);$/.test(line));
  expect(end, `${PINNED.file}: the end of "${PINNED.title}"`).toBeGreaterThan(start);
  return lines.slice(start, end + 1);
}

let done: Run | undefined;

function runClaimReplay(): Run {
  if (done) return done;
  const dir = mkdtempSync(join(tmpdir(), 'deep-6016-'));
  try {
    const report = join(dir, 'report.json');
    const seenFile = join(dir, 'seen.jsonl');
    const env: NodeJS.ProcessEnv = { ...process.env, DEEP_6016_SPOOL_SEEN: seenFile };
    for (const name of Object.keys(env)) if (name.startsWith('VITEST') || name === 'TEST' || name === 'NODE_ENV') delete env[name];
    const args = [join(REPO, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--config', join(HERE, 'child.config.ts'), '--root', REPO, '--no-file-parallelism', '--reporter=json', `--outputFile=${report}`, PINNED.file, '-t', escape(PINNED.title)];
    const r = spawnSync(process.execPath, args, { cwd: REPO, encoding: 'utf8', env, timeout: 600_000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024 * 1024 }); // deadline: turns a hung child Vitest into a failure; claim-replay's own test is bounded at 60 s
    expect(existsSync(report), `BLOCKED: ${PINNED.file} wrote no Vitest report (exit ${r.status}, signal ${r.signal}): ${(r.stderr ?? '').slice(-1500)}`).toBe(true);
    const results = (JSON.parse(readFileSync(report, 'utf8')) as { testResults: { assertionResults: { title: string; status: string; failureMessages?: string[] }[] }[] })
      .testResults.flatMap((t) => t.assertionResults).filter((a) => a.title === PINNED.title);
    const seen = existsSync(seenFile) ? readFileSync(seenFile, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as Seen) : [];
    done = results.length === 1
      ? { status: results[0]!.status, failure: (results[0]!.failureMessages ?? []).join('\n').slice(0, 2000), seen }
      : { status: `ran ${results.length} times`, failure: '', seen };
    return done;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe(`${CRITERION} claim-replay writes its spool only after the hooks sent before it are in the record, and passes with its assertions unchanged`, () => {
  test(`${CRITERION} claim-replay's spool is written once, when the record holds session.start, user.ask and the edit's tool.before, and no tool.after`, () => {
    const run = runClaimReplay();
    expect(run.seen.length, `${PINNED.file} writes spool/spool.jsonl once: ${JSON.stringify(run.seen)}`).toBe(1);
    const [seen] = run.seen;
    expect(seen!.error, `the record was read when the spool was written: ${seen!.error}`).toBeUndefined();
    expect(seen!.kinds, 'the hook rows of the session in the record, in order, when the spool is written: the three hooks the test sent before it').toEqual(['session.start', 'user.ask', 'tool.before']);
  }, 660_000); // deadline: bounds the child Vitest run of claim-replay's one test

  test(`${CRITERION} claim-replay passes with its assertions those of the base`, () => {
    const now = body().map((line) => line.trim()).filter((line) => line.includes('expect('));
    expect(now, `${PINNED.file} "${PINNED.title}": its assertions are the base's (${BASE.slice(0, 10)}), unchanged`).toEqual(PINNED.assertions);
    const run = runClaimReplay();
    expect(run.status, `${PINNED.file} "${PINNED.title}" passes: ${run.failure}`).toBe('passed');
  }, 660_000); // deadline: bounds the child Vitest run of claim-replay's one test
});
