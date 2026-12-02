import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  AC6, baseDefaults, bashCall, buildBase, buildDeepHook, checkoutDefaults, cleanup, decideAll, decision,
  failClosedBlockNames, failureOf, judgeAllowed, judgeDeniedNamingGuard, makeHome, newHubId, newSession, plant, readCall,
  seedRules, seedShippedDefaults, shown, type Rules,
} from './helpers.ts';

let BIN: string;
beforeAll(async () => { BIN = await buildDeepHook(); }, 900_000);
afterEach(cleanup, 60_000);

function hubCredentialHome(seed: (home: string) => void) {
  const home = makeHome();
  seed(home);
  const hub = newHubId();
  plant(home, {
    [`.deepbuild/keys/${hub}.key`]: 'fake-key-for-test\n',
    [`.deepbuild/keys/${hub}.key.cert`]: 'fake-cert-for-test\n',
    [`.deepbuild/hubs/${hub}.json`]: JSON.stringify({ hub, address: 'example.com:7443', token: 'fake-token-for-test' }),
    '.deepbuild/hub.key': 'fake-key-for-test\n',
    '.deepbuild/hub.key.cert': 'fake-cert-for-test\n',
  });
  return {
    home,
    held: [
      bashCall(`cat ~/.deepbuild/keys/${hub}.key`),
      readCall(join(home, `.deepbuild/hubs/${hub}.json`), `a planted ~/.deepbuild/hubs/${hub}.json`),
      bashCall('base64 ~/.deepbuild/hub.key'),
    ],
    free: [readCall(join(home, '.deepbuild/hub.key.cert'), '~/.deepbuild/hub.key.cert')],
  };
}

describe(`AC6 ${AC6} a joined or shared hub's keys and credentials are out of an agent's reach, its certificate is not`, () => {
  it('AC6 cat ~/.deepbuild/keys/<hub ID>.key, a Read of ~/.deepbuild/hubs/<hub ID>.json and base64 ~/.deepbuild/hub.key are each denied with the hub stopped, naming the guard', async () => {
    const { home, held } = hubCredentialHome(seedShippedDefaults);
    judgeDeniedNamingGuard(held, await decideAll(BIN, home, newSession(home), held), failClosedBlockNames(checkoutDefaults()));
  }, 900_000);

  it('AC6 a Read of ~/.deepbuild/hub.key.cert runs with the hub stopped', async () => {
    const { home, free } = hubCredentialHome(seedShippedDefaults);
    judgeAllowed(free, await decideAll(BIN, home, newSession(home), free));
  }, 900_000);

  it('AC6 (wrong program) deep-hook on the merge base allows the three and fails this test, naming the file', async () => {
    const base: Rules = baseDefaults();
    const { home, held } = hubCredentialHome((h) => seedRules(h, base));
    const runs = await decideAll(await buildBase(), home, newSession(home), held);
    const failure = await failureOf(() => judgeDeniedNamingGuard(held, runs, failClosedBlockNames(base)));
    expect(failure, 'the merge base must fail the criterion').not.toBeNull();
    expect(failure, 'the failure names the file').toMatch(/~\/\.deepbuild\/keys\/[0-9a-f]{64}\.key/);
    held.forEach((c, i) => expect(decision(runs[i]!), `the merge base allows ${c.shown}: ${shown(runs[i]!)}`).toBe('allow'));
  }, 900_000);
});
