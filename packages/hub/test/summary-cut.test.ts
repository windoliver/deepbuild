import fc from 'fast-check';
import { expect, it } from 'vitest';
import { summaryOf } from '../src/channels.js';

const unit = fc.constantFrom('g', 'h', 'k', 'z', '\u00e9', '\u4e2d', '\u{1f600}', '\u202e', '\x1b', '\t', '\u200b', '\u{e0041}', '\r');
const words = fc.array(fc.array(unit, { minLength: 1, maxLength: 6 }).map((parts) => parts.join('')), { minLength: 60, maxLength: 90 })
  .map((parts) => parts.join(' '));
const question = fc.tuple(words, fc.option(fc.constant('\nand a second line'), { nil: '' })).map(([first, rest]) => `${first}${rest}`);
const unescaped = (text: string) => text.replace(/\\x([0-9a-f]{2})|\\u\{([0-9a-f]+)\}|\\([nrt])/g, (_, hex: string | undefined, wide: string | undefined, short: string | undefined) =>
  short !== undefined ? ({ n: '\n', r: '\r', t: '\t' } as Record<string, string>)[short]! : String.fromCodePoint(Number.parseInt((hex ?? wide)!, 16)));
const MARKED = /[\u{0}-\u{1f}\u{7f}-\u{9f}\u{200b}\u{202e}\u{e0041}]/u;

it('a card summary is the first line\'s first 300 characters, each marked one written as a whole escape and none cut in half', () => {
  fc.assert(fc.property(question, (asked) => {
    const summary = summaryOf(asked);
    expect(/\p{Cs}/u.test(summary)).toBe(false);
    expect(MARKED.test(summary)).toBe(false);
    expect(unescaped(summary)).toBe([...asked.split('\n')[0]!.trim()].slice(0, 300).join(''));
  }), { includeErrorInReport: true, numRuns: 60 });
});
