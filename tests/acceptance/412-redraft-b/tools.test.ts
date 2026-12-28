import { expect, it } from 'vitest';
import { badCallsOf, refusalShapeProblems, sharedErrorShape } from './refusals.ts';
import { anthropicStrictProblems, openAiStrictProblems } from './strict-validators.ts';
import { newTools, publishedTools } from './tool-list.ts';
import { codeCarryingFields, liveDrivingProblems, personsPowers } from './tool-powers.ts';

const SAYS_WHAT_IT_DOES_NOT_PROVE = /\b(does not|do not|doesn't|don't|never) prove\b|\bproves? nothing\b/i;

it('#412.75a98e00 every new tool says what its result does not prove, refuses in the shared error shape, and publishes a schema the strict validators take', () => {
  const fresh = newTools();
  expect(fresh.map((t) => t.name)).toContain('deep_kinds');
  const shape = sharedErrorShape();
  const failures: string[] = [];
  for (const tool of fresh) {
    if (!SAYS_WHAT_IT_DOES_NOT_PROVE.test(tool.description)) failures.push(`${tool.name}'s description doesn't say what its result does not prove: ${JSON.stringify(tool.description)}`);
    for (const call of badCallsOf(tool)) failures.push(...refusalShapeProblems(call, shape));
  }
  for (const tool of publishedTools()) failures.push(...anthropicStrictProblems(tool.name, tool.inputSchema), ...openAiStrictProblems(tool.name, tool.inputSchema));
  expect(failures).toEqual([]);
});

it('#412.252096c0 no listed tool takes an agent\'s code to run, drives a live editor or your app, or answers, decides or overrules', () => {
  const listed = publishedTools();
  expect(listed.map((t) => t.name)).toEqual(expect.arrayContaining(['deep_drive', 'deep_kinds', 'deep_show', 'deep_job']));
  const failures = listed.flatMap((tool) => [...codeCarryingFields(tool), ...liveDrivingProblems(tool), ...personsPowers(tool)]);
  expect(failures).toEqual([]);
});
