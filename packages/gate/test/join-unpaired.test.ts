import fc from 'fast-check';
import { expect, it } from 'vitest';
import { joinedLines, maskIn } from '../src/index.js';

const word = fc.stringMatching(/^[a-z][a-z0-9-]{0,6}$/).filter((w) => !/^(?:exit|trap|make|set)/.test(w));
const unpaired = fc.constantFrom("echo \\'", 'echo \\"', "echo hi # don't", 'echo hi # say "hi');
const continued = fc.array(fc.tuple(word, fc.array(word, { minLength: 1, maxLength: 3 })), { minLength: 1, maxLength: 3 })
  .map((lines) => lines.map(([head, rest]) => `${head} \\\n  ${rest.join(' ')}`).join('\n'));

it('after a quote the shell may not pair as written, no later line is joined and every later line break still counts', () => {
  fc.assert(fc.property(unpaired, continued, word, (first, rest, last) => {
    const text = `${first}\n${rest}\n${last}`;
    expect(joinedLines(text)).toBe(text);
    expect(maskIn(text)).toBe(`; ${last}`);
  }), { includeErrorInReport: true });
});
