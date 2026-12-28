import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, claudeShaped, codexShaped, FAKE, shown, startHub, started, stoppedReadings } from './helpers.mjs';

const EXPECTED = ['Codex 5-hour window: 75% left', "Codex billing: your plus plan, from the session's logs", 'Codex weekly window: 90% left'];

test(`${AC2} AC2: a fake adapter with Codex's facts and parts has its rollout's windows and billing recorded as readings at its stop, as Codex's are`, async (t) => {
  const hub = await startHub(t);
  const runs = [];
  for (const agent of ['codex', FAKE]) {
    const s = codexShaped(hub, agent);
    await started(hub, s, 'Fix the header colour.');
    s.answered();
    const run = await stoppedReadings(hub, s, {}, 15_000);
    assert.equal(run.said.ack?.error, undefined, `the hub refused ${agent}'s Stop: ${shown(hub, run.said)}`);
    assert.ok(run.stop, `${agent}'s Stop was not recorded as an agent.stop within 30 s: ${shown(hub, run)}`);
    runs.push(run);
  }
  const [codex, fake] = runs;
  t.diagnostic(shown(hub, runs.map(({ agent, readings, stop }) => ({ agent, readings, loop: stop?.data?.loop }))));
  assert.deepEqual(codex.readings, EXPECTED, `Codex's stop did not record its rollout's windows and billing as readings: ${shown(hub, codex.readings)}`);
  assert.deepEqual(fake.readings, EXPECTED, `the fake adapter ${FAKE}, with Codex's facts and parts, had not the readings Codex's stop records from the same rollout: ${shown(hub, fake.readings)}`);
});

test(`${AC2} AC2: a Claude Code session whose transcript holds a Codex token event has no Codex readings recorded at its stop`, async (t) => {
  const hub = await startHub(t);
  const s = claudeShaped(hub, 'claude-code');
  await started(hub, s, 'Fix the header colour.');
  s.answered();
  const run = await stoppedReadings(hub, s, { prompt_id: s.prompt }, 5_000);
  assert.equal(run.said.ack?.error, undefined, `the hub refused Claude Code's Stop: ${shown(hub, run.said)}`);
  assert.ok(run.stop, `Claude Code's Stop was not recorded as an agent.stop within 30 s: ${shown(hub, run)}`);
  assert.deepEqual(run.readings, [], `Claude Code's stop recorded Codex readings from its transcript: ${shown(hub, run.readings)}`);
});
