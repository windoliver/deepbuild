import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { INFLUENCES, influences } from './fixtures.mjs';
import { admitted, brief, judgeFails, judgePasses, none, probeOne, tidy, TEST_MS } from './helpers.mjs';

after(tidy);

const ATTRIBUTES = ['JOINTS_1', 'WEIGHTS_1'];

function refusalProblems(entry) {
  if (admitted(entry) || entry?.code === undefined) return [`the probe admits the file with ${INFLUENCES} influences a vertex, where it must refuse it: ${brief(entry, 500)}`];
  const text = `${entry.what ?? ''} ${entry.path ?? ''}`;
  const found = [];
  if (!ATTRIBUTES.some((name) => text.includes(name))) found.push(`the refusal (${entry.code}) names neither JOINTS_1 nor WEIGHTS_1: ${brief(text, 400)}`);
  if (!/(?<![\w.])8(?![\w.])/.test(String(entry.what ?? ''))) found.push(`the refusal (${entry.code}) doesn't name the count ${INFLUENCES}: ${brief(entry.what ?? null, 400)}`);
  return found;
}

test('AC2 #1995.2ab6313b a skinned .glb with 8 influences a vertex (JOINTS_1 and WEIGHTS_1) is refused by the probe, naming the attribute and the count 8', { timeout: TEST_MS }, () => {
  judgePasses(refusalProblems({ code: 'out_of_range', path: '/meshes/0/primitives/0/attributes/JOINTS_1', what: 'JOINTS_1 gives a vertex 8 influences, past the 4 a skin holds', errors: ['x'] }), 'the right refusal');
  judgeFails(refusalProblems({ code: undefined, errors: [], probe: { mesh: { max_influences: 4 } } }), 'admits', 'a reader of JOINTS_0 alone that admits the file');
  judgeFails(refusalProblems({ code: 'out_of_range', path: '', what: 'JOINTS_1 gives a vertex 4 influences', errors: ['x'] }), 'count', 'a refusal that names 4');

  const control = probeOne(influences(4), 'four-influences');
  assert.ok(admitted(control), `the same skin with 4 influences a vertex (JOINTS_0 alone) is admitted: ${brief(control, 500)}`);
  none(refusalProblems(probeOne(influences(INFLUENCES), 'eight-influences')), `the file with ${INFLUENCES} influences a vertex is refused, naming the attribute and the count`);
});
