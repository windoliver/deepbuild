import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, claudeShaped, codexShapedBesideClaude, FAKES, shown, startHub, stoppedAfterAWakeup } from './helpers.mjs';

test(`${AC2} AC2: a fake adapter with Claude Code's facts and parts has its turn's wake-up read from its transcript at its stop, as Claude Code's is`, async (t) => {
  const hub = await startHub(t);
  const runs = [];
  for (const agent of ['claude-code', FAKES.claudeCopy.name]) {
    const s = claudeShaped(hub, agent);
    runs.push(await stoppedAfterAWakeup(hub, s, { prompt_id: s.prompt }));
  }
  const [claude, fake] = runs;
  t.diagnostic(shown(hub, runs));
  for (const run of runs) assert.equal(run.said.ack?.error, undefined, `the hub refused ${run.agent}'s Stop: ${shown(hub, run.said)}`);
  assert.ok(claude.stop, `Claude Code's Stop was not recorded as an agent.stop within 30 s: ${shown(hub, runs)}`);
  assert.deepEqual(claude.loop, { state: 'looping', due: claude.due }, `Claude Code's stop did not read the wake-up its turn's transcript scheduled: ${shown(hub, runs)}`);
  assert.ok(fake.stop, `the fake adapter ${FAKES.claudeCopy.name}'s Stop was not recorded as an agent.stop within 30 s: ${shown(hub, runs)}`);
  assert.deepEqual(fake.loop, { state: 'looping', due: fake.due }, `the fake adapter ${FAKES.claudeCopy.name}, with Claude Code's facts and parts, had no wake-up read from its turn's transcript at its stop, unlike Claude Code: ${shown(hub, runs)}`);
});

test(`${AC2} AC2: a fake adapter with Codex's facts and parts has no loop read from a promptId turn at its stop, as on the base`, async (t) => {
  const hub = await startHub(t);
  const s = codexShapedBesideClaude(hub, FAKES.codexCopy.name);
  const run = await stoppedAfterAWakeup(hub, s, { prompt_id: s.prompt });
  t.diagnostic(shown(hub, run));
  assert.equal(run.said.ack?.error, undefined, `the hub refused ${run.agent}'s Stop: ${shown(hub, run.said)}`);
  assert.ok(run.stop, `the fake adapter ${FAKES.codexCopy.name}'s Stop was not recorded as an agent.stop within 30 s: ${shown(hub, run)}`);
  assert.equal(run.loop, undefined, `the fake adapter ${FAKES.codexCopy.name}, with Codex's facts (stop.turn read by turn_id from its rollout), had a loop read from a Claude-shaped promptId turn at its stop: ${shown(hub, run)}`);
});
