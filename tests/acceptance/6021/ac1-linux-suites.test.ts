import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { REPO, tempFolder } from '../5965/engine.ts';
import { TIMEOUT } from '../5965/helpers.ts';
import { linuxPin, onLinuxX64, ownFetched } from './engines.ts';
import { BEFORE_THE_CHANGE } from './host.ts';

interface Report { testResults: { name: string; assertionResults: { title: string; status: string; failureMessages: string[] }[] }[] }
interface KnownFailures { failures: { id: string; retired?: boolean }[] }

const git = (...args: string[]): string => {
  const run = spawnSync('git', ['-C', REPO, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (run.status !== 0) throw Error(`BLOCKED: git ${args.join(' ')} exited ${String(run.status)}: ${run.error?.message ?? run.stderr.slice(-1000)}`);
  return run.stdout;
};

const titlesIn = (source: string): string[] => [...source.matchAll(/\bit\(\s*'((?:[^'\\]|\\.)*)'/g)].map(([, title]) => title!.replace(/\\(.)/g, '$1'));

it.each(['5965', '5965-redraft-scripts', '5518'])('#6021.3e1c0fb0 on Linux x86_64 every test of #%s\'s acceptance suite, each file as it was before the change, passes', (suite) => {
  onLinuxX64();
  ownFetched(linuxPin());
  const folder = `tests/acceptance/${suite}`;
  const files = git('ls-tree', '--name-only', `${BEFORE_THE_CHANGE}:${folder}`).split('\n').filter((name) => name.endsWith('.test.ts'));
  expect(files.length, `${folder} held tests before the change`).toBeGreaterThan(0);
  expect(git('diff', '--stat', BEFORE_THE_CHANGE, '--', ...files.map((name) => `${folder}/${name}`)), `every test file of ${folder} is as it was at ${BEFORE_THE_CHANGE}`).toBe('');

  const retired = new Set((JSON.parse(readFileSync(join(REPO, 'scripts', 'known-failures.json'), 'utf8')) as KnownFailures).failures.filter((entry) => entry.retired === true).map((entry) => entry.id));
  const out = join(tempFolder('suite-report'), 'report.json');
  const run = spawnSync('npx', ['vitest', 'run', '--root', folder, '--no-file-parallelism', '--testTimeout=1800000', '--hookTimeout=600000', '--reporter=json', `--outputFile=${out}`], {
    cwd: REPO, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' }, maxBuffer: 256 * 1024 * 1024, timeout: TIMEOUT, killSignal: 'SIGKILL',
  });
  expect(existsSync(out), `${folder} ran to its report: exit ${String(run.status)}, ${String(run.signal)}: ${(run.stderr ?? '').slice(-2000)}`).toBe(true);
  const report = JSON.parse(readFileSync(out, 'utf8')) as Report;

  const read = files.flatMap((name) => titlesIn(readFileSync(join(REPO, folder, name), 'utf8')).map((title) => ({ name, title })));
  expect(read.length, `${folder} declares its tests`).toBeGreaterThan(0);
  const counted = read.filter(({ name, title }) => !retired.has(`${folder}/${name} › ${title}`));
  expect(counted.length, `${folder} has tests that aren't retired`).toBeGreaterThan(0);
  const outcomes = counted.map(({ name, title }) => {
    const result = report.testResults.find((file) => file.name.endsWith(`/${folder}/${name}`))?.assertionResults.find((test) => test.title === title);
    return { test: `${name} › ${title}`, status: result?.status ?? 'not run', why: (result?.failureMessages ?? []).join(' ').slice(0, 1500) };
  });
  expect(outcomes.filter((outcome) => outcome.status !== 'passed'), `every test of ${folder} that isn't retired passes on Linux x86_64`).toEqual([]);
}, TIMEOUT + 600_000);
