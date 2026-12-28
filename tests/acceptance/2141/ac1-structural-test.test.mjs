import assert from 'node:assert/strict';
import test from 'node:test';
import { askProbe, buildProbe, envWithNoGpuDriver, runStructuralTest, structuralOutcome, structuralVerdict, STRUCTURAL_TEST } from './helpers.mjs';

test('#2141 AC1 with no GPU device opening, scan_compact_sort_match_the_cpu is reported failed or ignored, never ok', () => {
  const env = envWithNoGpuDriver();
  const built = buildProbe();
  assert.ok(built.binary, built.refused);
  const witness = askProbe(built.binary, ['gpu'], env);
  assert.equal(witness.answer?.opened, false, `BLOCKED: Gpu::open(Backend::Gpu) still opens with the Vulkan drivers hidden (${JSON.stringify(witness)}), so this machine cannot give the criterion's no-GPU condition`);
  const run = runStructuralTest(env);
  assert.equal(run.error, undefined, `BLOCKED: cargo test did not run: ${run.error}`);
  const { outcome, line } = structuralOutcome(run.stdout);
  assert.notEqual(outcome, 'unreported', `BLOCKED: cargo test -p deep-gpu --lib reported no ${STRUCTURAL_TEST} (exit ${run.status}):\n${run.stderr}`);
  assert.ok(structuralVerdict(outcome), `with no GPU device (${witness.answer.said}), cargo test reported: ${line}`);
});

test('#2141 AC1 planted twin: a test that returns early when no GPU opens, reported ok, is refused', () => {
  const planted = structuralOutcome(`running 1 test\ntest structural::tests::${STRUCTURAL_TEST} ... ok\n`);
  assert.equal(planted.outcome, 'ok');
  assert.equal(structuralVerdict(planted.outcome), false);
});
