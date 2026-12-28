import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  REPO, VERDICTS, brief, expectNoProblems, expectProblemsNaming, isObject, logicAnswers, logicDebug, otherVerdict, prebuild, spikeRecord, titlePrefix,
  type JsonObject, type SpikeRecord,
} from './helpers.ts';

prebuild(logicDebug);
const ID = titlePrefix(1);
const TEST_LIMIT_MS = 10 * 60_000;
const FOLDER = 'tests/acceptance/212/';

function formProblems(about: JsonObject, record: SpikeRecord): string[] {
  const blocks = isObject(about['step_blocks']) ? about['step_blocks'] : {};
  const out: string[] = [];
  if (record.stored !== record.byRule) out.push(`spikes/245/record.json stores the verdict ${brief(record.stored)}, and its numbers give ${record.byRule} by spikes/245/rule.mjs`);
  if (blocks['form'] !== record.byRule) out.push(`the verdict the spike recorded is ${record.byRule} and the build's form is ${typeof blocks['form'] === 'string' ? blocks['form'] : 'none: about names no step_blocks.form'}`);
  if (blocks['verdict'] !== record.byRule) out.push(`the verdict the spike recorded is ${record.byRule} and the build read ${typeof blocks['verdict'] === 'string' ? blocks['verdict'] : 'none: about names no step_blocks.verdict'}`);
  return out;
}

describe(`${ID} a build's form is the verdict the spike recorded`, () => {
  it(`${ID} the build's form is the verdict spikes/245/record.json stores, in a file the local preflight's unit lane runs`, async () => {
    const record = await spikeRecord();
    const [about] = logicAnswers([{ call: 'about' }]);
    expectNoProblems(formProblems(about!, record), 'the build against the spike\'s record');
    for (const verdict of VERDICTS) {
      const [under] = logicAnswers([{ call: 'about' }], { verdict });
      const blocks = isObject(under!['step_blocks']) ? under!['step_blocks'] : {};
      expect([blocks['verdict'], blocks['form']], `a deep-logic started with --verdict ${verdict} answers as a build made under that verdict: ${brief(under)}`).toEqual([verdict, verdict]);
    }
    const lanes = (await import(join(REPO, 'scripts', 'lanes.mjs'))) as { alone: string[]; byHand: string[] };
    expect(lanes.alone.includes(FOLDER) && !lanes.byHand.some((path) => path.startsWith(FOLDER)), `scripts/lanes.mjs runs ${FOLDER} in the unit lane's alone block, and none of it by hand`).toBe(true);
  }, TEST_LIMIT_MS);

  it(`${ID} a build whose form disagrees with the verdict fails, naming the verdict and the form`, async () => {
    const record = await spikeRecord();
    const [about] = logicAnswers([{ call: 'about' }], { planted: 'form_disagrees_with_verdict' });
    expectProblemsNaming(formProblems(about!, record), [`the verdict the spike recorded is ${record.byRule}`, `the build's form is ${otherVerdict(record.byRule)}`], 'form_disagrees_with_verdict');
  }, TEST_LIMIT_MS);
});
