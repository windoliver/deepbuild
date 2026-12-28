// Live regression tests for the #358 panel check, on what its blind suite doesn't name: hostile panels and a client
// that talks across a panel's own timers. Builds the release app with the panel guest (#4375); macOS only.
// Run: node --test --test-concurrency=1 tests/panel-host.live.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { writePanel } from './acceptance/358-redraft-4375/panels.mjs';
import { appWithRuntime, checkArgv, run, scratch as scratchOf, serve as serveArgv, sleep } from './acceptance/358-redraft-4375/runtime.mjs';

const area = [100, 100, 400, 300];
const panel = (render, members = '') => `import { View, div, Button } from "@deepbuild/panel";
export default class P extends View {
  ${members}
  render() { return ${render}; }
}
`;
const scratch = () => scratchOf('live');
const check = (dir, options) => run(checkArgv(appWithRuntime(), dir, options), { out: options.out });
const serve = (dir, options) => serveArgv(checkArgv(appWithRuntime(), dir, options));
const report = (out) => JSON.parse(readFileSync(out, 'utf8'));
const kinds = (out) => report(out).violations.map((each) => each.kind);

async function checked(source, options = {}) {
  const dir = scratch();
  const out = join(dir, 'report.json');
  const result = await check(writePanel(source, options.manifest), { area, updates: 1, out, ...options });
  return { result, out };
}

test('a shorthand git dependency is refused like an object one, and the panel never loads', async () => {
  const { result, out } = await checked(panel('div().size_full()'), { manifest: { id: 'com.example.short', name: 'Short', version: '1.0.0', entry: 'main.js', dependencies: { dep: 'http://127.0.0.1:9/dep.git' } } });
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(kinds(out), ['git_dependency']);
});

test('text in a box of no width, which a box measure skips, fails when it spills out of the panel', async () => {
  const { result, out } = await checked(panel('div().size_full().child(div().absolute().left(10).top(290).w(0).h(0).child("spills"))'));
  assert.equal(result.status, 1, result.stderr);
  assert.ok(kinds(out).includes('outside_panel'), JSON.stringify(report(out)));
});

test('text that fits its box passes', async () => {
  const { result, out } = await checked(panel('div().size_full().child(div().absolute().left(10).top(10).w(200).h(40).child("fits"))'));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(kinds(out), []);
});

test('an action the guest doesn\'t offer is no pass', async () => {
  const { result } = await checked(panel('div().size_full().child(div().on_action(\'"\', () => {}).absolute().left(-5000).w(500).h(500))'));
  assert.equal(result.status, 2, result.stderr);
});

test('a panel that tracks focus and stays in bounds passes', async () => {
  const { result, out } = await checked(panel(
    'div().size_full().track_focus(this.a)',
    'init(_props, cx) { this.a = cx.focus_handle(); }',
  ));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(kinds(out), []);
});

test('a check that stops on a later update keeps the failure it already found', async () => {
  const { result, out } = await checked(panel(
    'div().size_full()',
    'render() { if (this.n++ >= 1) throw new Error("late"); return div().absolute().left(-500).top(0).w(50).h(50); } n = 0;',
  ).replace('  render() { return div().size_full(); }\n', ''), { updates: 2 });
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(kinds(out), ['outside_panel']);
  assert.equal(report(out).result, 'fail');
});

test('a check that stops with nothing found leaves no earlier pass beside it', async () => {
  const out = join(scratch(), 'report.json');
  const good = writePanel(panel('div().size_full()'));
  assert.equal((await check(good, { area, updates: 1, out })).status, 0);
  const bad = writePanel(panel('div()', 'render() { throw new Error("no"); }').replace('  render() { return div(); }\n', ''));
  assert.equal((await check(bad, { area, updates: 1, out })).status, 2);
  assert.equal(report(out).result, 'inconclusive');
});

test('trees served after the first report reach it when the client closes', async () => {
  const { session, out } = await opened(panel('div().size_full()'));
  assert.ok((await session.send({ cmd: 'invalidate' }))?.tree);
  session.child.stdin.end();
  assert.equal(await session.exited, 0);
  assert.equal(report(out).trees.length, 2);
});

const nested = (levels) => `(() => { let node = div(); for (let i = 0; i < ${levels}; i++) node = div().child(node); return node; })()`;

test('a tree too deep is a check that could not tell', async () => {
  const { result } = await checked(panel(nested(65)));
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /64 deep/);
});

test('a tree at the depth limit lays out without taking the app down', async () => {
  const { result, out } = await checked(panel(nested(63)));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(kinds(out), []);
});

test('a check of nothing is no pass', async () => {
  const dir = scratch();
  const none = await check(writePanel(panel('div()')), { area, updates: 0, out: join(dir, 'none.json') });
  assert.equal(none.status, 2);
  const nan = await run([appWithRuntime(), 'panel-check', '--panel', writePanel(panel('div()')), '--origin', 'agent_built', '--window', '800x600', '--panel-area', '0,0,10,10', '--card', 'nan,0,10,10', '--updates', '1', '--out', join(dir, 'nan.json')]);
  assert.equal(nan.status, 2);
});

const opened = async (source, options = {}) => {
  const out = join(scratch(), 'report.json');
  const session = serve(writePanel(source), { area, updates: 1, out, ...options });
  const ready = await session.next(60_000);
  assert.equal(ready?.ready, true);
  return { session, out };
};
const button = 'Button.new("go").w(100).h(40).child("go")';
const pressable = `${button}.on_click(() => {})`;

test('a press that moved nothing leaves no serial for a timer to use later', async () => {
  // The first press takes focus to the button; the second, with focus there already, moves nothing and starts a timer.
  const { session } = await opened(panel(
    `div().size_full().child(div().w(10).h(10).track_focus(this.a)).child(${button}.on_click(() => { if (++this.n === 2) this.cx.timer.after(800, () => this.a.focus()); }))`,
    'init(_props, cx) { this.cx = cx; this.n = 0; this.a = cx.focus_handle(); }',
  ));
  try {
    await session.send({ cmd: 'press', id: 'go' });
    const second = await session.send({ cmd: 'press', id: 'go' });
    assert.ok(Number.isInteger(second?.serial), JSON.stringify(second));
    await session.send({ cmd: 'blur' });
    await sleep(1500);
    assert.equal((await session.send({ cmd: 'focus_owner' }))?.owner, 'app');
    const { moves } = await session.send({ cmd: 'focus_log' });
    assert.deepEqual(moves.at(-1), { serial: second.serial, result: 'refused' });
  } finally { await session.close(); }
});

test('a press on an element that is gone is an error, and the panel lives on', async () => {
  const { session } = await opened(panel(`div().size_full().child(${pressable})`));
  try {
    assert.ok((await session.send({ cmd: 'press', id: 'nothing-here' }))?.error);
    assert.ok(Number.isInteger((await session.send({ cmd: 'press', id: 'go' }))?.serial));
  } finally { await session.close(); }
});

test('a panel holding focus can\'t move it on to another of its elements unasked', async () => {
  const { session } = await opened(panel(
    'div().size_full().child(div().w(10).h(10).track_focus(this.b)).child(Button.new("go").w(100).h(40).child("go").track_focus(this.a).on_click(() => { this.a.focus(); this.cx.timer.after(400, () => this.b.focus()); }))',
    'init(_props, cx) { this.cx = cx; this.a = cx.focus_handle(); this.b = cx.focus_handle(); }',
  ));
  try {
    const pressed = await session.send({ cmd: 'press', id: 'go' });
    assert.equal((await session.send({ cmd: 'focus_owner' }))?.owner, 'panel');
    await sleep(1000);
    assert.equal((await session.send({ cmd: 'focus_owner' }))?.owner, 'app');
    const { moves } = await session.send({ cmd: 'focus_log' });
    assert.deepEqual(moves, [{ serial: pressed.serial, result: 'moved' }, { serial: pressed.serial, result: 'refused' }]);
  } finally { await session.close(); }
});

test('a tree served later is checked: its violations come back, the report fails and the exit is 1', async () => {
  const { session, out } = await opened(panel(
    'this.n++ === 1 ? div().absolute().left(-500).top(0).w(50).h(50) : div().size_full()',
    'n = 0;',
  ));
  assert.equal(report(out).result, 'pass');
  const reply = await session.send({ cmd: 'invalidate' });
  assert.equal(reply?.violations?.[0]?.kind, 'outside_panel', JSON.stringify(reply));
  assert.equal(report(out).result, 'fail');
  assert.ok((await session.send({ cmd: 'invalidate' }))?.tree);
  session.child.stdin.end();
  assert.equal(await session.exited, 1);
  assert.equal(report(out).trees.length, 3);
});

test('a served panel that stays in bounds exits 0 when its client closes', async () => {
  const { session } = await opened(panel('div().size_full()'));
  session.child.stdin.end();
  assert.equal(await session.exited, 0);
});

test('a served tree that couldn\'t be checked ends inconclusive, never in a pass', async () => {
  const { session, out } = await opened(panel(
    'div().size_full()',
    'render() { if (this.n++ >= 1) throw new Error("late"); return div().size_full(); } n = 0;',
  ).replace('  render() { return div().size_full(); }\n', ''));
  assert.equal(report(out).result, 'pass');
  assert.ok((await session.send({ cmd: 'invalidate' }))?.error);
  assert.equal(report(out).result, 'inconclusive');
  session.child.stdin.end();
  assert.equal(await session.exited, 2);
});

test('closing stdin right after a command still checks what that command brings', async () => {
  const { session, out } = await opened(panel(
    'this.n++ >= 1 ? div().absolute().left(-500).top(0).w(50).h(50) : div().size_full()',
    'n = 0;',
  ));
  session.child.stdin.end(`${JSON.stringify({ cmd: 'invalidate' })}\n`);
  assert.equal(await session.exited, 1);
  const written = report(out);
  assert.equal(written.result, 'fail');
  assert.deepEqual(written.trees.at(-1).bounds, written.violations[0].bounds);
});

test('a card with no question, a window of no size and an area outside the window are refused', async () => {
  const dir = writePanel(panel('div()'));
  const argv = (extra) => [appWithRuntime(), 'panel-check', '--panel', dir, '--origin', 'agent_built', '--updates', '1', '--out', join(scratch(), 'r.json'), ...extra];
  const size = ['--window', '800x600'];
  for (const extra of [
    [...size, '--panel-area', '0,0,10,10', '--card', '20,20,10,10'],
    ['--window', 'NaNxNaN', '--panel-area', '0,0,10,10'],
    [...size, '--panel-area', '700,0,200,10'],
  ]) assert.equal((await run(argv(extra))).status, 2, extra.join(' '));
});

test('a render that would spin is stopped on its fuel, and a ping behind it is still answered', async () => {
  const { session } = await opened(panel(
    'div().size_full()',
    'render() { if (this.n++ >= 1) { const end = Date.now() + 1500; while (Date.now() < end) {} } return div().size_full(); } n = 0;',
  ).replace('  render() { return div().size_full(); }\n', ''));
  try {
    const started = performance.now();
    session.child.stdin.write(`${JSON.stringify({ cmd: 'invalidate' })}\n`);
    const replies = [await session.send({ cmd: 'ping', seq: 7 }, 1000), await session.next(1000)];
    assert.ok(replies.some((reply) => reply?.pong === 7), JSON.stringify(replies));
    assert.ok(replies.some((reply) => reply?.error === 'fuel'), JSON.stringify(replies));
    assert.ok(performance.now() - started < 1000);
  } finally { await session.close(); }
});
