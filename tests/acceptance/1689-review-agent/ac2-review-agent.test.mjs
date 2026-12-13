import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, FAKE, claimOnPr, launchOf, newReviewJob, reviewJobs, sessionOf, shown, startHub } from './helpers.mjs';

const REVIEW_WAIT_MS = 120_000;

async function reviewedFor(t, hub, name, agent) {
  const before = (await reviewJobs(hub)).map((j) => j.job);
  const s = sessionOf(hub, name, agent);
  const stop = await claimOnPr(hub, s, name);
  t.diagnostic(`${agent} stop: ${shown(hub, stop.ack)}`);
  const job = await newReviewJob(hub, before, REVIEW_WAIT_MS);
  t.diagnostic(`${agent} review job: ${shown(hub, job)}`);
  return job;
}

test(`${AC2} AC2: a fake adapter with Codex's facts and parts has its review check's second model run as a Codex job, by Codex's read-only job launch, as a Codex session's is, while a Claude Code session's runs as a Claude Code job`, async (t) => {
  const hub = await startHub(t, ['claude', 'codex', 'fake']);
  const claude = await reviewedFor(t, hub, 'claude', 'claude-code');
  const codex = await reviewedFor(t, hub, 'codex', 'codex');
  const fake = await reviewedFor(t, hub, 'fake', FAKE);

  assert.ok(claude, `the Claude Code session's claim on its PR (control) submitted no review job within ${REVIEW_WAIT_MS} ms: ${shown(hub, hub.stderr().slice(-1500))}`);
  assert.equal(claude.agent, 'claude-code', `the Claude Code session's review job (control) is not a Claude Code job: ${shown(hub, claude)}`);
  assert.equal(launchOf(claude)?.stub, 'claude', `the Claude Code session's review job (control) did not launch claude from the login PATH: ${shown(hub, claude)}`);

  assert.ok(codex, `the Codex session's claim on its PR (control) submitted no review job within ${REVIEW_WAIT_MS} ms: ${shown(hub, hub.stderr().slice(-1500))}`);
  assert.equal(codex.agent, 'codex', `the Codex session's review job (control) is not a Codex job: ${shown(hub, codex)}`);
  const codexLaunch = launchOf(codex);
  assert.equal(codexLaunch?.stub, 'codex', `the Codex session's review job (control) did not launch codex from the login PATH: ${shown(hub, codex)}`);
  assert.match(codexLaunch.argv, /^exec --json /, `the Codex session's review job (control) was not launched as Codex's read-only job: ${shown(hub, codexLaunch)}`);

  assert.ok(fake, `the claim of the fake adapter ${FAKE}'s session on its PR submitted no review job within ${REVIEW_WAIT_MS} ms: ${shown(hub, hub.stderr().slice(-1500))}`);
  assert.equal(fake.agent, 'codex', `the review job of the fake adapter ${FAKE}, which declares Codex's facts and parts, is a ${fake.agent} job, not a Codex job as a Codex session's is: ${shown(hub, fake)}`);
  assert.deepEqual(launchOf(fake), codexLaunch, `the review job of the fake adapter ${FAKE} was not launched as a Codex session's is, by Codex's read-only job launch: ${shown(hub, { fake: launchOf(fake), codex: codexLaunch })}`);
});
