import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CHECKPOINT, MINUTE, NODE, REPO, removeTemp, tempDir } from '../1716/helpers.ts';
import { AC2 as AC669_2, AC4 as AC669_4, AC5 as AC669_5 } from '../669/helpers.ts';
import { AC1 as AC1156_1, AC2 as AC1156_2, AC3 as AC1156_3, AC4 as AC1156_4, AC5 as AC1156_5, AC6 as AC1156_6, AC7 as AC1156_7 } from '../1156/helpers.ts';

const TWIN_669 = 'tests/acceptance/669-redraft-1716/linux/session.live.test.ts';
const TWIN_1156 = 'tests/acceptance/1156-redraft-1716/linux/session.live.test.ts';
const IDS_669 = [AC669_2, AC669_4, AC669_5];
const IDS_1156 = [AC1156_1, AC1156_2, AC1156_3, AC1156_4, AC1156_5, AC1156_6, AC1156_7];
const PROOF_DIR = '/tmp/deep-1716-ea8fdc65-proof';
const SUITE_LIMIT_MS = 180 * MINUTE;

interface Machine { id: string; name: string; supported: boolean }
function machine(): Machine {
  let text = '';
  try { text = readFileSync('/etc/os-release', 'utf8'); } catch { return { id: 'unknown', name: 'a Linux machine without /etc/os-release', supported: false }; }
  const field = (key: string): string => new RegExp(`^${key}="?([^"\\n]*)"?$`, 'm').exec(text)?.[1] ?? '';
  const id = field('ID');
  const version = field('VERSION');
  const name = field('PRETTY_NAME') || `${id} ${field('VERSION_ID')}`.trim() || 'an unnamed Linux';
  const ubuntuLts = id === 'ubuntu' && /\bLTS\b/.test(`${version} ${name}`);
  return { id: ubuntuLts ? 'ubuntu-lts' : id, name, supported: ubuntuLts || id === 'fedora' };
}

interface Ran { name: string; status: string; message: string }
interface SuiteRun { tests: Ran[]; errors: string[] }
const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function runSuite(file: string, namePattern: string | undefined): SuiteRun {
  const report = join(tempDir('dh1716r-'), 'report.json');
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITEST'))) as NodeJS.ProcessEnv;
  const args = [join(REPO, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--no-file-parallelism', '--reporter=json', `--outputFile.json=${report}`, ...(namePattern ? [`--testNamePattern=${namePattern}`] : []), file];
  // deadline: each twin's live sessions take up to 30 minutes apiece; a nested run past three hours is killed and read as not passed
  const run = spawnSync(NODE, args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: SUITE_LIMIT_MS, killSignal: 'SIGKILL' });
  const tail = `${(run.stdout ?? '').slice(-1500)}\n${(run.stderr ?? '').slice(-1500)}`;
  if (run.error) return { tests: [], errors: [`${file}: the nested vitest run did not finish (${run.error.message}); its output ends: ${tail}`] };
  if (!existsSync(report)) return { tests: [], errors: [`${file}: the nested vitest run wrote no JSON report (exit ${run.status}); its output ends: ${tail}`] };
  const json = JSON.parse(readFileSync(report, 'utf8')) as { testResults?: { name: string; status: string; message?: string; assertionResults?: { ancestorTitles: string[]; title: string; status: string; failureMessages?: string[] }[] }[] };
  const tests: Ran[] = [];
  const errors: string[] = [];
  const files = json.testResults ?? [];
  if (!files.some((f) => relative(realpathSync(REPO), realpathSync(f.name)) === file)) errors.push(`${file}: the nested vitest run never loaded it (exit ${run.status}); its output ends: ${tail}`);
  for (const f of files) {
    const results = f.assertionResults ?? [];
    if (f.status === 'failed' && !results.some((t) => t.status === 'failed')) errors.push(`${file} failed outside its tests: ${(f.message ?? '').split('\n').slice(0, 3).join(' / ')}`);
    for (const t of results) tests.push({ name: [...t.ancestorTitles, t.title].join(' › '), status: t.status, message: (t.failureMessages?.[0] ?? '').split('\n').filter(Boolean).slice(0, 3).join(' / ') });
  }
  return { tests, errors };
}

function suiteProblems(on: string, file: string, run: SuiteRun, ids: readonly string[], all: boolean): string[] {
  const problems = run.errors.map((e) => `${on}: ${e}`);
  const counted = all ? run.tests : run.tests.filter((t) => ids.some((id) => t.name.includes(id)));
  for (const t of counted) if (t.status !== 'passed') problems.push(`${on}: ${file} "${t.name}" did not pass (${t.status}): ${t.message}`);
  for (const id of ids) if (!run.tests.some((t) => t.name.includes(id) && t.status === 'passed')) problems.push(`${on}: ${file} has no passing test named with ${id}`);
  return problems;
}

describe(`#1716 checkpoint (live, Ubuntu LTS and Fedora)`, () => {
  afterAll(() => removeTemp());

  it(`${CHECKPOINT} (live, Linux) #669's AC2, AC4 and AC5 and #1156's checkpoint pass through their Linux twins on this Ubuntu LTS or Fedora machine, with the scripted session following its script`, () => {
    const problems: string[] = [];
    const token = process.env.CLAUDE_CODE_OAUTH_TOKEN ?? '';
    if (process.platform !== 'linux') problems.push(`BLOCKED: ${CHECKPOINT} runs on Ubuntu LTS and Fedora; this machine is ${process.platform}`);
    else if (process.env.DEEP_HARNESS_LIVE !== '1') problems.push(`BLOCKED: ${CHECKPOINT} starts real Claude Code sessions on your plan; run it by hand with DEEP_HARNESS_LIVE=1`);
    else if (!token) problems.push(`BLOCKED: ${CHECKPOINT} signs its sessions in with CLAUDE_CODE_OAUTH_TOKEN (make one with \`claude setup-token\`)`);
    else {
      const m = machine();
      if (!m.supported) problems.push(`BLOCKED: ${CHECKPOINT} runs on Ubuntu LTS and Fedora; this machine is ${m.name}`);
      else {
        const on = `${CHECKPOINT} on ${m.name}`;
        const run669 = runSuite(TWIN_669, IDS_669.map(escaped).join('|'));
        problems.push(...suiteProblems(on, TWIN_669, run669, IDS_669, false));
        const run1156 = runSuite(TWIN_1156, undefined);
        problems.push(...suiteProblems(on, TWIN_1156, run1156, IDS_1156, true));
        const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: REPO, encoding: 'utf8' }).stdout?.trim() ?? '';
        mkdirSync(PROOF_DIR, { recursive: true });
        writeFileSync(join(PROOF_DIR, `${m.id}.json`), `${JSON.stringify({ criterion: CHECKPOINT, distribution: m.name, head, at: new Date().toISOString(), result: problems.length === 0 ? 'PASS' : 'FAIL', tests: { [TWIN_669]: run669.tests, [TWIN_1156]: run1156.tests }, problems }, null, 2)}\n`);
      }
    }
    expect(problems).toEqual([]);
  }, 2 * SUITE_LIMIT_MS + 5 * MINUTE); // deadline: the two nested runs are bounded at three hours each, so the test is given both and a few minutes to read them
});
