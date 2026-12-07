import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, claudeShaped, codexShaped, FAKES, fire, ofSession, recorded, shown, startHub, started } from './helpers.mjs';

const usageOf = (hub, s) => recorded(hub, (e) => e.kind === 'turn.usage' && ofSession(e, s), 30_000);
const CLAUDE_USAGE = { input_tokens: 1200, cache_creation_input_tokens: 300, cache_read_input_tokens: 4000, output_tokens: 250 };
const CODEX_TOTAL = { input_tokens: 5000, cached_input_tokens: 1000, output_tokens: 400, reasoning_output_tokens: 0, total_tokens: 5400 };

test(`${AC2} AC2: a fake adapter with Claude Code's facts and parts has its session's usage recorded at a stop from its transcript, as Claude Code's is`, async (t) => {
  const hub = await startHub(t);
  const runs = [];
  for (const agent of ['claude-code', FAKES.claudeCopy.name]) {
    const s = claudeShaped(hub, agent);
    await started(hub, s, 'Fix the header colour.');
    s.answered('claude-sonnet-4-5', CLAUDE_USAGE);
    const said = await fire(hub, s, 'Stop', { stop_hook_active: false, prompt_id: s.prompt, last_assistant_message: 'Done.' });
    assert.equal(said.ack?.error, undefined, `the hub refused ${agent}'s Stop: ${shown(hub, said)}`);
    runs.push({ agent, usage: await usageOf(hub, s) });
  }
  const [claude, fake] = runs;
  t.diagnostic(shown(hub, runs));
  assert.ok(claude.usage, `Claude Code's stop recorded no turn.usage from its transcript: ${shown(hub, runs)}`);
  assert.ok(fake.usage, `the fake adapter ${FAKES.claudeCopy.name}, with Claude Code's facts and parts, had no turn.usage recorded at its stop, unlike Claude Code: ${shown(hub, runs)}`);
  assert.equal(fake.usage.v, claude.usage.v, `the fake adapter ${FAKES.claudeCopy.name}'s turn.usage is not the version Claude Code's is: ${shown(hub, runs)}`);
  assert.deepEqual({ model: fake.usage.data.model, covers: fake.usage.data.covers, tokens: fake.usage.data.tokens, cost: fake.usage.data.cost }, { model: claude.usage.data.model, covers: claude.usage.data.covers, tokens: claude.usage.data.tokens, cost: claude.usage.data.cost }, `the fake adapter ${FAKES.claudeCopy.name}'s turn.usage differs from Claude Code's for the same transcript: ${shown(hub, runs)}`);
});

test(`${AC2} AC2: a fake adapter with Codex's facts and parts has its session's usage recorded at a stop from its rollout by its readUsage part, as Codex's is`, async (t) => {
  const hub = await startHub(t);
  const runs = [];
  for (const agent of ['codex', FAKES.codexCopy.name]) {
    const s = codexShaped(hub, agent);
    await started(hub, s, 'Fix the header colour.');
    s.answered(CODEX_TOTAL);
    const said = await fire(hub, s, 'Stop', { stop_hook_active: false, last_assistant_message: 'Done.' });
    assert.equal(said.ack?.error, undefined, `the hub refused ${agent}'s Stop: ${shown(hub, said)}`);
    runs.push({ agent, usage: await usageOf(hub, s) });
  }
  const [codex, fake] = runs;
  t.diagnostic(shown(hub, runs));
  assert.ok(codex.usage, `Codex's stop recorded no turn.usage from its rollout: ${shown(hub, runs)}`);
  assert.ok(fake.usage, `the fake adapter ${FAKES.codexCopy.name}, with Codex's facts and parts (readUsage among them), had no turn.usage recorded at its stop, unlike Codex: ${shown(hub, runs)}`);
  assert.equal(fake.usage.v, codex.usage.v, `the fake adapter ${FAKES.codexCopy.name}'s turn.usage is not the version Codex's is: ${shown(hub, runs)}`);
  assert.deepEqual({ model: fake.usage.data.model, covers: fake.usage.data.covers, tokens: fake.usage.data.tokens, cost: fake.usage.data.cost }, { model: codex.usage.data.model, covers: codex.usage.data.covers, tokens: codex.usage.data.tokens, cost: codex.usage.data.cost }, `the fake adapter ${FAKES.codexCopy.name}'s turn.usage differs from Codex's for the same rollout: ${shown(hub, runs)}`);
});
