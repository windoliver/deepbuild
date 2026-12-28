import test from 'node:test';
import { binary, controlsOf, refusalOf, shownDocuments } from './helpers.mjs';
import { settle } from './judges.mjs';

const TAG = '#1823.0be25731';

test(`${TAG} a document with a spring_chain constraint on an item is refused at check with module_missing, naming the constraint's kind field as follow_stream's refusal does, while the same document checks clean with a follow_path constraint and without its constraint`, { timeout: 10 * 60_000 }, () => {
  const shown = shownDocuments(binary('deep-show'));
  settle(TAG, [...refusalOf(shown), ...controlsOf(shown)]);
});
