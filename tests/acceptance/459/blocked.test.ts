import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { expect, it } from 'vitest';
import {
  AC, LANE_RUNNER, REPO, TIMEOUT, TOOL, arr, at, fixtureName, installRunner, lightFixtures, list, obj, oracleWorld, promote, reasonOf,
  removeRunner, room, rowOf, runOracle, toolOf, toolPlan, WHITE_ROOM, type JsonObject,
} from './helpers.ts';

const FLAGGED = [...lightFixtures().map((spec) => fixtureName(spec.slug)), WHITE_ROOM].sort();
const asksOf = (record: JsonObject) => arr(record['asks'], "the oracle record's asks");
const checkoutStatus = (): string => spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: REPO, encoding: 'utf8' }).stdout;

function expectBlockedWithOneAsk(record: JsonObject, code: string): void {
  for (const name of FLAGGED) {
    const row = rowOf(record, name);
    expect(row['verdict'], `${name} reads BLOCKED`).toBe('BLOCKED');
    expect(reasonOf(toolOf(row)), `${name}'s ${TOOL} reason`).toMatch(new RegExp(`^${code}`));
  }
  const asks = asksOf(record);
  expect(asks.length, `one ask for the missing ${TOOL}: ${JSON.stringify(asks)}`).toBe(1);
  const ask = obj(asks[0], 'the ask');
  expect(ask['tool']).toBe(TOOL);
  expect(String(ask['what'] ?? ''), 'the ask names the unblock step').not.toBe('');
  expect(arr(ask['fixtures'], "the ask's fixtures").map(String).sort()).toEqual(FLAGGED);
}

it(`${AC[1]} a missing runner blocks every fixture flagged for its tool with one ask, raised once and cleared once the runner is back`, () => {
  const w = oracleWorld([...lightFixtures(), room()], { [TOOL]: toolPlan() });
  removeRunner(w, TOOL);
  expectBlockedWithOneAsk(runOracle(w), 'runner_missing');

  const again = runOracle(w);
  expect(asksOf(again), 'the same cause raises no second ask').toEqual([]);
  for (const name of FLAGGED) expect(rowOf(again, name)['verdict'], `${name} stays BLOCKED`).toBe('BLOCKED');

  installRunner(w, TOOL);
  const back = runOracle(w);
  expect(asksOf(back)).toEqual([]);
  for (const name of FLAGGED) expect(rowOf(back, name)['verdict'], `${name} runs once the runner is back`).not.toBe('BLOCKED');

  removeRunner(w, TOOL);
  expect(asksOf(runOracle(w)).length, 'the cleared ask is raised again when the runner goes again').toBe(1);
}, TIMEOUT);

it(`${AC[1]} a missing tool blocks its fixtures with one ask, the shipped lane's runners live outside the checkout, a run writes nothing into it, and promote refuses an oracle fixture`, () => {
  const shipped = obj(obj(list()['lanes'], 'the shipped lanes')['oracle'], 'the shipped oracle lane');
  expect(shipped['runner']).toEqual(LANE_RUNNER);
  const tools = obj(shipped['tools'], 'the shipped oracle tools');
  expect(obj(tools[TOOL], `the shipped ${TOOL}`)['runner']).toBe('~/.deepbuild/oracle-runners/outside-1/run');
  for (const [tool, entry] of Object.entries(tools)) {
    const runner = String(obj(entry, tool)['runner']);
    const path = runner.startsWith('~/') ? join(homedir(), runner.slice(2)) : resolve(REPO, runner);
    expect(path.startsWith(REPO + sep), `${tool}'s runner ${runner} is kept outside the checkout`).toBe(false);
  }

  const w = oracleWorld([...lightFixtures(), room()], { [TOOL]: toolPlan('1.0', '1.0', { default: { missing: 'the outside renderer is not installed' } }) });
  const before = checkoutStatus();
  const record = runOracle(w);
  expect(checkoutStatus(), 'the oracle lane writes nothing into the checkout').toBe(before);
  expectBlockedWithOneAsk(record, 'tool_missing');

  expect(promote(w, WHITE_ROOM, at())).toMatchObject({ outcome: 'refused', code: 'oracle_never_must_pass' });
}, TIMEOUT);
