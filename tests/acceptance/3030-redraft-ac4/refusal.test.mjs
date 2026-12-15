import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FULL_SCREEN, THIRTEEN, brief, buildDeepShow, everyPassScene, freshFolder, isObject, lookWithAoAndLocalTone, removeFolder, runScenario, showCall, storeInEvidence } from './helpers.mjs';

let built = { bin: '', error: '' };
let folder = '';
beforeAll(() => { folder = freshFolder('bin'); built = buildDeepShow(folder); }, 3_600_000);
afterAll(() => removeFolder(folder));

function refusalFailures(shown) {
  const issues = Array.isArray(shown.issues) ? shown.issues : [];
  const over = issues.find((i) => isObject(i) && i.code === 'over_budget');
  const out = [];
  if (shown.outcome !== 'refused') out.push(`the every-pass showpiece at ${FULL_SCREEN.join(' × ')} is ${String(shown.outcome)}, not refused`);
  if (!isObject(over)) return [...out, `no over_budget issue: ${brief(issues, 2000)}`];
  const top = Array.isArray(over.ids) ? over.ids : [];
  if (top.length > 3) out.push(`the refusal's top three lists ${top.length}: ${brief(top)}`);
  if (!top.some((id) => THIRTEEN.includes(id))) out.push(`the refusal's top three ${brief(top)} names none of ${THIRTEEN.join(', ')}`);
  return out;
}

describe('AC4 a showpiece document that only its passes put over its class', () => {
  it('AC4 the every-pass scene at full screen on a reference display is refused over_budget, naming one of the 13 passes among its top three', () => {
    expect(built.error, 'deep-show builds').toBe('');
    const evidence = freshFolder('ev');
    const home = freshFolder('home');
    try {
      const sha = storeInEvidence(evidence, Buffer.from(JSON.stringify(lookWithAoAndLocalTone())));
      const run = runScenario(built.bin, evidence, home, [showCall(everyPassScene(FULL_SCREEN, sha))]);
      expect(run.replies?.length, `deep-show run answers the call: ${brief(run.answer, 2000)} ${run.stderr}`).toBe(1);
      const [shown] = run.replies;
      const over = (Array.isArray(shown.issues) ? shown.issues : []).find((i) => isObject(i) && i.code === 'over_budget');
      console.log(`AC4 refusal: outcome ${String(shown.outcome)}; over_budget ${brief(over, 1500)}`);
      const failures = refusalFailures(shown);
      expect(failures, `the refusal:\n  ${failures.join('\n  ')}`).toEqual([]);
    } finally {
      removeFolder(evidence);
      removeFolder(home);
    }
  }, 900_000);
});
