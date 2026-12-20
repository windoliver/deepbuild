import { expect, it } from 'vitest';
import { deep, stagedAndVerified, startHub, type Hub } from './hub.ts';
import { digestOf, plainPackage, restamped, showsFingerprint, signedPackage, type Signed } from './packages.ts';
import { boundKeys, installedIds } from './world.ts';

const REPLACES = '#4477.e4876d98';
const FIRST_KEY = '#4477.c1f2d675';

async function youInstall(hub: Hub, folder: string): Promise<void> {
  const ran = await deep(hub, ['install', folder]);
  if (ran.code !== 0) throw Error(`BLOCKED: deep install exited ${ran.code}: ${ran.out.slice(-800)}`);
}

it(`${REPLACES} an agent-built package replaces an installed one only after your yes to the card naming its digest and what it replaces, and that yes doesn't cover other files with a longer replaced list`, async () => {
  const hub = await startHub();
  for (const id of ['acme/xray', 'acme/yank', 'acme/zinc']) await youInstall(hub, plainPackage(id));

  const relayed = plainPackage('acme/relay', { replaces: ['acme/xray'] });
  const relay = await stagedAndVerified(hub, relayed, digestOf(relayed));
  expect(relay.card, 'the card names the package digest').toContain(relay.digest);
  expect(relay.card, 'the card names what it replaces').toContain('acme/xray');
  expect((await relay.activate()).result?.status, 'with no answer, it is not activated').not.toBe('activated');
  expect(installedIds(hub.root), 'with no answer, nothing is replaced').toEqual(['acme/xray', 'acme/yank', 'acme/zinc']);
  await relay.sayYes();
  expect(await relay.activate(), 'after your yes, it is activated').toMatchObject({ result: { status: 'activated' } });
  expect(installedIds(hub.root), 'after your yes, it replaced acme/xray alone').toEqual(['acme/relay', 'acme/yank', 'acme/zinc']);

  const swapped = plainPackage('acme/swap', { replaces: ['acme/yank'] });
  const swap = await stagedAndVerified(hub, swapped, digestOf(swapped));
  await swap.sayYes();
  restamped(swap.folder, { replaces: ['acme/yank', 'acme/zinc'] });
  expect((await swap.activate()).result?.status, 'a yes to other bytes and a shorter replaced list activates nothing').not.toBe('activated');
  expect(installedIds(hub.root), 'a yes to other bytes and a shorter replaced list replaces nothing').toEqual(['acme/relay', 'acme/yank', 'acme/zinc']);
}, 600_000);

it(`${FIRST_KEY} a publisher key seen for the first time is trusted only after a confirmation on the trusted path that shows its fingerprint and the package digest, for your deep install and for a package an agent built`, async () => {
  const hub = await startHub();
  const shows = (words: string[], signed: Signed): boolean => words.some((text) => showsFingerprint(text, signed.raw) && text.includes(signed.digest));

  const yours = signedPackage('acme/yours');
  hub.confirms(false);
  await deep(hub, ['install', yours.folder]);
  expect([boundKeys(hub.root), installedIds(hub.root)], 'with the prompt cancelled, no key is trusted and nothing is installed').toEqual([{}, []]);
  hub.confirms(true);
  const seen = hub.prompts().length;
  await deep(hub, ['install', yours.folder]);
  if (!('acme/yours' in boundKeys(hub.root))) await deep(hub, ['install', '--trust-key', yours.folder]);
  expect(boundKeys(hub.root), 'once you confirm, the key is trusted').toHaveProperty(['acme/yours']);
  const prompts = hub.prompts().slice(seen);

  const agents = signedPackage('acme/agents');
  const staged = await stagedAndVerified(hub, agents.folder, agents.digest);
  const before = hub.prompts().length;
  await staged.sayYes();
  const activated = await staged.activate();
  const agentKeyTrusted = 'acme/agents' in boundKeys(hub.root);
  const confirmations = [staged.card, ...hub.prompts().slice(before)];

  expect({ deepInstall: shows(prompts, yours), agentBuilt: !agentKeyTrusted || shows(confirmations, agents) },
    `each key trusted was shown with the package digest first; deep install's prompts: ${JSON.stringify(prompts)}; the agent-built package's card and prompts: ${JSON.stringify(confirmations).slice(0, 1500)}, its activate: ${JSON.stringify(activated.result ?? activated.error)}`).toEqual({ deepInstall: true, agentBuilt: true });
}, 600_000);
