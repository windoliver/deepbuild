import { describe, it } from 'vitest';
import {
  AC, DRIFTED, PROMPT, TIMEOUT, asksAfter, brief, counted, done, failsNaming, job, kept, lastPos, must, none, outputShas, proof, reasonOf, sha256, soundArgs,
  soundResult, soundWorld, type HubTwin,
} from './helpers.ts';

const DRIFT = 'stub-drift@1.0.0';
const PAID = 'stub-paid@1.0.0';

async function refusalFailures(plant?: HubTwin): Promise<string[]> {
  const result = soundResult({ prompt: PROMPT, recordPrompt: DRIFTED });
  const w = await soundWorld([{ tool: DRIFT, kind: 'sound', answers: { [PROMPT]: [result] } }], plant);
  const first = await counted(w, () => job(w, soundArgs(DRIFT, PROMPT)));
  const again = await counted(w, () => job(w, soundArgs(DRIFT, PROMPT)));
  proof(`ac2-refused${plant ? `-${plant}` : ''}.json`, { first: first.outcome.value, again: again.outcome.value });
  const failures: string[] = [];
  const v = first.outcome.value;
  if (v.status !== 'failed') failures.push(`the result whose made_by prompt ${JSON.stringify(DRIFTED)} isn't the job's ${JSON.stringify(PROMPT)} was answered ${JSON.stringify(v.status)}, not failed: ${brief(first)}`);
  if (v.check !== 'gen.record' || v.outcome !== 'failed') failures.push(`the refusal names check ${JSON.stringify(v.check)} with outcome ${JSON.stringify(v.outcome)}, not gen.record failed: ${brief(first)}`);
  const reason = reasonOf(v);
  for (const p of [PROMPT, DRIFTED]) if (!reason.includes(JSON.stringify(p))) failures.push(`the refusal's reason doesn't name the prompt ${JSON.stringify(p)} as JSON.stringify writes it: ${reason.slice(0, 800)}`);
  for (const [name, bytes] of Object.entries(result)) if (kept(w, sha256(bytes))) failures.push(`${name} of the refused result (${sha256(bytes)}) is in the evidence store`);
  if (done(again.outcome) || again.outcome.value.receipt?.cache === 'hit') failures.push(`a rerun of the refused job with the same key is answered from the cache: ${brief(again)}`);
  return failures;
}

async function rerunFailures(plant?: HubTwin): Promise<string[]> {
  const w = await soundWorld([{ tool: PAID, kind: 'sound', usd: 0.02, answers: { [PROMPT]: [soundResult({ prompt: PROMPT, usd: 0.02 })] } }], plant);
  await must(w, 'job.rule', { tool: PAID, usd: 0.05 });
  const pos = await lastPos(w);
  const first = await counted(w, () => job(w, soundArgs(PAID, PROMPT)));
  const again = await counted(w, () => job(w, soundArgs(PAID, PROMPT)));
  const raised = await asksAfter(w, pos);
  proof(`ac2-rerun${plant ? `-${plant}` : ''}.json`, { first: { started: first.started, reply: first.outcome.value }, again: { started: again.started, reply: again.outcome.value }, asks: raised });
  const failures: string[] = [];
  if (!done(first.outcome) || first.outcome.value.receipt?.cache !== 'miss' || first.started !== 1) failures.push(`the first paid run under your standing rule isn't a done miss that starts one process: ${brief(first)}`);
  if (again.started !== 0) failures.push(`the rerun with the same key started ${again.started} process${again.started === 1 ? '' : 'es'}, a second paid call: ${brief(again)}`);
  if (!done(again.outcome) || again.outcome.value.receipt?.cache !== 'hit') failures.push(`the rerun with the same key isn't a done cache hit: ${brief(again)}`);
  else if (again.outcome.value.receipt?.key !== first.outcome.value.receipt?.key) failures.push(`the rerun's key ${again.outcome.value.receipt?.key} isn't the first run's ${first.outcome.value.receipt?.key}`);
  if (JSON.stringify(outputShas(again.outcome)) !== JSON.stringify(outputShas(first.outcome))) failures.push(`the rerun answers other outputs than the first run: ${JSON.stringify(outputShas(again.outcome))}`);
  if (raised.length) failures.push(`the runs under your standing rule raised asks: ${raised.map((a) => a.text.slice(0, 300)).join(' | ')}`);
  return failures;
}

describe(`${AC[2]} a result whose prompt the model changed is refused before it is stored, and a rerun with the same key is a cache hit`, () => {
  it(`${AC[2]} a stub whose record's prompt differs from the job's is refused by gen.record before anything is stored, its reason naming both prompts, and no rerun is a hit on it`, async () => {
    none(await refusalFailures(), 'the result whose prompt the model changed');
  }, TIMEOUT);

  it(`${AC[2]} the planted gen-keeps-changed-prompt stores the changed-prompt result and answers it done`, async () => {
    failsNaming(await refusalFailures('gen-keeps-changed-prompt'), /was answered "done", not failed/, 'the planted gen-keeps-changed-prompt');
  }, TIMEOUT);

  it(`${AC[2]} a paid sound job rerun with the same key is a cache hit that starts no process`, async () => {
    none(await rerunFailures(), 'the paid sound job and its rerun');
  }, TIMEOUT);

  it(`${AC[2]} the planted gen-downloads-again runs the paid tool again on the rerun`, async () => {
    failsNaming(await rerunFailures('gen-downloads-again'), /the rerun with the same key started [1-9]\d* process/, 'the planted gen-downloads-again');
  }, TIMEOUT);
});
