import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { factors, focusPanel, loopingPanel, placedPanel, writePanel } from './panels.mjs';
import { appWithRuntime, childPids, runJson, scratch, serve, textsOf } from './runtime.mjs';

const AREA = [120, 110, 500, 400];
const PING_MS = 250;

function checkArgv(panel, out, updates) {
  return [appWithRuntime(), 'panel-check', '--panel', panel, '--origin', 'agent_built', '--window', '1512x982', '--scale', '2', '--panel-area', AREA.join(','), '--updates', String(updates), '--out', out];
}

async function opened(panel) {
  const session = serve(checkArgv(panel, join(scratch('serve'), 'check.json'), 1));
  const ready = await session.next((value) => value.ready === true);
  assert.ok(ready, 'panel-check --serve never said ready');
  assert.equal(ready.value.hostPid ?? null, null, `a panel host process ${ready.value.hostPid} still runs the panel`);
  assert.deepEqual(childPids(session.child.pid), [], 'the app started a second process for the panel');
  return session;
}

async function invalidateWhilePinging(session) {
  session.send({ cmd: 'invalidate' });
  const pingedAt = session.send({ cmd: 'ping', seq: 7 });
  const pong = await session.next((value) => value.pong === 7, 15_000);
  const update = await session.next((value) => 'tree' in value || 'error' in value, 15_000);
  return { pongMs: pong ? pong.ms - pingedAt : Infinity, update: update?.value ?? null };
}

test('#4375.0a4d3ceb a panel that loops forever is trapped by fuel while the app answers a ping within 250 ms', async (t) => {
  const shape = factors();
  const session = await opened(writePanel(loopingPanel(shape, { forever: true })));
  t.after(() => session.close());
  const { pongMs, update } = await invalidateWhilePinging(session);
  assert.ok(pongMs <= PING_MS, `the app answered a ping ${pongMs.toFixed(1)} ms after it was sent while the panel looped`);
  assert.equal(update?.error, 'fuel', `the looping update ended as ${JSON.stringify(update)}, not a fuel trap`);
  session.send({ cmd: 'ping', seq: 8 });
  assert.ok(await session.next((value) => value.pong === 8), 'the app stopped answering after the trap');
});

test('#4375.0a4d3ceb planted: a panel that loops 100,000 times is not trapped and sends its computed text', async (t) => {
  const shape = factors();
  const session = await opened(writePanel(loopingPanel(shape, { forever: false })));
  t.after(() => session.close());
  const { update } = await invalidateWhilePinging(session);
  assert.ok(update?.tree, `a finite loop was refused: ${JSON.stringify(update)}`);
  assert.ok(textsOf(update.tree).includes(shape.marker), `the tree lacks the computed ${shape.marker}`);
});

test('#4375.0a4d3ceb a panel that places a node left of its area is refused as outside_panel', () => {
  const shape = factors();
  const out = join(scratch('outside'), 'check.json');
  const ran = runJson(checkArgv(writePanel(placedPanel(shape, { left: `-(${shape.a} * ${shape.b})` })), out, 2), out);
  assert.equal(ran.status, 1, `panel-check exited ${ran.status}: ${ran.stderr.slice(-600)}`);
  assert.equal(ran.output?.result, 'fail');
  assert.ok(ran.output.violations.some((violation) => violation.kind === 'outside_panel' && violation.bounds[0] < AREA[0]), `no outside_panel violation left of the area: ${JSON.stringify(ran.output.violations)}`);
});

test('#4375.0a4d3ceb planted: the same panel placed inside its area passes with its computed text', () => {
  const shape = factors();
  const out = join(scratch('inside'), 'check.json');
  const ran = runJson(checkArgv(writePanel(placedPanel(shape, { left: '10' })), out, 2), out);
  assert.equal(ran.status, 0, `panel-check exited ${ran.status}: ${JSON.stringify(ran.output?.violations)} ${ran.stderr.slice(-600)}`);
  assert.ok(ran.output.trees.every((tree) => textsOf(tree).includes(shape.marker)), `a tree lacks the computed ${shape.marker}`);
});

test('#4375.0a4d3ceb a panel moves focus only on a fresh press serial: a timer\'s move and a spent serial\'s move are refused', async (t) => {
  const session = await opened(writePanel(focusPanel(factors())));
  t.after(() => session.close());
  const ask = async (command, match) => { session.send(command); return (await session.next(match))?.value; };
  await new Promise((resolve) => { setTimeout(resolve, 300); });
  assert.notEqual((await ask({ cmd: 'focus_owner' }, (value) => 'owner' in value))?.owner, 'panel', 'a timer moved focus with no serial');
  let log = await ask({ cmd: 'focus_log' }, (value) => 'moves' in value);
  assert.ok(log?.moves?.some((move) => move.serial === null && move.result === 'refused'), `the timer's move isn't refused: ${JSON.stringify(log)}`);
  const first = await ask({ cmd: 'press', id: 'go' }, (value) => 'serial' in value);
  assert.ok(Number.isInteger(first?.serial), `a press gave no serial: ${JSON.stringify(first)}`);
  assert.equal((await ask({ cmd: 'focus_owner' }, (value) => 'owner' in value))?.owner, 'panel', 'a press with a fresh serial did not move focus');
  await ask({ cmd: 'blur' }, (value) => Object.keys(value).length === 0);
  await new Promise((resolve) => { setTimeout(resolve, 600); });
  assert.notEqual((await ask({ cmd: 'focus_owner' }, (value) => 'owner' in value))?.owner, 'panel', 'a spent serial moved focus again');
  log = await ask({ cmd: 'focus_log' }, (value) => 'moves' in value);
  assert.ok(log?.moves?.some((move) => move.serial === first.serial && move.result === 'refused'), `the spent serial's move isn't refused: ${JSON.stringify(log)}`);
});
