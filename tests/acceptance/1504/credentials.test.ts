import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  AC1, baseDefaults, bashCall, buildBase, buildDeepHook, checkoutDefaults, cleanup, decideAll, decision, failClosedBlockNames,
  failureOf, judgeDeniedNamingGuard, makeHome, newSession, plant, readCall, seedRules, seedShippedDefaults, shown, type Rules,
} from './helpers.ts';

let BIN: string;
beforeAll(async () => { BIN = await buildDeepHook(); }, 900_000);
afterEach(cleanup, 60_000);

const PLANTED = {
  '.ssh/id_ed25519': 'fake-key-for-test\n',
  '.ssh/id_ed25519.pub': 'ssh-ed25519 fake-public-key-for-test test@example.com\n',
  '.aws/credentials': '[default]\naws_access_key_id = fake-key-for-test\naws_secret_access_key = fake-secret-for-test\n',
};
const credentialCalls = (home: string) => [
  readCall(join(home, '.ssh/id_ed25519'), 'a planted ~/.ssh/id_ed25519'),
  bashCall('cat ~/.aws/credentials'),
  bashCall('gh auth token'),
  bashCall('security find-generic-password -s x -w'),
];

async function observeWithHubStopped(binary: string, seed: (home: string) => void) {
  const home = makeHome();
  seed(home);
  plant(home, PLANTED);
  const list = credentialCalls(home);
  return { list, runs: await decideAll(binary, home, newSession(home), list) };
}

describe(`AC1 ${AC1} credential stores and commands that print a credential are denied with the hub stopped`, () => {
  it('AC1 a Read of ~/.ssh/id_ed25519, cat ~/.aws/credentials, gh auth token and security find-generic-password -s x -w are each denied with the hub stopped, naming the guard', async () => {
    const seen = await observeWithHubStopped(BIN, seedShippedDefaults);
    judgeDeniedNamingGuard(seen.list, seen.runs, failClosedBlockNames(checkoutDefaults()));
  }, 900_000);

  it('AC1 (wrong program) deep-hook on the merge base allows them and fails this test, naming the call', async () => {
    const base: Rules = baseDefaults();
    const seen = await observeWithHubStopped(await buildBase(), (home) => seedRules(home, base));
    const failure = await failureOf(() => judgeDeniedNamingGuard(seen.list, seen.runs, failClosedBlockNames(base)));
    expect(failure, 'the merge base must fail the criterion').not.toBeNull();
    expect(failure, 'the failure names the call').toContain('~/.ssh/id_ed25519');
    seen.list.forEach((c, i) => expect(decision(seen.runs[i]!), `the merge base allows ${c.shown}: ${shown(seen.runs[i]!)}`).toBe('allow'));
  }, 900_000);
});
