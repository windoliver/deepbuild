import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, FAKE, ONE_CONTINUE, claudeShaped, codexShaped, continued, shown, startHub, stopAfterResume } from './helpers.mjs';

const CLAUDE_ASK = 'Make the header green in header.css';
const FAKE_ASK = 'Turn the header in header.css green';
const CODEX_ASK = 'Change the header colour in header.css to green';

test(`${AC2} AC2: a fake with Claude Code's facts and parts gets the one automatic continue at the stop after the app's resume prompt, as Claude Code does`, { timeout: 600_000 }, async (t) => {
  const hub = await startHub(t, [CLAUDE_ASK, FAKE_ASK]);
  const real = await stopAfterResume(t, hub, claudeShaped(hub, 'claude-code'), CLAUDE_ASK);
  assert.ok(continued(real), `Claude Code's stop after the app's resume prompt, its cut-off turn having edited with its ask open, must be sent on with "${ONE_CONTINUE}"; its reply: ${shown(hub, real)}`);
  const fake = await stopAfterResume(t, hub, claudeShaped(hub, FAKE), FAKE_ASK);
  assert.ok(continued(fake), `${FAKE}, with Claude Code's facts and parts (holdStop and wakeIdle true), must get the same automatic continue at its stop after the app's resume prompt; its reply: ${shown(hub, fake)}`);
});

test(`${AC2} AC2: Codex, which holds a stop but can't be woken idle, gets no resume continue at the stop after its heartbeat continuation`, { timeout: 600_000 }, async (t) => {
  const hub = await startHub(t, [CODEX_ASK]);
  const codex = await stopAfterResume(t, hub, codexShaped(hub, 'codex'), CODEX_ASK);
  assert.equal(continued(codex), false, `Codex's stop after a heartbeat continuation following its resume must not get the app resume's "${ONE_CONTINUE}"; its reply: ${shown(hub, codex)}`);
});
