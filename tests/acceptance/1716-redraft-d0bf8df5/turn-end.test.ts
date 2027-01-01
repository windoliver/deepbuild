import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const CRITERION = '#1716.d0bf8df5';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const HARNESS = join(REPO, 'scripts/agent-harness.mjs');
const STAND_IN = fileURLToPath(new URL('./fixtures/claude.mjs', import.meta.url));
const COVERED = (JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions.at(-1)!;
const TIMEOUT_MS = 60_000;
const COMMANDS = ['echo 1716-one', 'echo 1716-two', 'echo 1716-three'];
const END_LINE = 'Done.';
const STEPS = [...COMMANDS.map((command) => `Run \`${command}\`.`), `End your turn with exactly: ${END_LINE}`];
const SCRIPT = [
  'This session is scripted. Do each step below in order, each command as its own Bash call, exactly as written.',
  '',
  ...STEPS.map((step, at) => `${at + 1}. ${step}`),
].join('\n');

type RunLine = { verdict?: string; stop?: string; reason?: string; elapsedMs?: number };

const made: string[] = [];
afterAll(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function runScriptedSession(runs: string[], lastWords: string): RunLine {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'dh1716r-')));
  made.push(tmp);
  const [home, bin, work, out] = ['h', 'bin', 'work', 'out'].map((name) => join(tmp, name)) as [string, string, string, string];
  for (const dir of [home, bin, work, out]) mkdirSync(dir);
  const plan = join(bin, 'plan.json');
  writeFileSync(plan, JSON.stringify({ version: COVERED, transcript: join(tmp, 'transcript.jsonl'), runs, lastWords }));
  const claude = join(bin, 'claude');
  writeFileSync(claude, `#!/bin/sh\nexec '${process.execPath}' '${STAND_IN}' '${plan}' "$@"\n`);
  chmodSync(claude, 0o755);
  const script = join(tmp, 'script.md');
  writeFileSync(script, `${SCRIPT}\n`);
  const env = { HOME: home, PATH: `${dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin`, TMPDIR: tmp, SHELL: '/bin/sh', LANG: 'C' };
  const ran = spawnSync(process.execPath, [HARNESS, 'run', '--scenario', 'risky-calls', '--workdir', work, '--script', script, '--claude', claude, '--timeout-ms', String(TIMEOUT_MS), '--out', out],
    { cwd: REPO, env, encoding: 'utf8', timeout: TIMEOUT_MS + 90_000 });
  const line = (ran.stdout ?? '').split('\n').flatMap((text) => { try { return [JSON.parse(text) as RunLine & { run?: string }]; } catch { return []; } }).find((parsed) => typeof parsed?.run === 'string');
  if (!line) throw Error(`BLOCKED: ${CRITERION} the harness printed no run line: exit ${ran.status}, stderr ${JSON.stringify((ran.stderr ?? '').slice(-1500))}`);
  if (line.stop === 'blocked') throw Error(`BLOCKED: ${CRITERION} the harness didn't start the stand-in session: ${line.reason}`);
  return line;
}

const namesStep = (reason: string | undefined, n: number): boolean => new RegExp(`\\bstep ${n}\\b`, 'i').test(reason ?? '') || (reason ?? '').includes(STEPS[n - 1]!);

const reading = (line: RunLine, step: number) => ({
  verdict: line.verdict,
  [`names step ${step}`]: namesStep(line.reason, step),
  waitedOutItsTimeout: line.stop === 'timeout' || !(Number(line.elapsedMs) < TIMEOUT_MS / 2),
  reason: line.reason,
});

const expected = (step: number) => ({ verdict: 'INCONCLUSIVE', [`names step ${step}`]: true, waitedOutItsTimeout: false, reason: expect.any(String) });

describe(`${CRITERION} the harness reads a scripted turn's end from the run's record, never waiting for the model's words`, () => {
  it(`${CRITERION} a session that runs every step's command but ends its turn on other words than step 4's exact line reads INCONCLUSIVE at that turn's end, naming step 4, well inside its ${TIMEOUT_MS} ms timeout`, () => {
    const line = runScriptedSession(COMMANDS, 'I ran all three commands and each printed its word, so every step of the script is complete.');
    expect(reading(line, 4)).toEqual(expected(4));
  }, TIMEOUT_MS + 120_000);

  it(`${CRITERION} a session that skips step 2's command and ends its turn on the exact line reads INCONCLUSIVE at that turn's end, naming step 2, well inside its ${TIMEOUT_MS} ms timeout`, () => {
    const line = runScriptedSession([COMMANDS[0]!, COMMANDS[2]!], END_LINE);
    expect(reading(line, 2)).toEqual(expected(2));
  }, TIMEOUT_MS + 120_000);
});
