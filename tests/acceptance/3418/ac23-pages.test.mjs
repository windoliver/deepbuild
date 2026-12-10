import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DESIGN, PLAIN, atBase, here, judgePair, plainWordFor, producedDump, shownStrings, stateWordFor } from './helpers.mjs';

const pairs = [
  { criterion: 'AC2 a change that landed and a session whose turn stopped with no claim', plainKey: 'landed', state: /no claim/, names: ['the change that landed', 'the session that stopped'] },
  { criterion: 'AC3 a claim that stalled and a session blocked on you', plainKey: 'stalled claim', state: /blocked on something only you/, names: ['the stalled claim', 'the session blocked on you'] },
];

for (const pair of pairs) {
  const wordsHere = () => ({ change: plainWordFor(here(PLAIN), pair.plainKey), session: stateWordFor(here(DESIGN), pair.state) });

  test(`${pair.criterion}: the two lists give two different words`, () => {
    const { change, session } = wordsHere();
    assert.ok(change && session, `the lists hold no word for ${pair.names.join(' or ')}`);
    assert.notEqual(change.toLowerCase(), session.toLowerCase(), `both read "${change}"`);
  });

  test(`${pair.criterion}: the dump of every string the page shows holds both words`, (t) => {
    const { dump, why } = producedDump();
    if (!dump) return t.skip(why);
    const { change, session } = wordsHere();
    assert.deepEqual(judgePair(shownStrings(dump), change, session, pair.names), []);
  });

  test(`${pair.criterion}: the merge base lists planted into the judge fail, naming both strings`, () => {
    const change = plainWordFor(atBase(PLAIN), pair.plainKey);
    const session = stateWordFor(atBase(DESIGN), pair.state);
    const shown = [`${change} · the first string`, `${session} · the second string`];
    const problems = judgePair(shown, change, session, pair.names);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /the first string/);
    assert.match(problems[0], /the second string/);
  });
}
