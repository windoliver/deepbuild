import fc from 'fast-check';
import { expect, it } from 'vitest';
import { hunks, newSide } from '../src/diff.js';

const ESCAPES: Record<number, string> = { 7: 'a', 8: 'b', 9: 't', 10: 'n', 11: 'v', 12: 'f', 13: 'r', 34: '"', 92: '\\' };
const quoted = (name: string): string => `"${[...Buffer.from(name, 'utf8')].map((byte) =>
  ESCAPES[byte] !== undefined ? `\\${ESCAPES[byte]}`
    : byte < 0x20 || byte === 0x7f ? `\\${byte.toString(8).padStart(3, '0')}`
      : `%${byte.toString(16).padStart(2, '0')}`).join('').replace(/(?:%[0-9a-f]{2})+/g, (run) => decodeURIComponent(run))}"`;
const label = (name: string): string => {
  const written = /[\x00-\x1f\x7f"\\]/.test(name) ? quoted(name) : name;
  return written.includes(' ') ? `${written}\t` : written;
};
const files = (name: string): { added: string[]; removed: string[] } => {
  const diff = [`diff --git ${label(`a/${name}`)} ${label(`b/${name}`)}`, `--- ${label(`a/${name}`)}`, `+++ ${label(`b/${name}`)}`, '@@ -1 +1 @@', '-old', '+new'].join('\n');
  return { added: newSide(diff).map((line) => line.file), removed: hunks(diff).map((hunk) => hunk.file) };
};
const part = fc.string({ unit: fc.oneof(fc.constantFrom(' ', '\t', '"', '\\', '\n', '\r', '\x07', '\b', '\v', '\f', '\x01', '\x7f', 'é', '名', '😀', '0', '7', 'n'), fc.string({ unit: 'grapheme', minLength: 1, maxLength: 1 })), minLength: 1, maxLength: 12 })
  .filter((s) => !s.includes('/') && !s.includes('\0') && s === Buffer.from(s, 'utf8').toString('utf8'));
const path = fc.array(part, { minLength: 1, maxLength: 3 }).map((parts) => parts.join('/'));

it('reads every name back from the lines git writes for it', () => {
  fc.assert(fc.property(path, (name) => {
    expect(files(name)).toEqual({ added: [name], removed: [name] });
  }), { numRuns: 1000, seed: 3856 });
});

it('reads the lines git wrote for a name with a space, with a tab and quotes, and with each C escape', () => {
  for (const name of ['docs/read me.md', 'mix "a b"\tc.md', 'say "hi".md', 'back\\slash', 'nl\nx\x01\x7f', '\x07\b\t\n\v\f\r', 'café 名.md'])
    expect(files(name)).toEqual({ added: [name], removed: [name] });
});
