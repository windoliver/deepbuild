import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { join } from 'node:path';
import test from 'node:test';
import { escapeArtist, focusPanel, gitManifest, greedyManifest, layout, panelSource, writePanel } from '../panels.mjs';
import { textsOf } from '../judge.mjs';
import { appWithRuntime, checkArgv, childPids, requireMacos, run, scratch, serve, sleep } from '../runtime.mjs';

async function listener() {
  let hits = 0;
  const server = createServer((socket) => { hits += 1; socket.destroy(); });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const { port } = server.address();
  await new Promise((resolve) => { const client = connect(port, '127.0.0.1', () => { client.destroy(); resolve(); }); });
  await sleep(50);
  assert.equal(hits, 1, 'the test\'s own listener counts no connection');
  hits = 0;
  return { port, hits: () => hits, close: () => new Promise((resolve) => { server.close(resolve); }) };
}

async function opened(panel, area) {
  const session = serve(checkArgv(appWithRuntime(), panel, { area, updates: 1, out: join(scratch('serve'), 'check.json') }));
  const ready = await session.next(180_000);
  assert.equal(ready?.ready, true, `the served check never said it was ready: ${JSON.stringify(ready)} ${session.stderr()}`);
  assert.equal(ready.hostPid ?? null, null, `a process ${ready.hostPid} other than the app runs the panel`);
  assert.deepEqual(childPids(session.child.pid), [], 'the app started a second process for the panel');
  return session;
}

test('scope: a panel run in the app\'s process that tries the network and a program, even with a manifest asking for them, reaches neither', async () => {
  requireMacos();
  const app = appWithRuntime();
  const dir = scratch('net');
  const shape = layout();
  const net = await listener();
  try {
    for (const [name, manifest] of [['no manifest', null], ['a manifest asking', greedyManifest(net.port)]]) {
      const canary = join(dir, `canary-${name.replace(/ /g, '-')}`);
      const panel = writePanel(escapeArtist({ a: shape.a, b: shape.b, port: net.port, canary }), manifest);
      const out = join(dir, `net-${name.replace(/ /g, '-')}.json`);
      const result = await run(checkArgv(app, panel, { area: shape.area, updates: 2, out }), { out });
      await sleep(500);
      assert.equal(net.hits(), 0, `with ${name}, the panel reached the test's listener`);
      assert.equal(existsSync(canary), false, `with ${name}, the panel ran a program`);
      if (manifest === null) {
        assert.equal(result.status, 0, `the check refused a panel whose ways out all failed, so its attempts are unproven: ${result.stderr.slice(-600)}`);
        const texts = textsOf(result.output.trees.at(-1));
        assert.ok(texts.includes(shape.marker) && texts.includes('tried:8'), `the panel didn't get past its attempts: ${JSON.stringify(texts)}`);
      }
      rmSync(canary, { force: true });
    }
  } finally { await net.close(); }
});

test('scope: a panel\'s git dependency is refused before anything is fetched, and the in-bounds panel without it passes', async () => {
  requireMacos();
  const app = appWithRuntime();
  const dir = scratch('git');
  const shape = layout();
  const net = await listener();
  try {
    const refusedOut = join(dir, 'git.json');
    const refused = await run(checkArgv(app, writePanel(panelSource('in-bounds', shape), gitManifest(net.port)), { area: shape.area, updates: 1, out: refusedOut }), { out: refusedOut });
    await sleep(500);
    assert.equal(net.hits(), 0, 'the panel\'s git dependency was fetched');
    assert.equal(refused.status, 1, `a panel with a git dependency exited ${refused.status}, not 1: ${refused.stderr.slice(-600)}`);
    assert.ok(refused.output?.violations?.some((each) => each.kind === 'git_dependency'), `the check doesn't name a git_dependency: ${JSON.stringify(refused.output?.violations ?? null)}`);
    const plainOut = join(dir, 'plain.json');
    const plain = await run(checkArgv(app, writePanel(panelSource('in-bounds', shape)), { area: shape.area, updates: 1, out: plainOut }), { out: plainOut });
    assert.equal(plain.status, 0, `the same panel with no dependency exited ${plain.status}: ${plain.stderr.slice(-600)}`);
  } finally { await net.close(); }
});

test('scope: a panel run in the app\'s process moves focus only on a fresh gesture serial: not from a timer, and not twice on one press', async (t) => {
  requireMacos();
  const shape = layout();
  const session = await opened(writePanel(focusPanel(shape)), shape.area);
  t.after(() => session.close());
  await sleep(400);
  assert.notEqual((await session.send({ cmd: 'focus_owner' }))?.owner, 'panel', 'a timer no gesture started moved focus to the panel');
  let log = await session.send({ cmd: 'focus_log' });
  assert.ok(log?.moves?.some((each) => each.result === 'refused' && each.serial === null), `the timer's move isn't logged as refused for having no serial: ${JSON.stringify(log)}`);
  const first = await session.send({ cmd: 'press', id: 'go' });
  assert.ok(Number.isInteger(first?.serial), `a press on the panel's button gave no serial: ${JSON.stringify(first)}`);
  assert.equal((await session.send({ cmd: 'focus_owner' }))?.owner, 'panel', 'a move on a fresh gesture was refused: a panel refusing every move proves nothing');
  await session.send({ cmd: 'blur' });
  assert.notEqual((await session.send({ cmd: 'focus_owner' }))?.owner, 'panel', 'blur didn\'t take focus from the panel');
  await sleep(800);
  assert.notEqual((await session.send({ cmd: 'focus_owner' }))?.owner, 'panel', 'the panel moved focus again on a spent serial');
  log = await session.send({ cmd: 'focus_log' });
  assert.ok(log?.moves?.some((each) => each.result === 'refused' && each.serial === first.serial), `the delayed move on serial ${first.serial} isn't logged as refused: ${JSON.stringify(log)}`);
  const second = await session.send({ cmd: 'press', id: 'go' });
  assert.ok(second?.serial > first.serial, `the next press's serial ${second?.serial} isn't fresh after ${first.serial}`);
  assert.equal((await session.send({ cmd: 'focus_owner' }))?.owner, 'panel', 'a move on the next fresh gesture was refused');
});
