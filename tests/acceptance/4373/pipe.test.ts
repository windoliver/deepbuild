import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { checkout, journey, journeyPath, openWorld, REPO, runOptions, type World } from '../37/helpers.ts';
import { watchWhileRunning } from './helpers.ts';

let world: World;
beforeAll(async () => { world = await openWorld(); });
afterAll(async () => { await world?.close(); });

it('#4373.59e918c8 no production dependency of packages/checks-journey is playwright', () => {
  const pkg = JSON.parse(readFileSync(join(REPO, 'packages/checks-journey/package.json'), 'utf8')) as Record<string, Record<string, string> | undefined>;
  const production = ['dependencies', 'optionalDependencies', 'peerDependencies', 'bundleDependencies', 'bundledDependencies'].flatMap((field) => Object.keys(pkg[field] ?? {}));
  expect(production.filter((name) => /(^|\/)playwright(-core)?$/.test(name)), 'playwright among the production dependencies').toEqual([]);
});

it('#4373.59e918c8 a real journey run starts a browser on --remote-debugging-pipe, no Node.js driver process, and the browser listens on no TCP port', async () => {
  const { runJourney } = await journey();
  const dir = checkout();
  const { result: run, seen } = await watchWhileRunning(() => runJourney(runOptions(world, dir, journeyPath('cart-total'))));
  expect(run.outcome, `the cart journey passes: ${JSON.stringify(run.failures)}`).toBe('passed');
  expect(seen.browsers.length, 'the run started a browser').toBeGreaterThan(0);
  expect(seen.nodeDrivers, 'Node.js processes the run started besides the stack').toEqual([]);
  expect(seen.browsers.some((c) => c.includes('--remote-debugging-pipe')), 'the browser is controlled over --remote-debugging-pipe').toBe(true);
  expect(seen.browsers.filter((c) => c.includes('--remote-debugging-port')), 'browser processes asked for a debugging port').toEqual([]);
  expect(seen.listening, 'TCP ports the browser listened on').toEqual([]);
}, 120_000);
