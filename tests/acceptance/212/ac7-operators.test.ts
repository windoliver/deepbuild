import { describe, expect, it } from 'vitest';
import {
  SHOW_DOC, SHOW_SESSION, brief, expectNoProblems, expectProblemsNaming, isObject, prebuild, showAnswers, showDebug, titlePrefix, type JsonObject, type Scenario,
} from './helpers.ts';

prebuild(showDebug);
const ID = titlePrefix(7);
const TEST_LIMIT_MS = 10 * 60_000;
const BLOCKS = 16;
const FIXTURE = 'fixed-blocks';

interface Operator { name: string; module: string }
interface Fixture { document: JsonObject; record?: JsonObject }
interface BlockNode { item: unknown; result: unknown; blocks: unknown }
function firstPartyOperatorsInSixteenBlocks(registry: JsonObject): Operator[] {
  const modules = Array.isArray(registry['modules']) ? registry['modules'] : [];
  return Object.entries(isObject(registry['operators']) ? registry['operators'] : {})
    .filter(([, op]) => isObject(op) && op['parallel'] === 'fixed_blocks' && op['blocks'] === BLOCKS && (op['module'] === 'core' || modules.includes(op['module'] ?? null)))
    .map(([name, op]) => ({ name, module: String((op as JsonObject)['module']) }));
}
function fixtureOf(fixtures: JsonObject, module: string): Fixture | null {
  const held = (Array.isArray(fixtures['fixtures']) ? fixtures['fixtures'] : []).filter(isObject).find((f) => f['module'] === module && f['name'] === FIXTURE);
  return held && isObject(held['document']) ? { document: held['document'], ...(isObject(held['record']) ? { record: held['record'] } : {}) } : null;
}
function nodesOn(threads: number, operator: Operator, fixture: Fixture, scenario: Scenario = {}): BlockNode[] {
  const calls: JsonObject[] = [{ call: 'deep_show', session: SHOW_SESSION, doc: SHOW_DOC, document: fixture.document, include: ['issues'] }, { call: 'eval', doc: SHOW_DOC }];
  const [shown, evaluated] = showAnswers(calls, { ...scenario, threads, ...(fixture.record ? { record: fixture.record } : {}) });
  expect(shown!['outcome'], `${operator.module}'s fixture ${FIXTURE} is presented: ${brief(shown)}`).toBe('presented');
  expect([evaluated!['outcome'], evaluated!['threads']], `the fixture's frame is evaluated on ${threads} worker ${threads === 1 ? 'thread' : 'threads'}: ${brief(evaluated)}`).toEqual(['evaluated', threads]);
  return (Array.isArray(evaluated!['nodes']) ? evaluated!['nodes'] : []).filter(isObject).filter((n) => n['operator'] === operator.name && n['run'] === 'ran')
    .map((n) => ({ item: n['item'], result: n['result'], blocks: n['blocks'] }));
}
function splitProblems(nodes: BlockNode[], operator: Operator, threads: number): string[] {
  const out: string[] = [];
  if (!nodes.length) out.push(`the operator ${operator.name} ran no node of its module's fixture ${FIXTURE} on ${threads} worker threads`);
  for (const node of nodes) {
    const ranges = Array.isArray(node.blocks) ? node.blocks : [];
    const contiguous = ranges.every((range, b) => Array.isArray(range) && Number.isSafeInteger(range[0]) && Number.isSafeInteger(range[1]) && (range[1] as number) >= 1
      && range[0] === (b === 0 ? 0 : (ranges[b - 1] as number[])[0]! + (ranges[b - 1] as number[])[1]!));
    if (ranges.length !== BLOCKS || !contiguous) out.push(`the operator ${operator.name}'s node on ${brief(node.item)} ran on ${threads} worker threads in the blocks ${brief(node.blocks ?? null)}, not ${BLOCKS} ranges of its elements, each after the one before`);
    if (typeof node.result !== 'string' || !/^[0-9a-f]{64}$/.test(node.result)) out.push(`the operator ${operator.name}'s node on ${brief(node.item)} has no output hash: ${brief(node.result ?? null)}`);
  }
  return out;
}
function sameOutputProblems(one: BlockNode[], eight: BlockNode[], operator: Operator): string[] {
  return JSON.stringify(one) === JSON.stringify(eight) ? [] : [`the operator ${operator.name} gives ${brief(eight.map((n) => n.result))} on 8 worker threads and ${brief(one.map((n) => n.result))} on 1, with the blocks ${brief(eight.map((n) => n.blocks))} and ${brief(one.map((n) => n.blocks))}`];
}
function operatorsWithFixtures(): [Operator, Fixture][] {
  const [registry, fixtures] = showAnswers([{ call: 'registry' }, { call: 'fixtures' }]);
  const operators = firstPartyOperatorsInSixteenBlocks(registry!);
  expect(operators.length, 'the registry lists a first-party operator declared parallel: fixed_blocks with 16 blocks').toBeGreaterThan(0);
  return operators.map((operator): [Operator, Fixture] => {
    const fixture = fixtureOf(fixtures!, operator.module);
    expect(fixture, `the canvas module ${operator.module} registers a fixture named ${FIXTURE} for ${operator.name}`).not.toBeNull();
    return [operator, fixture!];
  });
}

describe(`${ID} a CPU operator declared fixed_blocks gives the same bits on one worker thread or several`, () => {
  it(`${ID} a first-party CPU operator declared fixed_blocks with 16 blocks gives the same output hash on 1 and 8 worker threads`, () => {
    const problems = operatorsWithFixtures().flatMap(([operator, fixture]) => {
      const [one, eight] = [nodesOn(1, operator, fixture), nodesOn(8, operator, fixture)];
      return [...splitProblems(one, operator, 1), ...splitProblems(eight, operator, 8), ...sameOutputProblems(one, eight, operator)];
    });
    expectNoProblems(problems, 'each fixed_blocks operator on 1 and 8 worker threads');
  }, TEST_LIMIT_MS);

  it(`${ID} a planted operator that sums its blocks' floats in the order they finish fails, naming the operator`, () => {
    for (const [operator, fixture] of operatorsWithFixtures()) {
      const one = nodesOn(1, operator, fixture);
      const eight = nodesOn(8, operator, fixture, { planted: 'fixed_blocks_sum_in_finish_order' });
      expectProblemsNaming(sameOutputProblems(one, eight, operator), [`the operator ${operator.name}`], `fixed_blocks_sum_in_finish_order, ${operator.name}`);
    }
  }, TEST_LIMIT_MS);
});
