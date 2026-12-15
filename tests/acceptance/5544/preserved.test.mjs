import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toolListFailures } from '../412/helpers.ts';
import { CASES, ENGINE_CHECK, baseDriverNames, baseEngineNames, baseText, criterionTagsIn, filesThatRun, regexOf, tokensOf, valuesInData } from './cases.mjs';

const valuesOf = ({ numbers, strings }) => [...numbers, ...strings.flatMap(valuesInData)];

test('#5544.b29c46e2 each case still runs with its base numbers, tolerances, criterion tags and as many tests, planted ones included', () => {
  const lost = CASES.flatMap((original) => {
    const before = tokensOf(original, baseText(original));
    const files = filesThatRun(original);
    if (files.length === 0) return [`${original}: no file runs it`];
    const now = files.map((path) => tokensOf(path));
    const values = new Set(now.flatMap(valuesOf));
    const tags = new Set(criterionTagsIn(now.flatMap(({ strings }) => strings)));
    const tests = now.reduce((sum, { tests }) => sum + tests, 0);
    return [
      ...[...new Set(valuesOf(before))].filter((value) => !values.has(value)).map((value) => `${original}: the expected value ${value} is in no file that runs it (${files.join(', ')})`),
      ...[...new Set(criterionTagsIn(before.strings))].filter((tag) => !tags.has(tag)).map((tag) => `${original}: the criterion ${tag} is in no file that runs it`),
      ...(tests < before.tests ? [`${original}: ${tests} tests run it, not the base's ${before.tests}`] : []),
    ];
  });
  assert.deepEqual(lost, []);
});

test('#5544.b29c46e2 the #377 engine check and the #412 driver check still catch every name the base prohibited', () => {
  const engines = baseEngineNames();
  const drivers = baseDriverNames();
  assert.ok(engines.length >= 20 && drivers.length >= 6, `the base prohibits engines ${engines.join(', ')} and drivers ${drivers.join(', ')}`);
  const engineChecks = filesThatRun(ENGINE_CHECK).flatMap((path) => tokensOf(path).regexes.map(regexOf));
  const tool = (name) => ({ name, description: 'A planted tool.', inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false } });
  const missed = [
    ...engines.filter((name) => !engineChecks.some((check) => check.test(name))).map((name) => `the engine ${name} passes the #377 check`),
    ...drivers.map((word) => `deep_${word}`).filter((name) => !toolListFailures([tool(name)]).some((failure) => failure.startsWith(`${name}:`))).map((name) => `the driver ${name} passes the #412 check`),
  ];
  assert.deepEqual(missed, []);
});
