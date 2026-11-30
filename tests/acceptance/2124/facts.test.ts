import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, statSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ID, REPO, childEnv, cleanup, run, shown, tempDir, type Ran } from './helpers.ts';

afterAll(cleanup, 60_000);

const TEST = 'tests/facts-entry.test.mjs';
const GATE_PLAY = 'packages/conformance/src/gate-play.ts';
const BY_PATH = "const FACTS = join(REPO, 'adapters/claude-code.facts.json');";

interface Tapped { ran: Ran; tests: number; passed: number }

function factsEntry(root: string): Tapped {
  const ran = run(['--test', '--test-reporter=tap', TEST], { cwd: root, env: childEnv() });
  const count = (word: string): number => Number(new RegExp(`^# ${word} (\\d+)$`, 'm').exec(ran.stdout)?.[1] ?? NaN);
  const tests = count('tests');
  const passed = count('pass');
  if (Number.isNaN(tests) || Number.isNaN(passed)) throw new Error(`BLOCKED: node --test reported no counts for ${TEST} in ${root}: ${shown(ran)}`);
  return { ran, tests, passed };
}

function copy(): string {
  const root = tempDir('copy');
  mkdirSync(join(root, 'tests'));
  cpSync(join(REPO, TEST), join(root, TEST));
  for (const name of readdirSync(join(REPO, 'packages'))) {
    const src = join(REPO, 'packages', name, 'src');
    if (statSync(src, { throwIfNoEntry: false })?.isDirectory()) cpSync(src, join(root, 'packages', name, 'src'), { recursive: true });
  }
  cpSync(join(REPO, 'adapters'), join(root, 'adapters'), { recursive: true });
  symlinkSync(join(REPO, 'node_modules'), join(root, 'node_modules'));
  if (!existsSync(join(root, GATE_PLAY))) throw new Error(`BLOCKED: ${GATE_PLAY} is not in the checkout`);
  return root;
}

describe(`${ID.facts} the conformance package reads the agents' facts through readFacts, and the facts-entry test sees every path form`, () => {
  it(`${ID.facts} ${TEST} passes on this checkout, and fails naming ${GATE_PLAY} once that file reads the facts by join(REPO, 'adapters/claude-code.facts.json')`, () => {
    const live = factsEntry(REPO);
    expect(live.tests, `${TEST} ran its tests`).toBeGreaterThan(0);
    expect({ passed: live.passed, exit: live.ran.code }, `${TEST} on this checkout: ${shown(live.ran)}`).toEqual({ passed: live.tests, exit: 0 });

    const root = copy();
    const unplanted = factsEntry(root);
    expect({ passed: unplanted.passed, exit: unplanted.ran.code }, `${TEST} on a copy of the checkout's sources, before the plant: ${shown(unplanted.ran)}`).toEqual({ passed: unplanted.tests, exit: 0 });

    appendFileSync(join(root, GATE_PLAY), `\n${BY_PATH}\n`);
    const planted = factsEntry(root);
    const text = `${planted.ran.stdout}\n${planted.ran.stderr}`;
    expect(planted.ran.code, `${TEST} with "${BY_PATH}" in ${GATE_PLAY} still passes: ${shown(planted.ran)}`).not.toBe(0);
    expect(text, `${TEST} fails without naming ${GATE_PLAY}: ${shown(planted.ran)}`).toContain(GATE_PLAY);
  }, 600_000);
});
