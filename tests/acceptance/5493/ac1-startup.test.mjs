import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROVIDERS, ROOT } from './boundary.mjs';
import { freshHome, loadLogger, preloadOf, settle, startHub } from './hub.mjs';

const NEEDED_AT_START = ['github', 'otlp'];
const homes = [];
after(() => { for (const at of homes) at.remove(); });

async function providersLoadedByReady(eager = []) {
  const at = freshHome();
  homes.push(at);
  const logger = loadLogger(at);
  const preloads = [logger.file];
  if (eager.length) preloads.push(preloadOf(at, 'eager', eager.map((name) => `await import(${JSON.stringify(pathToFileURL(join(ROOT, `packages/${name}/dist/index.js`)).href)});`).join('\n')));
  const hub = await startHub(at, preloads);
  try {
    await settle();
  } finally {
    await hub.stop();
  }
  const urls = logger.loaded();
  assert.ok(urls.some((u) => u.endsWith('/packages/hub/dist/core.js')), 'BLOCKED: the start never loaded the hub core, so it is not the hub\'s start');
  return PROVIDERS.filter((name) => urls.some((u) => u.includes(`/packages/${name}/dist/`)));
}

const lazy = (loaded) => assert.deepEqual(loaded.filter((name) => !NEEDED_AT_START.includes(name)), [],
  `AC1: by its ready line and five seconds after, the hub loaded these providers, of which only ${NEEDED_AT_START.join(' and ')} serve its start: ${loaded.join(', ')}`);

test('AC1 a hub started on a fresh home loads neither the command check nor the review check before a check needs them, and no provider the base did not load at start', { timeout: 600_000 }, async (t) => {
  const loaded = await providersLoadedByReady();
  t.diagnostic(`providers loaded by ready: ${loaded.join(', ') || 'none'}`);
  lazy(loaded);
});

test('AC1 twin: a hub that loads the command and review checks eagerly at its start fails the startup check', { timeout: 600_000 }, async () => {
  const loaded = await providersLoadedByReady(['checks-command', 'checks-review']);
  assert.throws(() => lazy(loaded), /checks-command, checks-review/);
});
