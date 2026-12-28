import { afterAll, expect, test } from 'vitest';
import { callTool, cleanup, ulid, valueOf, type World } from '../26/helpers.ts';
import { claimMade, commitEmpty, handleOf, headOf, refusalOf, runsStarted, TASK_REF, trustedWorld } from './helpers.ts';

const AC2 = '#4446.a992d55e';
const AC4 = '#4446.e15f9cb7';

afterAll(cleanup, 30_000);

let shared: Promise<World> | undefined;
const world = () => (shared ??= trustedWorld());

test(`${AC2} deep_claim({}) then deep_run({ check: "all" }) claim at the worktree's HEAD and run every check of the spec, in two calls`, async () => {
  const w = await trustedWorld();
  const made = valueOf(await callTool(w.agent, 'deep_claim', {}), 'deep_claim({})');
  const claim = handleOf(made);
  expect(claim, `deep_claim({}) names its claim: ${JSON.stringify(made)}`).toMatch(/^claim:[0-9A-Za-z]+$/);
  const ran = valueOf(await callTool(w.agent, 'deep_run', { check: 'all' }, 600_000), 'deep_run({ check: "all" })');
  const event = await claimMade(w, claim);
  expect(event?.data, `claim.made for ${claim}`).toBeDefined();
  expect(event!.data.commit, 'the claim is at the worktree\'s HEAD').toBe(w.wt.commit);
  expect(event!.data.task_ref, 'the claim names the session\'s task').toMatch(TASK_REF);
  expect(Number.isInteger(event!.data.attempt) && event!.data.attempt >= 1, `the claim's attempt is a counter: ${JSON.stringify(event!.data.attempt)}`).toBe(true);
  expect(event!.data.scope, 'the claim\'s scope').toBe('session');
  expect(ran?.claim, `deep_run's summary names the claim: ${JSON.stringify(ran)}`).toBe(claim);
  const results = Array.isArray(ran?.results) ? ran.results : [];
  expect(results.map((r: { check: unknown }) => r.check).sort(), `deep_run's results hold every check of the spec: ${JSON.stringify(ran)}`).toEqual(['lint', 'unit']);
  for (const r of results) expect(r.outcome, `${r.check}, whose command exits 1, failed: ${JSON.stringify(r)}`).toBe('failed');
  expect(typeof ran.verdict === 'string' && ran.verdict !== 'PASS', `two failed checks give no PASS verdict: ${JSON.stringify(ran.verdict)}`).toBe(true);
  const started = (await runsStarted(w)).filter((e) => e.data.claim === claim).map((e) => e.data.check).sort();
  expect(started, `run.started for each check of ${claim}`).toEqual(['lint', 'unit']);
}, 900_000);

test(`${AC2} deep_claim with predictions alone records them at the worktree's HEAD`, async () => {
  const w = await world();
  const made = valueOf(await callTool(w.agent, 'deep_claim', { predictions: [{ check: 'unit', expects: 'failed' }] }), 'deep_claim with predictions alone');
  const event = await claimMade(w, handleOf(made));
  expect(event?.data?.commit, `claim.made at the worktree's HEAD: ${JSON.stringify(made)}`).toBe(headOf(w.wt.path));
  expect(event!.data.task_ref, 'the claim names the session\'s task').toMatch(TASK_REF);
  expect(event!.data.predictions.map((p: { check: string; expects: string }) => [p.check, p.expects]), 'the prediction is recorded').toEqual([['unit', 'failed']]);
}, 300_000);

test(`${AC2} explicit commit, task_ref and attempt override the defaults, and malformed ones are refused at their field`, async () => {
  const w = await world();
  const older = headOf(w.wt.path);
  const newer = commitEmpty(w.wt.path, 'later work');
  expect(newer, 'the worktree moved to a new HEAD').not.toBe(older);
  const task = `task:${ulid()}`;
  const made = valueOf(await callTool(w.agent, 'deep_claim', { task_ref: task, attempt: 3, commit: older }), 'deep_claim with explicit task_ref, attempt and commit');
  const event = await claimMade(w, handleOf(made));
  expect([event?.data?.task_ref, event?.data?.attempt, event?.data?.commit], `claim.made holds the overrides: ${JSON.stringify(event?.data)}`).toEqual([task, 3, older]);
  const before = (await runsStarted(w)).length;
  for (const [args, field] of [[{ commit: 'HEAD' }, 'commit'], [{ commit: older.slice(0, 12) }, 'commit'], [{ task_ref: 'fix-the-login-page' }, 'task_ref'], [{ attempt: 'second' }, 'attempt']] as const) {
    const refused = refusalOf(await callTool(w.agent, 'deep_claim', args), `deep_claim(${JSON.stringify(args)})`);
    expect(refused.path, `deep_claim(${JSON.stringify(args)}) is refused at ${field}: ${JSON.stringify(refused)}`).toMatch(new RegExp(`(^|/)${field}$`));
  }
  expect((await runsStarted(w)).length, 'a refused claim starts nothing').toBe(before);
}, 300_000);

test(`${AC4} zero-arg deep_claim({}) needs no commit: it is recorded at the worktree's current HEAD`, async () => {
  const w = await world();
  const head = commitEmpty(w.wt.path, 'more work');
  const made = valueOf(await callTool(w.agent, 'deep_claim', {}), 'deep_claim({})');
  const event = await claimMade(w, handleOf(made));
  expect(event?.data?.commit, `claim.made at the HEAD the worktree has now: ${JSON.stringify(made)}`).toBe(head);
}, 300_000);
