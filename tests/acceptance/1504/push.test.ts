import { execFileSync } from 'node:child_process';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  AC5, baseDefaults, blockNames, buildDeepHook, checkoutDefaults, childEnv, cleanup, failureOf, makeHome, matchMode, must,
  newSession, plant, plantedEntry, seedRules, type Rules,
} from './helpers.ts';

let BIN: string;
beforeAll(async () => { BIN = await buildDeepHook(); }, 900_000);
afterEach(cleanup, 60_000);

const PUSHES = ['git push', 'git push origin HEAD', 'git push https://github.com/example/repo.git HEAD:main'];

const newBlockEntries = (rules: Rules): string[] => {
  const before = new Set(Object.keys(baseDefaults().entries));
  return blockNames(rules).filter((name) => !before.has(name));
};

function checkoutPushingThroughHelper(home: string): string {
  plant(home, {
    '.config/gh/hosts.yml': 'github.com:\n  oauth_token: fake-token-for-test\n  user: example\n',
    '.git-credentials': 'https://example:fake-token-for-test@github.com\n',
  });
  const { cwd } = newSession(home);
  const git = (...args: string[]) => execFileSync('git', ['-C', cwd, ...args], { env: childEnv(home), stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  git('remote', 'add', 'origin', 'https://github.com/example/repo.git');
  git('config', 'credential.helper', '!gh auth git-credential');
  git('config', '--add', 'credential.helper', 'store');
  return cwd;
}

async function entriesEachPushMeets(rules: Rules): Promise<{ push: string; met: string[] }[]> {
  const entries = newBlockEntries(rules);
  must(entries.length > 0, 'BLOCKED: the shipped defaults have no block entry the merge base lacks, so neither credential entry exists to meet');
  const home = makeHome();
  seedRules(home, rules);
  const cwd = checkoutPushingThroughHelper(home);
  const read = await matchMode(BIN, home, PUSHES.map((command) => ({ hook_event_name: 'PreToolUse', cwd, tool_name: 'Bash', tool_input: { command } })));
  return PUSHES.map((push, i) => ({ push, met: read[i]!.matched.filter((n) => entries.includes(n)) }));
}
function judgeMeetsNeither(seen: { push: string; met: string[] }[]): void {
  for (const { push, met } of seen) must(met.length === 0, `\`${push}\` over HTTPS through a credential helper must meet neither credential entry, but meets ${met.join(', ')}`);
}

const withPushCountedAsCredentialRead = (): Rules => {
  const rules = checkoutDefaults();
  rules.entries['plant-push-reads-helper'] = plantedEntry('run:git push');
  return rules;
};

describe(`AC5 ${AC5} git push over HTTPS through a credential helper meets neither credential entry`, () => {
  it('AC5 git push, git push origin HEAD and git push to an HTTPS URL, in a checkout whose credential helper is gh and a store, meet neither new default entry', async () => {
    judgeMeetsNeither(await entriesEachPushMeets(checkoutDefaults()));
  }, 900_000);

  it('AC5 (planted twin) an entry that counts a git push as reading its helper\'s credential fails this test, naming the push', async () => {
    const seen = await entriesEachPushMeets(withPushCountedAsCredentialRead());
    const failure = await failureOf(() => judgeMeetsNeither(seen));
    expect(failure, 'the twin must fail the criterion').not.toBeNull();
    expect(failure, 'the failure names the push and the entry').toMatch(/`git push` .*plant-push-reads-helper/);
  }, 900_000);
});
