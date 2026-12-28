import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  RECORD, REPO, RULE, VERDICTS, brief, expectNoProblems, expectProblemsNaming, isObject, logicAnswers, logicDebug, otherVerdict, prebuild, stepBlocksRecord, titlePrefix,
  type JsonObject, type StepBlocksRecord,
} from './helpers.ts';

prebuild(logicDebug);
const ID = titlePrefix(1);
const TEST_LIMIT_MS = 10 * 60_000;
const FOLDER = 'tests/acceptance/212-redraft-3975/';
const REDRAFT = 'tests/acceptance/212-redraft-3976/';
const REPLACED_BY_REDRAFT = ['ac1-form.test.ts', 'ac3-stray-writes.test.ts'].map((name) => `${FOLDER}${name}`);

function formProblems(about: JsonObject, record: StepBlocksRecord): string[] {
  const blocks = isObject(about['step_blocks']) ? about['step_blocks'] : {};
  const out: string[] = [];
  if (record.byRule !== record.byOracle) out.push(`${RULE}'s verdict(record) gives ${brief(record.byRule)}, and ${RECORD}'s numbers give ${record.byOracle} by the design's rule`);
  if (record.stored !== record.byOracle) out.push(`${RECORD} stores the verdict ${brief(record.stored ?? null)}, and its numbers give ${record.byOracle} by ${RULE}`);
  if (blocks['form'] !== record.byOracle) out.push(`the verdict the benchmark recorded is ${record.byOracle} and the build's form is ${typeof blocks['form'] === 'string' ? blocks['form'] : 'none: about names no step_blocks.form'}`);
  if (blocks['verdict'] !== record.byOracle) out.push(`the verdict the benchmark recorded is ${record.byOracle} and the build read ${typeof blocks['verdict'] === 'string' ? blocks['verdict'] : 'none: about names no step_blocks.verdict'}`);
  return out;
}

describe(`${ID} a build's form is the verdict the benchmark recorded`, () => {
  it(`${ID} the build's form is the verdict ${RECORD} stores by its rule, in a file the local preflight's unit lane runs`, async () => {
    const record = await stepBlocksRecord();
    const [about] = logicAnswers([{ call: 'about' }]);
    expectNoProblems(formProblems(about!, record), 'the build against the benchmark\'s record');
    for (const verdict of VERDICTS) {
      const [under] = logicAnswers([{ call: 'about' }], { verdict });
      const blocks = isObject(under!['step_blocks']) ? under!['step_blocks'] : {};
      expect([blocks['verdict'], blocks['form']], `a deep-logic started with --verdict ${verdict} answers as a build made under that verdict: ${brief(under)}`).toEqual([verdict, verdict]);
    }
    const lanes = (await import(join(REPO, 'scripts', 'lanes.mjs'))) as { alone: string[]; byHand: string[] };
    const byHandInFolder = lanes.byHand.filter((path) => path.startsWith(FOLDER)).sort();
    expect(lanes.alone.includes(FOLDER) && lanes.alone.includes(REDRAFT) && !lanes.byHand.some((path) => path.startsWith(REDRAFT)) && JSON.stringify(byHandInFolder) === JSON.stringify(REPLACED_BY_REDRAFT),
      `scripts/lanes.mjs runs ${FOLDER} and ${REDRAFT} in the unit lane's alone block, none of ${REDRAFT} by hand, and by hand only ${REPLACED_BY_REDRAFT.join(' and ')}, which ${REDRAFT} replaces: by hand it has ${brief(byHandInFolder)}`).toBe(true);
  }, TEST_LIMIT_MS);

  it(`${ID} a build whose form disagrees with the verdict fails, naming the verdict and the form`, async () => {
    const record = await stepBlocksRecord();
    const [about] = logicAnswers([{ call: 'about' }], { planted: 'form_disagrees_with_verdict' });
    expectProblemsNaming(formProblems(about!, record), [`the verdict the benchmark recorded is ${record.byOracle}`, `the build's form is ${otherVerdict(record.byOracle)}`], 'form_disagrees_with_verdict');
  }, TEST_LIMIT_MS);
});
