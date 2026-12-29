import fc from 'fast-check';
import { expect, it } from 'vitest';
import { givenTwice } from '../src/flags.js';

const FLAGS = ['--a', '--b', '--doc'] as const;
type Flag = (typeof FLAGS)[number];
const form = (flag: Flag, repeats: boolean) => `[${flag} ${flag === '--doc' ? '<doc ID>' : '<x>'}${repeats ? ' ...]' : ']'}`;

const usageOf = (repeats: Record<Flag, boolean>) => [
  `deep pick ${FLAGS.map((flag) => form(flag, repeats[flag])).join(' ')} [--json]   picks one`,
  `deep other ${FLAGS.map((flag) => form(flag, true)).join(' ')}   takes each`,
];

type Item = { given: Flag; value: string } | { word: string } | { after: string };
const item: fc.Arbitrary<Item> = fc.oneof(
  fc.record({ given: fc.constantFrom(...FLAGS), value: fc.constantFrom('x', 'y z', '--a', '--json', '-') }),
  fc.record({ word: fc.constantFrom('--json', 'name', 'w') }),
  fc.record({ after: fc.constantFrom(...FLAGS) }),
);
const wordsOf = (items: Item[]) => items.flatMap((one) => ('given' in one ? [one.given, one.value] : 'word' in one ? [one.word] : ['--', one.after]));

it('names the first value flag given a second time where its form shows it once, whatever its values look like or what follows --', () => {
  const repeats = fc.record({ '--a': fc.boolean(), '--b': fc.boolean(), '--doc': fc.boolean() });
  fc.assert(fc.property(repeats, fc.array(item, { maxLength: 8 }), (shown, items) => {
    const seen = new Set<Flag>();
    const twice = items.flatMap((one) => ('given' in one ? [one.given] : [])).find((flag) => {
      if (seen.has(flag) && !shown[flag]) return true;
      seen.add(flag);
      return false;
    });
    expect(givenTwice(usageOf(shown), ['pick', ...wordsOf(items)])).toBe(twice);
  }), { includeErrorInReport: true });
});

it('reads another command\'s flags by that command\'s own forms', () => {
  fc.assert(fc.property(fc.array(item, { maxLength: 8 }), (items) => {
    expect(givenTwice(usageOf({ '--a': false, '--b': false, '--doc': false }), ['other', ...wordsOf(items)])).toBeUndefined();
  }), { includeErrorInReport: true });
});
