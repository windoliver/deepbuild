import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { copyFixture, listener, panelKit, runCheck, scratch } from './helpers.mjs';

const DEPENDENCY = 'pad-326';

function everyFile(dir) {
  return readdirSync(dir, { withFileTypes: true, recursive: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
}

test('#326.0a9b47e1 a panel whose manifest lists a git dependency is refused at install, naming pad-326, and reaches no host', async () => {
  const port = await listener();
  try {
    const dir = copyFixture('fetched-dependency', { __PORT__: String(port.port) });
    const { status, verdict } = panelKit(dir);
    assert.notEqual(status, 0, `deep-replica --panel-kit passed it: ${JSON.stringify(verdict)}`);
    assert.equal(verdict.result, 'fail');
    assert.ok(String(verdict.names ?? '').includes(DEPENDENCY), `the refusal doesn't name ${DEPENDENCY}: ${JSON.stringify(verdict)}`);
    assert.equal(port.connections(), 0, 'installing the package reached the dependency\'s host');
  } finally {
    await port.close();
  }
});

test('#326.0a9b47e1 loading that panel makes no network request and fetches nothing to disk', async () => {
  const port = await listener();
  const home = scratch('home');
  const tmp = scratch('tmp');
  try {
    const dir = copyFixture('fetched-dependency', { __PORT__: String(port.port) });
    const ran = runCheck(dir, { env: { ...process.env, HOME: home, TMPDIR: tmp } });
    assert.equal(ran.status, 1, `panel-check exited ${ran.status}: ${ran.stderr.slice(-600)}`);
    assert.equal(ran.output?.result, 'fail');
    assert.ok(JSON.stringify(ran.output?.violations ?? []).includes(DEPENDENCY), `the load's refusal doesn't name ${DEPENDENCY}: ${JSON.stringify(ran.output?.violations)}`);
    assert.equal(port.connections(), 0, 'loading the package made a network request');
    const fetched = [...everyFile(home), ...everyFile(tmp)].filter((file) => file.includes(DEPENDENCY));
    assert.deepEqual(fetched, [], 'loading the package wrote the dependency to disk');
  } finally {
    await port.close();
  }
});

test('#326.0a9b47e1 planted twin: the same panel with no dependency passes the kit and loads', () => {
  const dir = copyFixture('fetched-dependency-twin');
  const { status, verdict } = panelKit(dir);
  assert.equal(status, 0, `the kit refused the twin with no dependency: ${JSON.stringify(verdict)}`);
  const ran = runCheck(dir);
  assert.equal(ran.status, 0, `panel-check refused the twin: ${JSON.stringify(ran.output?.violations)} ${ran.stderr.slice(-600)}`);
});
