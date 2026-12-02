import { describe, expect, it } from 'vitest';
import { brief, expectNoProblems, isObject, logicDebug, prebuild, type JsonObject } from '../212/helpers.ts';
import { RECORD, RULE, VERDICTS, logicAnswers, recordProblems, stepBlocksRecord, titlePrefix, type StepBlocksRecord } from './helpers.ts';

prebuild(logicDebug);
const ID = titlePrefix(1);
const TEST_LIMIT_MS = 10 * 60_000;

function aboutProblems(about: JsonObject, record: StepBlocksRecord): string[] {
  const blocks = isObject(about['step_blocks']) ? about['step_blocks'] : {};
  const out: string[] = [];
  if (blocks['verdict'] !== record.byOracle) out.push(`${RECORD}'s numbers give ${record.byOracle} and the build read the verdict ${brief(blocks['verdict'] ?? null)}`);
  if (blocks['form'] !== record.byOracle) out.push(`${RECORD}'s numbers give ${record.byOracle} and the build's form is ${brief(blocks['form'] ?? null)}`);
  return out;
}

describe(`${ID} the benchmark's stored record and the build's form`, () => {
  it(`${ID} ${RECORD} stores the verdict its own numbers give by ${RULE}'s rule, and about's step_blocks answers that verdict and form`, async () => {
    const record = await stepBlocksRecord();
    const [about] = logicAnswers([{ call: 'about' }]);
    expectNoProblems([...recordProblems(record), ...aboutProblems(about!, record)], `${RECORD} against its rule and the build`);
  }, TEST_LIMIT_MS);

  it(`${ID} --verdict worker_buffers and --verdict one_instance each start a build that answers as made under that verdict`, () => {
    for (const verdict of VERDICTS) {
      const [under] = logicAnswers([{ call: 'about' }], { verdict });
      const blocks = isObject(under!['step_blocks']) ? under!['step_blocks'] : {};
      expect([blocks['verdict'], blocks['form']], `deep-logic --verdict ${verdict}: ${brief(under)}`).toEqual([verdict, verdict]);
    }
  }, TEST_LIMIT_MS);
});
