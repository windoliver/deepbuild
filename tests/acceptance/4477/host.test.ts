import { expect, it } from 'vitest';
import { CHECK_KIND, JOB_KIND, checkPackage, jobPackage, plainPackage, signedPackage } from './packages.ts';
import { AGENT, boundKeys, installedIds, openWorld, outcomeOf } from './world.ts';

const REPLACES = '#4477.e4876d98';
const FIRST_KEY = '#4477.c1f2d675';
const PLANTED = '#4477.0a89869a';

it(`${REPLACES} ${PLANTED} an agent-built package declaring it replaces a shipped check kind, an installed package's check kind, its job kind or the package itself is refused with no approval, and what was installed stays`, async () => {
  const { host, root } = await openWorld();
  const incumbents = [checkPackage('acme/ruler'), jobPackage('acme/press'), plainPackage('acme/yank')];
  for (const from of incumbents) expect(await outcomeOf(host.install({ from, builtBy: null })), 'BLOCKED unless each incumbent installs').toBe('installed');
  const before = installedIds(root);
  const taken = { 'acme/grabs-shipped': 'unit', 'acme/grabs-check': CHECK_KIND, 'acme/grabs-job': JOB_KIND, 'acme/grabs-package': 'acme/yank' };
  const outcomes: Record<string, string> = {};
  for (const [id, slot] of Object.entries(taken)) outcomes[`${id} replacing ${slot}`] = await outcomeOf(host.install({ from: plainPackage(id, { replaces: [slot] }), builtBy: AGENT }));
  expect(Object.entries(outcomes).filter(([, outcome]) => !outcome.startsWith('refused')), 'agent-built packages that took a slot with no approval').toEqual([]);
  expect(installedIds(root), 'the incumbents, and nothing else, are installed').toEqual(before);
}, 300_000);

it(`${FIRST_KEY} ${PLANTED} an agent-built package signed by a key never seen for its ID doesn't get that key trusted by its install alone`, async () => {
  const { host, root } = await openWorld();
  const { folder } = signedPackage('acme/signed');
  const outcome = await outcomeOf(host.install({ from: folder, builtBy: AGENT }));
  expect(boundKeys(root), `no key is trusted for acme/signed with no confirmation on the trusted path (its install: ${outcome})`).not.toHaveProperty(['acme/signed']);
}, 300_000);
