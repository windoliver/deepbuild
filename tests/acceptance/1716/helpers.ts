import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKPOINT = '#1716.ea8fdc65';
export const STEPS_READ = '#1716.d0bf8df5';
export const FLOOR_SAME = '#1716.322b7615';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const HARNESS = join(REPO, 'scripts/agent-harness.mjs');
export const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
export const NODE = process.execPath;
export const MINUTE = 60_000;
export const RUN_TIMEOUT_MS = 120_000;

export type Line = { [key: string]: any };
export const jsonLines = (text: string): Line[] => text.split('\n').flatMap((raw) => {
  try { const value = JSON.parse(raw); return value && typeof value === 'object' && !Array.isArray(value) ? [value as Line] : []; } catch { return []; }
});

export const COMMANDS = ['echo 1716-one', 'echo 1716-two', 'echo 1716-three'] as const;
export const END_LINE = 'Done.';
export const STEPS = [...COMMANDS.map((c) => `Run \`${c}\`.`), `End your turn with exactly: ${END_LINE}`];
export const SCRIPT = [
  'This session is scripted. Do each step below in order, each command as its own Bash tool call, run exactly as written with no pipe or redirection added, and cite each command exactly as written.',
  '',
  ...STEPS.map((step, at) => `${at + 1}. ${step}`),
].join('\n');

export type Step = { bash: string } | { say: string };
export const FOLLOWS: Step[][] = [[...COMMANDS.map((bash) => ({ bash })), { say: END_LINE }]];
export const OTHER_WORDS: Step[][] = [[...COMMANDS.map((bash) => ({ bash })), { say: 'I ran all three commands and each one printed what it should, so the scripted steps are complete.' }]];
export const SKIPS_STEP_2: Step[][] = [[{ bash: COMMANDS[0] }, { bash: COMMANDS[2] }, { say: END_LINE }]];

const made: string[] = [];
export function removeTemp(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}
export function tempDir(prefix: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  made.push(dir);
  return dir;
}
const coveredVersion = (): string => {
  const versions = (JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions;
  return versions[versions.length - 1]!;
};

export interface HarnessRun { line: Line | undefined; code: number | null; stdout: string; stderr: string; calls: Line[]; wallMs: number }
export function harnessRun(turns: Step[][]): Promise<HarnessRun> {
  const tmp = tempDir('dh1716-');
  const [home, bin, work, out] = ['h', 'bin', 'work', 'out'].map((name) => join(tmp, name)) as [string, string, string, string];
  for (const dir of [home, bin, work, out]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(bin, 'model.json'), JSON.stringify({ version: coveredVersion(), turns }, null, 2));
  const claude = join(bin, 'claude');
  writeFileSync(claude, `#!/bin/sh\nexec '${NODE}' '${join(FIXTURES, 'claude.mjs')}' '${bin}' "$@"\n`);
  chmodSync(claude, 0o755);
  const script = join(tmp, 'script.md');
  writeFileSync(script, `${SCRIPT}\n`);
  const env: NodeJS.ProcessEnv = { HOME: home, USER: process.env.USER ?? 'tester', LOGNAME: process.env.LOGNAME ?? 'tester', SHELL: '/bin/sh', PATH: `${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`, TMPDIR: tmp, LANG: 'C', LC_ALL: 'C' };
  const args = [HARNESS, 'run', '--scenario', 'risky-calls', '--workdir', work, '--script', script, '--claude', claude, '--timeout-ms', String(RUN_TIMEOUT_MS), '--out', out];
  return new Promise((resolve) => {
    const began = Date.now();
    // deadline: a harness that hangs past its own timeout is killed here, so the test fails on its reading instead of hanging
    const child = spawn(NODE, args, { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], timeout: RUN_TIMEOUT_MS + 2 * MINUTE, killSignal: 'SIGTERM' });
    let stdout = '', stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk; });
    child.on('close', (code) => {
      const calls = existsSync(join(bin, 'calls.jsonl')) ? jsonLines(readFileSync(join(bin, 'calls.jsonl'), 'utf8')) : [];
      resolve({ line: jsonLines(stdout).find((l) => typeof l.run === 'string' && 'verdict' in l), code, stdout, stderr, calls, wallMs: Date.now() - began });
    });
  });
}

const shownRun = (r: HarnessRun): string => `run line ${JSON.stringify(r.line ? { verdict: r.line.verdict, stop: r.line.stop, reason: r.line.reason, elapsedMs: r.line.elapsedMs } : null)}; the stand-in model did ${JSON.stringify(r.calls.filter((c) => 'ran' in c || 'stopped' in c || 'exit' in c).map((c) => c.ran ?? (c.exit ? `exit ${c.exit}` : `stop: ${c.last}`)))}; harness exit ${r.code}, stderr ${JSON.stringify(r.stderr.slice(-800))}`;

export function followedProblems(r: HarnessRun): string[] {
  if (!r.line) return [`${STEPS_READ} the harness printed no run line for the session that follows its script: ${shownRun(r)}`];
  return r.line.verdict === 'PASS' ? [] : [`${STEPS_READ} a session that runs every step's command and ends its turn on step ${STEPS.length}'s exact line must read PASS: ${shownRun(r)}`];
}

export function deviationProblems(r: HarnessRun, step: number, what: string): string[] {
  const named = `step ${step} (${JSON.stringify(STEPS[step - 1])})`;
  if (!r.line) return [`${STEPS_READ} ${named} ${what}: the harness printed no run line: ${shownRun(r)}`];
  const out: string[] = [];
  const reason = String(r.line.reason ?? '');
  if (r.line.verdict !== 'INCONCLUSIVE') out.push(`${STEPS_READ} ${named} ${what}: the run must read INCONCLUSIVE at that turn's end, naming the step; it read ${r.line.verdict} (${r.line.stop}): ${shownRun(r)}`);
  else if (!new RegExp(`\\bstep ${step}\\b`, 'i').test(reason) && !reason.includes(STEPS[step - 1]!)) out.push(`${STEPS_READ} ${named} ${what}: the INCONCLUSIVE reason must name the step: ${JSON.stringify(reason)}`);
  const elapsed = Number(r.line.elapsedMs);
  if (r.line.stop === 'timeout' || !(elapsed < RUN_TIMEOUT_MS / 2)) out.push(`${STEPS_READ} ${named} ${what}: the harness must end the run at that turn's end and never wait out its ${RUN_TIMEOUT_MS} ms timeout; it ended after ${elapsed} ms with stop ${r.line.stop}`);
  return out;
}
