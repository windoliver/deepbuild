import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, FAKES, claimedWithList, claudeShaped, codexShaped, planOf, shown, startHub } from './helpers.mjs';

const leftOpen = (run, step) => run.tasks.some((text) => text.includes(step.text));

async function readAt(t, hub, s) {
  const plan = planOf(s);
  const run = await claimedWithList(hub, s, plan);
  t.diagnostic(`${s.agent}: claim read ${run.read}; task items ${shown(hub, run.tasks)}; ${run.world}`);
  return { plan, run };
}

function readLike(hub, agent, like, x) {
  assert.ok(x.run.read, `${agent}'s stop made no claim whose open items were read, unlike ${like}'s: its final message's "Next steps" item was never opened: ${x.run.world}`);
  for (const step of x.plan.slice(1)) assert.ok(leftOpen(x.run, step), `${agent}'s claim opened no item for its task list's "${step.text}", left ${step.status}, unlike ${like}'s: ${shown(hub, x.run.tasks)}`);
  assert.equal(leftOpen(x.run, x.plan[0]), false, `${agent}'s claim opened an item for its task list's completed "${x.plan[0].text}": ${shown(hub, x.run.tasks)}`);
}

test(`${AC2} AC2: a fake adapter with Codex's facts and parts has its plan's open steps read from its update_plan call at its claim, as Codex's are, by Codex's taskList`, async (t) => {
  const hub = await startHub(t);
  const codex = await readAt(t, hub, codexShaped(hub, 'codex'));
  readLike(hub, 'Codex', 'Codex', codex);
  const fake = await readAt(t, hub, codexShaped(hub, FAKES.codexCopy.name));
  readLike(hub, `the fake adapter ${FAKES.codexCopy.name}, whose facts name its task list as Codex's do (update_plan's plan steps),`, 'Codex', fake);
});

test(`${AC2} AC2: a fake adapter with Claude Code's facts and parts has its TodoWrite list's open items read at its claim, as Claude Code's are, by Claude Code's taskList`, async (t) => {
  const hub = await startHub(t);
  const claude = await readAt(t, hub, claudeShaped(hub, 'claude-code'));
  readLike(hub, 'Claude Code', 'Claude Code', claude);
  const fake = await readAt(t, hub, claudeShaped(hub, FAKES.claudeCopy.name));
  readLike(hub, `the fake adapter ${FAKES.claudeCopy.name}, whose facts name its task list as Claude Code's do (TodoWrite's todos),`, 'Claude Code', fake);
});
