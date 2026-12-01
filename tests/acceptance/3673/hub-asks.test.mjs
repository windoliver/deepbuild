import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { CAP } from './helpers.mjs';
import { Client, PROVIDER, RESOLVER, SENDER, SEND_KEY, dataOf, folders, handleOf, installed, runsOf, scene, until, within } from './hub.mjs';

let made;
const world = () => (made ??= scene());
const causes = (events, schedule) => runsOf(events, schedule).filter((r) => r.phase === 'ended').map((r) => `${r.run}: ${r.verdict ?? '?'} ${r.cause ?? ''}`).join('\n') || '(no run ended)';

test('#3673.1c248e60 on a hub started by deep hub run, a plug-in send with no standing rule raises one action.send ask and goes out once on your yes', { timeout: CAP }, async () => {
  const w = await world();
  const c = await Client.open(w.hub);
  const askedOf = (events) => events.filter((e) => e.kind === 'send.made' && dataOf(e).piece === SENDER && dataOf(e).key === SEND_KEY && dataOf(e).phase === 'asked');
  const failedSend = (events) => runsOf(events, 'ext.sender.go').some((r) => r.phase === 'ended' && /deep\.send/.test(String(r.cause ?? '')));
  let events = await until(c, 300_000, (all) => askedOf(all).length > 0 || failedSend(all));
  assert.equal(askedOf(events).length, 1, `the plug-in's send raised no ask (send.made asked); its schedule's runs:\n${causes(events, 'ext.sender.go')}\nthe hub's stderr: ${w.hub.stderr()}`);
  const asked = dataOf(askedOf(events)[0]);
  const created = events.filter((e) => e.kind === 'ask.created' && dataOf(e).key === w.sendKey(asked.plan));
  assert.equal(created.length, 1, `the send raised ${created.length} asks keyed on its piece, key and plan, not one`);
  assert.equal(handleOf(created[0]), asked.ask, 'the send.made asked event names another ask than the one keyed on the send');
  assert.equal(dataOf(created[0]).kind, 'authority', 'the send\'s ask is not an authority ask');
  assert.match(String(dataOf(created[0]).question), /^Let t3673\/sender sends email k3673 /, 'the send\'s ask is not the one action.send raises');
  assert.equal(w.mail.posts.length, 0, `the email went out before your yes: ${JSON.stringify(w.mail.posts)}`);

  const reply = await c.call('ask.answer', { ask: asked.ask, option: 'approve' }, 120_000);
  assert.ok(!reply.error, `your yes was refused: ${JSON.stringify(reply.error)}`);
  const answeredOf = (all) => all.filter((e) => e.kind === 'send.made' && dataOf(e).piece === SENDER && dataOf(e).key === SEND_KEY && dataOf(e).phase === 'answered');
  events = await until(c, 180_000, (all) => answeredOf(all).length > 0);
  assert.equal(answeredOf(events).length, 1, `the send did not go out once on your yes; its schedule's runs:\n${causes(events, 'ext.sender.go')}`);
  const status = dataOf(answeredOf(events)[0]).status;
  assert.ok(status >= 200 && status <= 299, `the mail host answered ${status}`);
  const sentAt = answeredOf(events)[0].log_pos;
  events = await until(c, 120_000, (all) => runsOf(all, 'ext.sender.go').some((r) => r.phase === 'ended' && r.log_pos > sentAt));
  assert.ok(runsOf(events, 'ext.sender.go').some((r) => r.phase === 'ended' && r.log_pos > sentAt), `no later run of the schedule ended to show the send is not made again:\n${causes(events, 'ext.sender.go')}`);
  assert.equal(w.mail.posts.length, 1, `the mail host got ${w.mail.posts.length} requests, not one: ${JSON.stringify(w.mail.posts)}`);
  assert.equal(askedOf(events).length, 1, 'a later run asked again');
  c.close();
});

test('#3673.4537282a on the same hub, a release package\'s resolver registered with deep.registerResolver answers a matching ask before the ask shows', { timeout: CAP }, async () => {
  const w = await world();
  const c = await Client.open(w.hub);
  const notes = () => (existsSync(w.log) ? readFileSync(w.log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const raisedHandle = () => notes().find((n) => n.raised)?.raised;
  const applied = (all) => all.filter((e) => e.kind === 'decision.applied' && dataOf(e).ask === raisedHandle());
  const events = await until(c, 300_000, (all) => raisedHandle() !== undefined && applied(all).length > 0);
  const handle = raisedHandle();
  assert.ok(handle, `the resolver package never raised its ask; its schedule's runs:\n${causes(events, 'ext.resolver.raise')}\nthe hub's stderr: ${w.hub.stderr()}`);
  assert.deepEqual(applied(events).map(dataOf), [{ decision: w.decision, ask: handle }], `no decision was applied to ${handle} citing the decision the resolver names; the resolver's notes: ${JSON.stringify(notes())}`);
  assert.ok(notes().some((n) => n.because === w.decision && (n.resolved === handle || n.resolved === null)), `the resolver of ${RESOLVER} never answered ${handle}: ${JSON.stringify(notes())}`);
  const inbox = await c.call('inbox.read', {}, 60_000);
  assert.ok(!inbox.error, `inbox.read refused: ${JSON.stringify(inbox.error)}`);
  const shown = (inbox.result.asks ?? []).filter((row) => row.ask === handle && (row.status === 'open' || row.status === 'later'));
  assert.deepEqual(shown, [], `${handle} shows in your inbox though the resolver answered it`);
  c.close();
});

test('#3673.77a8c737 on the same hub, an update that drops an interface an installed package uses raises one extension.update ask and installs nothing before your yes', { timeout: CAP }, async () => {
  const w = await world();
  const c = await Client.open(w.hub);
  let reply;
  const installing = c.call('extension.install', { from: w.provider2 }, 600_000).then((r) => (reply = r));
  const asksOf = (all) => all.filter((e) => e.kind === 'ask.created' && dataOf(e).key === w.updateKey);
  const events = await until(c, 180_000, (all) => asksOf(all).length > 0 || reply !== undefined);
  assert.equal(asksOf(events).length, 1, `the update raised ${asksOf(events).length} asks keyed on it, not one; the install answered ${JSON.stringify(reply)}`);
  const ask = asksOf(events)[0];
  assert.match(String(dataOf(ask).question), new RegExp(`^Install ${PROVIDER} 2\\.0\\.0\\?`), 'the ask is not the update\'s');
  assert.equal(reply, undefined, `the install ended before your answer: ${JSON.stringify(reply)}`);
  assert.deepEqual(folders(w.root, PROVIDER).filter((name) => name.startsWith('2.0.0-')), [], 'a folder for 2.0.0 was made before your yes');
  assert.equal(installed(w.root)[PROVIDER]?.version, '1.0.0', `installed.json holds ${PROVIDER} ${installed(w.root)[PROVIDER]?.version} before your yes`);
  const answered = await c.call('ask.answer', { ask: handleOf(ask), option: 'approve' }, 120_000);
  assert.ok(!answered.error, `your yes was refused: ${JSON.stringify(answered.error)}`);
  await within(installing, 300_000, 'the install to end after your yes');
  assert.equal(reply.result?.status, 'installed', `the update did not install after your yes: ${JSON.stringify(reply)}`);
  assert.equal(reply.result?.version, '2.0.0', JSON.stringify(reply));
  c.close();
});
