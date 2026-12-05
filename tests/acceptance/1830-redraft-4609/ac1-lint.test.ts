import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { expect, test } from 'vitest';
import { checkout, copyScripts, idleLinesUnder, lanes, lint, listsNoneWithoutLoads, root, twins } from './helpers.ts';

const PLANTED = 'tests/acceptance/9830';

function plant(at: string, set: 'findings' | 'clean' | 'idle'): { noLoads: string[]; noIdle: string[] } {
  const from = join(twins, 'lint', set);
  const noLoads: string[] = [];
  const noIdle: string[] = [];
  const walk = (directory: string): void => {
    for (const name of readdirSync(directory)) {
      const source = join(directory, name);
      if (statSync(source).isDirectory()) {
        walk(source);
        continue;
      }
      const path = `${PLANTED}/${set}/${relative(from, source).replace(/\.txt$/, '')}`;
      mkdirSync(dirname(join(at, path)), { recursive: true });
      copyFileSync(source, join(at, path));
      readFileSync(source, 'utf8').split('\n').forEach((line, index) => {
        if (line.trimEnd().endsWith('// finding')) noLoads.push(`${path}:${index + 1}`);
        if (line.trimEnd().endsWith('// no idle')) noIdle.push(`${path}:${index + 1}`);
      });
    }
  };
  walk(from);
  return { noLoads: noLoads.sort(), noIdle: noIdle.sort() };
}

test('AC1 #1830.c80971bc the lint fails each planted judgeLimit call that gives no loads, by name, through its module, through a variable and inside a lane string, naming its file and line', () => {
  const at = checkout();
  const findings = plant(at, 'findings');
  const clean = plant(at, 'clean');
  expect(findings.noLoads, 'the planted findings').toHaveLength(8);
  expect([...findings.noIdle, ...clean.noLoads, ...clean.noIdle]).toEqual([]);
  const { result, fails, noIdle, passes, output } = lint(at);
  expect([...fails].sort(), `the lint lists exactly the planted calls that give no loads:\n${output}`).toEqual(findings.noLoads);
  expect(noIdle, `every planted call that gives loads gives idle too, so none is listed for idle:\n${output}`).toEqual([]);
  expect(result.status, output).toBe(1);
  expect(passes, `no PASS line beside a finding:\n${output}`).toBe(0);
});

test('AC1 #1830.c80971bc calls that give loads and idle or a spread, a local judgeLimit called with positional arguments, type signatures, comments, a README and a twins/ folder are not findings: the lint prints PASS loads', () => {
  const at = checkout();
  expect(plant(at, 'clean')).toEqual({ noLoads: [], noIdle: [] });
  const { result, fails, noIdle, passes, output } = lint(at);
  expect(fails, `none of the planted calls is a finding:\n${output}`).toEqual([]);
  expect(noIdle, `none of the planted calls is a finding:\n${output}`).toEqual([]);
  expect(passes, `one PASS loads line:\n${output}`).toBe(1);
  expect(result.status, output).toBe(0);
});

test('AC1 #1830.c80971bc a planted judgeLimit call that gives loads and no idle is a FAIL line naming idle with its file and line, beside the calls that give no loads, each still named "judgeLimit gives no loads"', () => {
  const at = checkout();
  const findings = plant(at, 'findings');
  const idle = plant(at, 'idle');
  expect(idle.noIdle, 'the planted calls that give loads and no idle').toHaveLength(5);
  expect(idle.noLoads).toEqual([]);
  const { result, fails, noIdle, passes, output } = lint(at);
  expect([...noIdle].sort(), `the lint names idle for exactly the planted calls that give loads and no idle:\n${output}`).toEqual(idle.noIdle);
  expect([...fails].sort(), `the calls that give no loads keep their own line:\n${output}`).toEqual(findings.noLoads);
  expect(result.status, output).toBe(1);
  expect(passes, `no PASS line beside a finding:\n${output}`).toBe(0);
});

test('AC1 #1830.c80971bc an original a redraft replaced is listed with its file and line until its redraft folder exists under the root', async () => {
  const original = 'tests/acceptance/568/judge.test.mjs';
  const redraft = 'tests/acceptance/568-redraft-1830/';
  const { redrafted } = await lanes();
  expect(redrafted?.[original], `scripts/lanes.mjs's redrafted maps ${original} to ${redraft}`).toBe(redraft);
  const calls = readFileSync(join(root, original), 'utf8').split('\n').flatMap((line, index) =>
    /\bjudgeLimit\(\{/.test(line) && !line.trimStart().startsWith('//') ? [`${original}:${index + 1}`] : []);
  expect(calls.length, `${original} calls judgeLimit`).toBeGreaterThan(0);
  const at = checkout();
  copyScripts(original, at);
  const before = lint(at);
  expect([...before.fails].sort(), `with no redraft folder under the root, each call of the original is listed:\n${before.output}`).toEqual(calls.sort());
  idleLinesUnder(before, original);
  expect(before.result.status, before.output).toBe(1);
  expect(copyScripts(redraft, at).length, `${redraft} holds the redraft's files`).toBeGreaterThan(0);
  const after = lint(at);
  idleLinesUnder(after, redraft);
  listsNoneWithoutLoads(after, `once ${redraft} exists under the root, the original is not read and the redraft's calls give loads`);
});

test('AC1 #1830.c80971bc over this checkout the lint lists none once the redrafts land, and the lint lane runs it', async () => {
  for (const at of [undefined, root]) listsNoneWithoutLoads(lint(at), `over this checkout${at ? ' (--root)' : ''}`);
  const { checks } = await lanes();
  const lane = (checks as Array<{ name: string; commands: string[][] }>).find(({ name }) => name === 'lint');
  expect(lane?.commands.some((command) => command.some((part) => String(part).replaceAll('\\', '/').endsWith('scripts/loads-lint.mjs'))), 'the lint lane (scripts/lanes.mjs checks, name lint) runs scripts/loads-lint.mjs').toBe(true);
});
