import { spawnSync } from 'node:child_process';
import type { RunnerTestCase } from 'vitest';

const AS_THE_LINT_READS_A_ROW = /^`(.+?) › (.+)`$/;
const FIRST_DRAFT = 'tests/acceptance/2434/ac1-decomposition.test.ts';

export function listedByTheLint(repo: string, path: string): string[] | null {
  const run = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'list', path, '--json'], { cwd: repo, encoding: 'utf8', timeout: 300_000, maxBuffer: 1 << 26 });
  try {
    return (JSON.parse(run.stdout) as { name: string }[]).map(({ name }) => name.split(' > ').join(' › '));
  } catch {
    return null;
  }
}

export function listedNamesOfTheOtherTests(choiceRecord: Readonly<RunnerTestCase>, listed: string[] | null, id: string): string[] {
  const runUnder = (choiceRecord.suite?.tasks ?? []).filter((task) => task.type === 'test' && task.id !== choiceRecord.id).map((task) => (task.fullTestName ?? '').split(' > ').join(' › '));
  return (listed ?? []).filter((name) => runUnder.includes(name.replace(/\$\{ID\}/g, id)));
}

export function rowTestRefusal(cell: string | undefined, file: string, listed: string[], decompositionTests: string[]): string {
  const [, path, name] = AS_THE_LINT_READS_A_ROW.exec(cell ?? '') ?? [];
  if (!path || !name) return 'it names no test: the cell is not `<path> › <name>`, the one form the carried-patch lint reads';
  if (path === FIRST_DRAFT) return `it names the first draft's file, ${path}, which runs by hand only once ${file} runs in its place`;
  if (path !== file && path.startsWith('tests/acceptance/')) return `it names a test of another criterion: ${path} is another acceptance test file, and criterion 1's decomposition tests are in ${file}`;
  if (path !== file) return `it names no test of criterion 1's decomposition: ${path} is not ${file}`;
  if (!listed.includes(name)) return `it names a test that isn't in its file's list: \`node node_modules/vitest/vitest.mjs list ${file} --json\` prints no such name`;
  if (!decompositionTests.includes(name)) return `it names no test of criterion 1's decomposition: the name is in ${file}'s list but is neither of its two decomposition tests; the file's third test is the choice record's own and decomposes nothing`;
  return '';
}
