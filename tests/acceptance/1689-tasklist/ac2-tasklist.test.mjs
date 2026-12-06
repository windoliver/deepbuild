import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, FAKES, claimedWithList, claudeShaped, codexShaped, planOf, shown, startHub } from './helpers.mjs';

const leftOpen = (run, step) => run.tasks.some((text) => text.includes(step.text));

async function readAt(t, hub, s) {
  const plan = planOf(s);
  const run = await claimedWithList(hub, s, plan);
  t.diagnostic(`${s.agent}: task items ${shown(hub, run.tasks)}`);
  return { plan, run };
}

test(`${AC2} AC2: a fake adapter with Codex's facts and parts has its plan's open steps read from its update_plan call at its claim, as Codex's are, by Codex's taskList`, async (t) => {
  const hub = await startHub(t);
  const codex = await readAt(t, hub, codexShaped(hub, 'codex'));
  for (const step of codex.plan.slice(1)) assert.ok(leftOpen(codex.run, step), `Codex's claim did not open an item for its plan step "${step.text}", left ${step.status}: ${shown(hub, codex.run.tasks)}`);
  assert.equal(leftOpen(codex.run, codex.plan[0]), false, `Codex's claim opened an item for its completed plan step: ${shown(hub, codex.run.tasks)}`);
  const fake = await readAt(t, hub, codexShaped(hub, FAKES.codexCopy.name));
  for (const step of fake.plan.slice(1)) assert.ok(leftOpen(fake.run, step), `the fake adapter ${FAKES.codexCopy.name}, whose facts name its task list as Codex's do (update_plan's plan steps), had no item opened at its claim for its plan step "${step.text}", left ${step.status}, unlike Codex: ${shown(hub, fake.run.tasks)}`);
  assert.equal(leftOpen(fake.run, fake.plan[0]), false, `the fake adapter ${FAKES.codexCopy.name} had an item opened for its completed plan step: ${shown(hub, fake.run.tasks)}`);
});

test(`${AC2} AC2: a fake adapter with Claude Code's facts and parts has its TodoWrite list's open items read at its claim, as Claude Code's are, by Claude Code's taskList`, async (t) => {
  const hub = await startHub(t);
  const claude = await readAt(t, hub, claudeShaped(hub, 'claude-code'));
  for (const step of claude.plan.slice(1)) assert.ok(leftOpen(claude.run, step), `Claude Code's claim did not open an item for its TodoWrite item "${step.text}", left ${step.status}: ${shown(hub, claude.run.tasks)}`);
  const fake = await readAt(t, hub, claudeShaped(hub, FAKES.claudeCopy.name));
  for (const step of fake.plan.slice(1)) assert.ok(leftOpen(fake.run, step), `the fake adapter ${FAKES.claudeCopy.name}, whose facts name its task list as Claude Code's do (TodoWrite's todos), had no item opened at its claim for its TodoWrite item "${step.text}", left ${step.status}, unlike Claude Code: ${shown(hub, fake.run.tasks)}`);
  assert.equal(leftOpen(fake.run, fake.plan[0]), false, `the fake adapter ${FAKES.claudeCopy.name} had an item opened for its completed TodoWrite item: ${shown(hub, fake.run.tasks)}`);
});
